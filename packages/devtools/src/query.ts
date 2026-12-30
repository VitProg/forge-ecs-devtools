import type { Entity } from '@forge-ecs/core';
import type { EntityHandle, Json, Page, QueryNode } from './protocol.js';
import { relationNeighbors } from './relations.js';
import { Registry, entityHandle } from './registry.js';
import { fail, LIMITS, validateQuery } from './validate.js';

function same(a: EntityHandle, b: EntityHandle): boolean {
    return a.worldId === b.worldId && a.epoch === b.epoch && a.id === b.id && a.generation === b.generation;
}
export function handleKey(h: EntityHandle): string {
    return [h.worldId, h.epoch, h.id, h.generation].join('/');
}
function fingerprint(s: string): string {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36);
}
export function cursorEncode(v: unknown): string {
    return encodeURIComponent(JSON.stringify(v));
}
export function cursorDecode(s: string): any {
    if (s.length > 8192) fail('INVALID_REQUEST', 'Cursor too large');
    try {
        return JSON.parse(decodeURIComponent(s));
    } catch {
        return fail('CURSOR_INVALIDATED', 'Invalid cursor');
    }
}
/** Проверяет ссылки до исполнения, включая ветки под NOT. */
export function bindQuery(r: Registry, input: unknown): QueryNode {
    const n = validateQuery(input);
    function check(q: QueryNode): void {
        if (q.op === 'all' || q.op === 'none' || q.op === 'any') {
            for (const id of q.ids)
                if (!r.descriptors.has(id)) fail('UNKNOWN_DESCRIPTOR', 'Unknown descriptor ' + id);
        } else if (q.op === 'and' || q.op === 'or') q.nodes.forEach(check);
        else if (q.op === 'not') check(q.node);
        else if ('relationId' in q) {
            if (r.descriptor(q.relationId).definition.kind !== 'relation')
                fail('INVALID_FILTER', 'Expected relation');
            if ('target' in q && !r.resolve(q.target)) fail('STALE_ENTITY', 'Relation target is stale');
            if ('node' in q) check(q.node);
        }
    }
    check(n);
    return n;
}
export function matches(r: Registry, e: Entity, q: QueryNode, budget: { remaining: number }): boolean {
    if (--budget.remaining < 0) fail('LIMIT_REACHED', 'Relation evaluation budget exhausted');
    switch (q.op) {
        case 'all':
            return q.ids.every((id) => e.has(r.descriptor(id).definition));
        case 'none':
            return !q.ids.some((id) => e.has(r.descriptor(id).definition));
        case 'any':
            return q.ids.some((id) => e.has(r.descriptor(id).definition));
        case 'and':
            return q.nodes.every((n) => matches(r, e, n, budget));
        case 'or':
            return q.nodes.some((n) => matches(r, e, n, budget));
        case 'not':
            return !matches(r, e, q.node, budget);
        case 'withTarget':
        case 'withSource': {
            const links = relationNeighbors(
                r,
                e,
                q.relationId,
                q.op === 'withTarget' ? 'outgoing' : 'incoming',
                budget,
            );
            if (links.length > LIMITS.scan) fail('LIMIT_REACHED', 'Relation fanout exceeds budget');
            return links.some((h) => {
                const target = r.resolve(h);
                return !!target && matches(r, target, q.node, budget);
            });
        }
        case 'relatedTo':
        case 'relatedFrom':
        case 'reachableTo':
        case 'reachableFrom': {
            const direction = q.op === 'relatedTo' || q.op === 'reachableTo' ? 'outgoing' : 'incoming';
            const depth = 'maxDepth' in q ? q.maxDepth : 1;
            const start = entityHandle(r.id, e);
            if ('includeStart' in q && q.includeStart && same(start, q.target)) return true;
            const visited = new Set([handleKey(start)]);
            let frontier = [e];
            for (let i = 0; i < depth; i++) {
                const next: Entity[] = [];
                for (const current of frontier) {
                    if (--budget.remaining < 0) fail('LIMIT_REACHED', 'Relation evaluation budget exhausted');
                    const links = relationNeighbors(r, current, q.relationId, direction, budget);
                    if (links.length > LIMITS.scan) fail('LIMIT_REACHED', 'Relation fanout exceeds budget');
                    for (const h of links) {
                        if (--budget.remaining < 0)
                            fail('LIMIT_REACHED', 'Relation evaluation budget exhausted');
                        if (same(h, q.target)) return true;
                        const key = handleKey(h);
                        if (!visited.has(key)) {
                            visited.add(key);
                            const x = r.resolve(h);
                            if (x) next.push(x);
                        }
                    }
                }
                frontier = next;
            }
            return false;
        }
    }
}
export interface ScanPage {
    items: Entity[];
    nextCursor: string | null;
    hasMore: boolean;
    source: string;
    costWarning?: string;
    scanned: number;
    matchedBefore: number;
}
export function queryPage(
    r: Registry,
    input: unknown,
    cursor: string | undefined,
    limit: number,
    work: number,
): ScanPage {
    const q = bindQuery(r, input ?? { op: 'all', ids: [] });
    const stamp = fingerprint(JSON.stringify(q));
    const usesRelations = (n: QueryNode): boolean =>
        'relationId' in n ||
        ('nodes' in n && n.nodes.some(usesRelations)) ||
        ('node' in n && usesRelations(n.node));
    const version = r.world.structuralVersion;
    let offset = 0,
        matchedBefore = 0,
        sourceRevision: string | undefined,
        custom: Json | undefined;
    if (cursor) {
        const c = cursorDecode(cursor);
        if (
            c.world !== r.id ||
            c.version !== version ||
            c.filter !== stamp ||
            !Number.isSafeInteger(c.offset) ||
            c.offset < 0
        )
            fail('CURSOR_INVALIDATED', 'World or query changed');
        offset = c.offset;
        custom = c.custom;
        sourceRevision = c.sourceRevision;
        matchedBefore = Number.isSafeInteger(c.matchedBefore) && c.matchedBefore >= 0 ? c.matchedBefore : 0;
    }
    const items: Entity[] = [];
    let scanned = 0,
        more = true;
    const source = r.config.source;
    const budget = { remaining: Math.max(1000, work * 32) };
    const started = globalThis.performance?.now?.() ?? Date.now();
    while (more && scanned < work && items.length < limit) {
        const take = Math.min(limit - items.length, work - scanned);
        let entities: readonly Entity[], visited: number;
        if (source) {
            const p = source.scan(custom, take);
            if (sourceRevision !== undefined && sourceRevision !== p.revision)
                fail('CURSOR_INVALIDATED', 'Source revision changed');
            sourceRevision = p.revision;
            if ((p.visited < 1 && p.nextCursor !== null) || p.visited > take || p.entities.length > take)
                fail('SNAPSHOT_FAILED', 'Invalid source progress');
            entities = p.entities;
            visited = p.visited;
            custom = p.nextCursor ?? undefined;
            more = p.nextCursor !== null;
        } else if (typeof r.world.scanEntities === 'function' && r.epoch !== undefined) {
            const world = r.world.makeGid(0, 0, r.epoch ?? 0).world;
            const p = r.world.scanEntities({
                ...(offset ? { cursor: { world, offset, version } } : {}),
                limit: take,
                maxVisited: work - scanned,
            });
            entities = p.entities;
            visited = p.visited;
            offset = p.nextCursor?.offset ?? offset + p.visited;
            more = !p.complete;
        } else {
            const all = r.world.query().toArray();
            entities = all.slice(offset, offset + take);
            visited = entities.length;
            offset += visited;
            more = offset < all.length;
        }
        scanned += visited;
        for (const e of entities) {
            if (!e.belongsTo(r.world) || !e.isAlive) continue;
            if (matches(r, e, q, budget)) items.push(e);
        }
        if (!visited || (globalThis.performance?.now?.() ?? Date.now()) - started >= 4) break;
    }
    const nextCursor = more
        ? cursorEncode({
              world: r.id,
              version,
              filter: stamp,
              offset,
              custom,
              sourceRevision,
              matchedBefore: matchedBefore + items.length,
          })
        : null;
    return {
        items,
        nextCursor,
        hasMore: more,
        scanned,
        matchedBefore,
        source:
            source?.name ??
            (typeof r.world.scanEntities === 'function' && r.epoch !== undefined
                ? 'core-scan'
                : 'public-query'),
        ...(usesRelations(q) &&
        typeof (r.world as unknown as { scanRelations?: unknown }).scanRelations !== 'function'
            ? { costWarning: 'Public relation API may copy all links' }
            : source?.costWarning
              ? { costWarning: source.costWarning }
              : (typeof r.world.scanEntities !== 'function' || r.epoch === undefined) && !source
                ? { costWarning: 'Public query may materialize the entire world' }
                : {}),
    };
}
