import type { Entity, EntityGID, RelationDef } from '@forge-ecs/core';
import type { EntityHandle, Page } from './protocol.js';
import { Registry } from './registry.js';
import { fail, LIMITS } from './validate.js';

type Direction = 'outgoing' | 'incoming';
interface NativePage {
    targets: readonly EntityGID[];
    nextCursor: unknown | null;
    visited: number;
    structuralVersion: number;
    complete: boolean;
}
interface NativeRelations {
    scanRelations?: (
        definition: RelationDef,
        target: Entity,
        options: {
            direction: Direction;
            cursor?: unknown;
            limit: number;
            maxVisited: number;
        },
    ) => NativePage;
}
interface Slice {
    items: EntityHandle[];
    next: unknown | null;
    visited: number;
    costWarning?: string;
}
const cursors = new WeakMap<
    Registry,
    Map<string, { scope: string; version: number; expires: number; native: unknown }>
>();
let serial = 0;

/** Читает ограниченный участок связей. Старый API может копировать все ссылки. */
export function relationSlice(
    r: Registry,
    e: Entity,
    id: string,
    direction: Direction,
    limit: number,
    maxVisited: number,
    cursor?: unknown,
): Slice {
    const def = r.descriptor(id).definition;
    if (def.kind !== 'relation') fail('INVALID_FILTER', 'Expected relation');
    const api = r.world as unknown as NativeRelations;
    if (typeof api.scanRelations === 'function') {
        let p: NativePage;
        try {
            p = api.scanRelations.call(r.world, def as RelationDef, e, {
                direction,
                limit,
                maxVisited,
                ...(cursor !== undefined ? { cursor } : {}),
            });
        } catch (error) {
            if (cursor !== undefined) fail('CURSOR_INVALIDATED', 'Relation cursor changed');
            throw error;
        }
        const world = e.gid.world;
        return {
            items: p.targets
                .filter((g) => g.world === world)
                .map((g) => ({ worldId: r.id, epoch: g.epoch, id: g.id, generation: g.generation })),
            next: p.nextCursor,
            visited: p.visited,
        };
    }
    const all =
        direction === 'incoming'
            ? r.world.sources(def as RelationDef, e).map((x) => x.gid)
            : e.targets(def as RelationDef);
    const offset = cursor === undefined ? 0 : (cursor as number);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > all.length)
        fail('CURSOR_INVALIDATED', 'Relation cursor changed');
    const end = Math.min(all.length, offset + Math.min(limit, maxVisited)),
        world = e.gid.world;
    return {
        items: all
            .slice(offset, end)
            .filter((g) => g.world === world)
            .map((g) => ({ worldId: r.id, epoch: g.epoch, id: g.id, generation: g.generation })),
        next: end < all.length ? end : null,
        visited: end - offset,
        costWarning: 'Public relation API may copy all links',
    };
}
/** Хранит непрозрачный native cursor только на стороне адаптера. */
export function relationPage(
    r: Registry,
    e: Entity,
    id: string,
    direction: Direction,
    limit: number,
    token?: string,
): Page<EntityHandle> {
    let store = cursors.get(r);
    if (!store) {
        store = new Map();
        cursors.set(r, store);
    }
    const scope = [r.id, e.epoch, e.id, e.generation, id, direction].join('/');
    const version = r.world.structuralVersion,
        now = Date.now();
    for (const [key, c] of store) if (c.expires <= now || c.version !== version) store.delete(key);
    let native: unknown;
    if (token) {
        const c = store.get(token);
        if (!c || c.scope !== scope || c.version !== version)
            fail('CURSOR_INVALIDATED', 'Relation cursor expired or changed');
        native = c.native;
        store.delete(token);
    }
    const p = relationSlice(r, e, id, direction, limit, LIMITS.scan, native);
    let nextCursor: string | null = null;
    if (p.next !== null) {
        while (store.size >= 128) store.delete(store.keys().next().value!);
        nextCursor = r.id + ':rel' + ++serial;
        store.set(nextCursor, { scope, version, expires: now + 30000, native: p.next });
    }
    return {
        items: p.items,
        nextCursor,
        hasMore: nextCursor !== null,
        ...(p.costWarning ? { costWarning: p.costWarning } : {}),
    };
}
/** Полная выборка для предиката допустима только в пределах бюджета. */
export function relationNeighbors(
    r: Registry,
    e: Entity,
    id: string,
    direction: Direction,
    budget?: { remaining: number },
): EntityHandle[] {
    if (budget && budget.remaining <= 0) fail('LIMIT_REACHED', 'Relation evaluation budget exhausted');
    const cap = Math.min(LIMITS.scan, budget?.remaining ?? LIMITS.scan);
    const p = relationSlice(r, e, id, direction, cap, cap);
    if (budget && (budget.remaining -= p.visited) < 0)
        fail('LIMIT_REACHED', 'Relation evaluation budget exhausted');
    if (p.next !== null) fail('LIMIT_REACHED', 'Relation fanout exceeds budget');
    return p.items;
}
