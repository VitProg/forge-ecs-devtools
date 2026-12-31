import type {
    Entity,
    ComponentDef,
    MultiDef,
    System,
    SystemDefinition,
    SystemFunction,
    SystemFactory,
    World,
} from '@forge-ecs/core';
import { createSystem } from '@forge-ecs/core';
import {
    BRIDGE_KEY,
    PROTOCOL_VERSION,
    type Bridge,
    type EntityDetail,
    type EntityHandle,
    type EntitySummary,
    type GraphResult,
    type Json,
    type Page,
    type Response,
    type SystemInfo,
    type ValueNode,
} from './protocol.js';
import { Registry, entityHandle, clipText, type WorldDefinition } from './registry.js';
import { bindQuery, cursorDecode, cursorEncode, handleKey, queryPage } from './query.js';
import { relationPage, relationSlice } from './relations.js';
import { DevtoolsError, fail, handle, integer, LIMITS, request } from './validate.js';
import { snapshot, utf8Bytes } from './value.js';
import { Journal } from './journal.js';
import { AutoDiscovery } from './auto-discovery.js';
import { RendererRegistry, rendererDto, type RendererProvider } from './renderer-bridge.js';
export type { RendererProvider, RendererProviderSession } from './renderer-provider.js';

export * from './protocol.js';
export * from './registry.js';
export { snapshot, entityLink, VALUE_LIMITS } from './value.js';
export { LIMITS } from './validate.js';

export interface AttachOptions {
    enabled: boolean;
    worlds?: readonly WorldDefinition[];
}
export type WorldOverrides = Partial<Omit<WorldDefinition, 'world'>> & { enabled?: boolean };
export interface DevtoolsConnection extends Bridge {
    readonly sessionId: string;
    addWorld(config: WorldDefinition | World): { worldId: string; dispose(): void };
    worldId(world: World): string | undefined;
    dispose(): void;
    registerRendererProviders(worldId: string, providers: readonly RendererProvider[]): { dispose(): void };
    registerRendererDiscovery(worldId: string, read: () => readonly RendererProvider[]): { dispose(): void };
    recordEvent(worldId: string, channelId: string, value: unknown): void;
    captureState(worldId: string, stateId: string, value: unknown): void;
    instrumentSystem<T extends System | SystemFunction>(worldId: string, id: string, system: T): T;
    instrumentDefinition<C extends object>(
        worldId: string,
        id: string,
        definition: SystemDefinition<C>,
    ): SystemFactory;
}

const clock = () => Date.now();
let serial = 0;
function unique(): string {
    return (
        globalThis.crypto?.randomUUID?.() ??
        Date.now().toString(36) + '-' + (++serial).toString(36) + '-' + Math.random().toString(36).slice(2)
    );
}
function page<T>(items: readonly T[], cursor: string | undefined, limit: number, scope: string): Page<T> {
    let offset = 0;
    if (cursor) {
        const c = cursorDecode(cursor);
        if (c.scope !== scope || !integer(c.offset, 0, items.length))
            fail('CURSOR_INVALIDATED', 'Catalog changed');
        offset = c.offset;
    }
    const result = items.slice(offset, offset + limit);
    const next = offset + result.length;
    return {
        items: result,
        nextCursor: next < items.length ? cursorEncode({ scope, offset: next }) : null,
        hasMore: next < items.length,
        total: items.length,
    };
}
function safeInt(v: unknown, def: number, max: number): number {
    if (v === undefined) return def;
    if (!integer(v, 1, max)) fail('INVALID_REQUEST', 'Invalid limit');
    return v;
}
function str(v: unknown): string | undefined {
    if (v === undefined) return undefined;
    if (typeof v !== 'string' || v.length > 8192) fail('INVALID_REQUEST', 'Invalid string');
    return v;
}
function errorText(e: unknown): string {
    return e instanceof DevtoolsError ? e.message : 'Operation failed';
}
function json(v: unknown): Json {
    return v as Json;
}
function project(value: unknown, fn?: (v: any) => unknown): ValueNode {
    try {
        return snapshot(fn ? fn(value) : value);
    } catch {
        return { kind: 'error', reason: 'projector failed' };
    }
}
export interface ObservedDifference {
    path: string;
    comparable: boolean;
}
/** Сравнивает только два захваченных дерева, сохраняя границы сравнимости. */
export function compareValues(a: ValueNode, b: ValueNode): ObservedDifference[] {
    const out: ObservedDifference[] = [];
    const visit = (x: ValueNode, y: ValueNode, path: string): void => {
        if (out.length >= 100) return;
        if (
            ['truncated', 'unsupported', 'error', 'reference'].includes(x.kind) ||
            ['truncated', 'unsupported', 'error', 'reference'].includes(y.kind)
        ) {
            out.push({ path, comparable: false });
            return;
        }
        if (x.kind === 'object' && y.kind === 'object') {
            const xm = new Map(x.entries.map((e) => [e.key, e.value])),
                ym = new Map(y.entries.map((e) => [e.key, e.value]));
            for (const k of new Set([...xm.keys(), ...ym.keys()])) {
                const xv = xm.get(k),
                    yv = ym.get(k),
                    p = path + '/' + k.replace(/~/g, '~0').replace(/\//g, '~1');
                if (xv && yv) visit(xv, yv, p);
                else if (out.length < 100) out.push({ path: p, comparable: true });
            }
        } else if (
            (x.kind === 'array' || x.kind === 'typed-array') &&
            (y.kind === 'array' || y.kind === 'typed-array') &&
            x.kind === y.kind
        ) {
            if (x.length !== y.length) out.push({ path, comparable: true });
            for (let i = 0; i < Math.min(x.items.length, y.items.length); i++)
                visit(x.items[i]!, y.items[i]!, path + '/' + i);
            if (x.items.length < x.length || y.items.length < y.length) out.push({ path, comparable: false });
        } else if (JSON.stringify(x) !== JSON.stringify(y)) out.push({ path, comparable: true });
    };
    visit(a, b, '');
    return out.slice(0, 100);
}
function nowMs(): number {
    return globalThis.performance?.now?.() ?? Date.now();
}

/** Создаёт явно включённый bridge. Импорт модуля не меняет глобальное окружение. */
export function attachDevtools(options: AttachOptions): DevtoolsConnection;
export function attachDevtools(world: World, overrides?: WorldOverrides): DevtoolsConnection;
export function attachDevtools(input: AttachOptions | World, overrides?: WorldOverrides): DevtoolsConnection {
    let options: AttachOptions = 'enabled' in input
        ? input
        : { enabled: overrides?.enabled ?? true, worlds: [{ ...overrides, world: input, label: overrides?.label ?? 'World', observeCore: overrides?.observeCore ?? true }] };
    const automatic = !('enabled' in input);
    let initial = options.worlds;
    const enabled = options.enabled;
    options = { enabled };
    // Замыкания bridge не должны удерживать исходный список миров после detach.

    const sessionId = unique(),
        worlds = new Map<string, Registry>(),
        cleanup = new Map<string, () => void>();
    const refresh = new Map<string, () => void>();
    const profiling = new Map<string, () => void>();
    const observations = new Map<string, () => void>();
    const journals = new Map<string, { events: Journal; states: Journal; systems: Journal }>();
    let disposed = false,
        next = 0;
    const root = globalThis as typeof globalThis & { [BRIDGE_KEY]?: Bridge };
    if (enabled && root[BRIDGE_KEY]) fail('BUSY', 'A DevTools bridge already exists');
    function retire(r: Registry): void {
        const remove = cleanup.get(r.id);
        if (remove) {
            remove();
            return;
        }
        r.detachObservers();
        const streams = journals.get(r.id);
        if (streams) {
            streams.events.dispose();
            streams.states.dispose();
            streams.systems.dispose();
            journals.delete(r.id);
        }
    }
    const renderers = new RendererRegistry(unique, clock);
    function get(id: string | undefined): Registry {
        if (disposed) fail('SESSION_CHANGED', 'Bridge disposed');
        const r = id ? worlds.get(id) : undefined;
        if (r?.disposed) retire(r);
        if (!r || r.disposed) fail('WORLD_GONE', 'World unavailable');
        return r;
    }
    function addWorld(input: WorldDefinition | World): { worldId: string; dispose(): void } {
        const bare = !('world' in input);
        const config: WorldDefinition = bare ? { world: input as World, label: 'World', observeCore: true } : input as WorldDefinition;
        const discovery = bare || automatic ? new AutoDiscovery(config) : undefined;
        if (disposed || !enabled) fail('UNSUPPORTED_CAPABILITY', 'Bridge disabled');
        if ([...worlds.values()].some((r) => r.world === config.world))
            fail('BUSY', 'World already attached');
        const id = sessionId + ':w' + ++next,
            r = new Registry(id, discovery ? discovery.read(config.world) : config);
        if (discovery) refresh.set(id, () => r.merge(discovery.read(config.world)));
        worlds.set(id, r);
        const streams = {
            events: new Journal('events', clock),
            states: new Journal('state', clock),
            systems: new Journal('systems', clock),
        };
        journals.set(id, streams);
        r.detachObservers = () => {
            observations.get(id + ':events')?.();
            observations.get(id + ':state')?.();
        };
        let removed = false;
        const remove = () => {
            if (removed) return;
            removed = true;
            renderers.remove(id);
            r.detachObservers();
            streams.events.dispose();
            streams.states.dispose();
            streams.systems.dispose();
            profiling.get(id)?.();
            refresh.delete(id);
            journals.delete(id);
            worlds.delete(id);
            cleanup.delete(id);
        };
        cleanup.set(id, remove);
        return { worldId: id, dispose: remove };
    }
    function summarize(r: Registry, e: Entity): EntitySummary {
        const label = r.config.entityLabel?.(e);
        return {
            handle: entityHandle(r.id, e),
            descriptorIds: [...r.descriptors].filter(([, d]) => e.has(d.definition)).map(([id]) => id),
            ...(label !== undefined ? { label: label.slice(0, 512) } : {}),
        };
    }
    function detail(r: Registry, h: EntityHandle, a: Record<string, Json>): EntityDetail {
        const e = r.resolve(h);
        if (!e) return { handle: h, alive: false, capturedAt: clock(), components: [] };
        const sections = Array.isArray(a.sections)
            ? a.sections
            : ['components', 'numeric', 'multi', 'relations', 'tags'];
        const result: EntityDetail = { handle: h, alive: true, capturedAt: clock(), components: [] };
        const label = r.config.entityLabel?.(e);
        if (label !== undefined) result.label = label.slice(0, 512);
        const selected = str(a.descriptorId);
        if (selected && !r.descriptors.has(selected)) fail('UNKNOWN_DESCRIPTOR', 'Descriptor unavailable');
        const limit = safeInt(a.limit, 50, LIMITS.page),
            cursor = str(a.cursor);
        for (const [id, d] of r.descriptors) {
            if (selected && selected !== id) continue;
            const def = d.definition;
            const kind = r.info(d).kind;
            if (!e.has(def) && !(kind === 'relation' && a.direction === 'incoming')) continue;
            const section =
                kind === 'component'
                    ? 'components'
                    : kind === 'tag'
                      ? 'tags'
                      : kind === 'relation'
                        ? 'relations'
                        : kind;
            if (!sections.includes(section)) continue;
            const item: EntityDetail['components'][number] = { descriptorId: id };
            if (kind === 'component') item.value = project(e.read(def as ComponentDef<any>), d.project);
            if (kind === 'numeric') {
                const component = def as ComponentDef<any>,
                    value = e.read(component);
                item.numeric = Object.entries(component.numeric ?? {}).map(([field, t]) => ({
                    field,
                    type: t.kind,
                    value: Number.isFinite(value[field]) ? (value[field] as number) : null,
                    ...(Number.isFinite(value[field]) ? {} : { special: String(value[field]) }),
                }));
            }
            if (kind === 'multi') {
                const multi = e.multi(def as MultiDef<any>),
                    length = multi.length;
                const revision = String(
                    d.revision?.(e) ?? 'untracked-' + r.world.structuralVersion + '-' + length,
                );
                item.revision = revision;
                item.total = length;
                let offset = 0;
                const scope = [r.id, h.epoch, h.id, h.generation, id, revision].join('/');
                if (cursor) {
                    const c = cursorDecode(cursor);
                    if (c.scope !== scope || !integer(c.offset, 0, length))
                        fail('CURSOR_INVALIDATED', 'Multi changed');
                    offset = c.offset;
                }
                const values: ValueNode[] = [];
                for (let i = offset; i < Math.min(length, offset + limit); i++)
                    values.push(project(multi.get(i), d.project));
                const end = offset + values.length;
                item.multi = {
                    items: values,
                    nextCursor: end < length ? cursorEncode({ scope, offset: end }) : null,
                    hasMore: end < length,
                    total: length,
                    source: d.revision ? 'revisioned' : 'untracked-index',
                };
            }
            if (kind === 'relation') {
                const direction = a.direction === 'incoming' ? 'incoming' : 'outgoing';
                item.relations = relationPage(r, e, id, direction, limit, cursor);
                item.revision = String(r.world.structuralVersion);
            }
            result.components.push(item);
        }
        return result;
    }
    function graph(r: Registry, h: EntityHandle, id: string, a: Record<string, Json>): GraphResult {
        const root = r.resolve(h);
        if (!root) fail('STALE_ENTITY', 'Entity unavailable');
        const depth = safeInt(a.maxDepth, 1, LIMITS.graphDepth),
            maxNodes = safeInt(a.maxNodes, 100, LIMITS.graphNodes),
            maxEdges = safeInt(a.maxEdges, 200, LIMITS.graphEdges);
        const nodes = [h],
            edges: GraphResult['edges'] = [],
            seen = new Set([handleKey(h)]),
            queue = [{ h, depth: 0 }];
        let truncated = false,
            visited = 0,
            costWarning: string | undefined;
        for (let i = 0; i < queue.length; i++) {
            const current = queue[i]!;
            if (current.depth >= depth) continue;
            const e = r.resolve(current.h);
            if (!e) continue;
            if (visited >= LIMITS.scan || edges.length >= maxEdges) {
                truncated = true;
                break;
            }
            const links = relationSlice(r, e, id, 'outgoing', maxEdges - edges.length, LIMITS.scan - visited);
            visited += links.visited;
            costWarning = links.costWarning ?? costWarning;
            if (links.next !== null) truncated = true;
            for (const to of links.items) {
                const key = handleKey(to);
                if (edges.length >= maxEdges || (!seen.has(key) && nodes.length >= maxNodes)) {
                    truncated = true;
                    break;
                }
                edges.push({ from: current.h, to, relationId: id });
                if (!seen.has(key)) {
                    seen.add(key);
                    nodes.push(to);
                    queue.push({ h: to, depth: current.depth + 1 });
                }
            }
        }
        return { nodes, edges, truncated, ...(costWarning ? { costWarning } : {}) };
    }
    function dispatch(raw: unknown): Response {
        let id = 'invalid';
        try {
            const req = request(raw);
            id = req.id;
            if (disposed || !enabled) fail('NO_BRIDGE', 'Bridge disabled');
            const a = req.args ?? {},
                limit = safeInt(a.limit, 100, LIMITS.page),
                cursor = str(a.cursor);
            let data: unknown;
            for (const r of worlds.values()) if (r.disposed) retire(r);
            if (req.op === 'handshake')
                data = {
                    protocol: { major: PROTOCOL_VERSION, minor: 0 },
                    sessionId,
                    capabilities: [
                        'entities',
                        'numeric',
                        'multi',
                        'relations',
                        'queries',
                        'resources',
                        'state',
                        'events',
                        'systems',
                        'capture',
                        'renderer',
                    ],
                    limits: LIMITS,
                };
            else if (req.op === 'listWorlds')
                data = page(
                    [...worlds.values()].map((r) => ({
                        id: r.id,
                        label: r.config.label.slice(0, 512),
                        ...(r.epoch === undefined ? {} : { epoch: r.epoch }),
                        alive: !r.disposed,
                    })),
                    cursor,
                    limit,
                    sessionId,
                );
            else {
                const r = get(req.worldId);
                if (['describeWorld', 'listDescriptors', 'listResources', 'listState', 'listEvents', 'listSystems', 'setCapture'].includes(req.op))
                    refresh.get(r.id)?.();
                const { events, states, systems } = journals.get(r.id)!;
                if (req.op.startsWith('renderer.')) {
                    data = rendererDto(renderers.dispatch(r, req.op, a, limit, cursor));
                } else switch (req.op) {
                    case 'describeWorld':
                        data = {
                            id: r.id,
                            label: r.config.label.slice(0, 512),
                            ...(r.epoch === undefined ? {} : { epoch: r.epoch }),
                            alive: true,
                            structuralVersion: r.world.structuralVersion,
                            registeredTypes: r.descriptors.size,
                            observation: {
                                coreRequested: !!r.config.observeCore,
                                events:
                                    !!r.config.observeCore &&
                                    typeof (r.world.events as unknown as { observe?: unknown }).observe ===
                                        'function',
                                state:
                                    !!r.config.observeCore &&
                                    typeof (r.world.state as unknown as { observeDispatch?: unknown })
                                        .observeDispatch === 'function',
                            },
                        };
                        break;
                    case 'listDescriptors': {
                        let ds = [...r.descriptors.values()].map((d) => r.info(d));
                        if (typeof a.kind === 'string') ds = ds.filter((d) => d.kind === a.kind);
                        if (typeof a.search === 'string')
                            ds = ds.filter((d) =>
                                d.label.toLowerCase().includes((a.search as string).toLowerCase()),
                            );
                        data = page(ds, cursor, limit, r.id + JSON.stringify([a.kind, a.search]));
                        break;
                    }
                    case 'listEntities':
                    case 'query':
                    case 'countQuery': {
                        const work = safeInt(a.workBudget, LIMITS.scan, LIMITS.scan);
                        const p = queryPage(
                            r,
                            a.filter,
                            cursor,
                            req.op === 'countQuery' ? work : limit,
                            work,
                        );
                        if (req.op === 'countQuery')
                            data = {
                                count: p.matchedBefore + p.items.length,
                                exact: !p.hasMore,
                                nextCursor: p.nextCursor,
                                scanned: p.scanned,
                                source: p.source,
                                ...(p.costWarning ? { costWarning: p.costWarning } : {}),
                            };
                        else data = { ...p, items: p.items.map((e) => summarize(r, e)) };
                        break;
                    }
                    case 'inspectEntity': {
                        if (!handle(a.handle)) fail('INVALID_REQUEST', 'Invalid entity handle');
                        data = detail(r, a.handle, a);
                        break;
                    }
                    case 'inspectGraph': {
                        if (!handle(a.handle) || typeof a.relationId !== 'string')
                            fail('INVALID_REQUEST', 'Invalid graph request');
                        data = graph(r, a.handle, a.relationId, a);
                        break;
                    }
                    case 'listEvents':
                        data = page(
                            [...r.events.values()].map((d) => ({
                                id: d.id,
                                label: clipText(d.label, 512) ?? clipText(d.definition.name, 512) ?? d.id,
                                ...(clipText(d.description ?? ('description' in d.definition ? d.definition.description : undefined), 2048)
                                    ? { description: clipText(d.description ?? ('description' in d.definition ? d.definition.description : undefined), 2048)! } : {}),
                            })),
                            cursor,
                            limit,
                            r.id + 'events',
                        );
                        break;
                    case 'listResources':
                        data = page(
                            [...r.resources.values()].map((d) => r.resourceInfo(d)),
                            cursor,
                            limit,
                            r.id + 'resources',
                        );
                        break;
                    case 'inspectResource': {
                        const d = r.resources.get(str(a.resourceId) ?? '');
                        if (!d) fail('UNKNOWN_DESCRIPTOR', 'Resource unavailable');
                        const info = r.resourceInfo(d);
                        if (!info.present) {
                            data = { info, value: { kind: 'unsupported', reason: 'absent' } };
                            break;
                        }
                        const alias = d.stateId ? r.states.get(d.stateId) : undefined;
                        if (alias && alias.definition.resource.key === d.definition.key && !d.project) {
                            const h = r.world.state.tryGet(alias.definition);
                            data = {
                                info,
                                value: h
                                    ? project(h.read(), alias.project)
                                    : { kind: 'unsupported', reason: 'absent' },
                            };
                        } else data = { info, value: project(r.world.getResource(d.definition), d.project) };
                        break;
                    }
                    case 'listState':
                        data = page(
                            [...r.states.values()].map((d) => r.stateInfo(d)),
                            cursor,
                            limit,
                            r.id + 'state',
                        );
                        break;
                    case 'inspectState': {
                        const d = r.states.get(str(a.stateId) ?? '');
                        if (!d) fail('UNKNOWN_DESCRIPTOR', 'State unavailable');
                        const h = r.world.state.tryGet(d.definition),
                            info = r.stateInfo(d);
                        const value: ValueNode = h
                            ? project(h.read(), d.project)
                            : { kind: 'unsupported', reason: 'absent' };
                        if (h && a.observe === true) {
                            const previous = r.observed.get(h);
                            const changes = previous ? compareValues(previous, value) : [];
                            r.observed.set(h, value);
                            data = {
                                info,
                                value,
                                observed: { provenance: 'observed', hasPrevious: !!previous, changes },
                            };
                        } else data = { info, value };
                        break;
                    }
                    case 'listSystems':
                        data = page(
                            [...r.systems.values()].map((x) => r.systemInfo(x.id)),
                            cursor,
                            limit,
                            r.id + 'systems',
                        );
                        break;
                    case 'inspectSystem': {
                        const d = r.systems.get(str(a.systemId) ?? '');
                        if (!d) fail('UNKNOWN_DESCRIPTOR', 'System unavailable');
                        data = r.systemInfo(d.id);
                        break;
                    }
                    case 'describeCapture':
                        data = [events.info(), states.info(), systems.info()];
                        break;
                    case 'setCapture': {
                        const stream =
                            a.stream === 'events'
                                ? events
                                : a.stream === 'state'
                                  ? states
                                  : a.stream === 'systems'
                                    ? systems
                                    : undefined;
                        if (!stream || typeof a.enabled !== 'boolean' || typeof a.owner !== 'string')
                            fail('INVALID_REQUEST', 'Invalid capture request');
                        stream.set(a.owner, a.enabled);
                        if (stream === systems) updateProfiling(r, systems);
                        else updateObservation(r, stream, stream === events ? 'events' : 'state');
                        data = [events.info(), states.info(), systems.info()];
                        break;
                    }
                    case 'readEvents':
                    case 'readStateChanges': {
                        const stream = req.op === 'readEvents' ? events : states;
                        const after = a.afterSequence === undefined ? 0 : a.afterSequence;
                        if (!integer(after, 0, Number.MAX_SAFE_INTEGER))
                            fail('INVALID_REQUEST', 'Invalid sequence');
                        data = stream.read(after, limit, str(a.channelId ?? a.stateId));
                        break;
                    }
                    default:
                        fail('UNSUPPORTED_CAPABILITY', 'Operation unavailable');
                }
            }
            const response: Response = {
                v: 1,
                id,
                sessionId,
                ok: true,
                data: json(data),
                capturedAt: clock(),
            };
            if (utf8Bytes(JSON.stringify(response)) > LIMITS.responseBytes)
                fail('LIMIT_REACHED', 'Response exceeds byte limit; request a smaller page or section');
            return response;
        } catch (e) {
            return {
                v: 1,
                id,
                sessionId,
                ok: false,
                error: {
                    code: e instanceof DevtoolsError ? e.code : 'SNAPSHOT_FAILED',
                    message: errorText(e),
                },
                capturedAt: clock(),
            };
        }
    }
    /** Подключает нативное наблюдение только на время записи выбранного потока. */
    function updateObservation(r: Registry, journal: Journal, stream: 'events' | 'state'): void {
        const key = r.id + ':' + stream;
        observations.get(key)?.();
        const lease = journal.info();
        if (!lease.enabled || !r.config.observeCore) return;
        let off: (() => void) | undefined;
        if (stream === 'events') {
            const bus = r.world.events as unknown as {
                observe?: (fn: (o: { definition: { key: symbol }; value: unknown; stage: string }) => void) => () => void;
            };
            off = bus.observe?.((o) => {
                if (!journal.info().enabled) { observations.get(key)?.(); return; }
                const d = r.byEvent.get(o.definition.key);
                if (d) journal.append('dispatch-' + o.stage, d.id, o.value,
                    { worldId: r.id, provenance: 'core-send' }, d.project);
            });
        } else {
            const state = r.world.state as unknown as {
                observeDispatch?: (fn: (o: {
                    definition: { key: symbol }; handle: { read(): object };
                    dirty: number; version: number; stage: string;
                }) => void) => () => void;
            };
            off = state.observeDispatch?.((o) => {
                if (!journal.info().enabled) { observations.get(key)?.(); return; }
                const d = r.byState.get(o.definition.key);
                if (d) journal.append('dispatch-' + o.stage, d.id, o.handle.read(), {
                    worldId: r.id, dirty: o.dirty >>> 0, version: o.version, provenance: 'core-dispatch',
                }, d.project);
            });
        }
        if (!off) return;
        let timer: ReturnType<typeof setTimeout>;
        const expire = () => {
            const current = journal.info();
            if (!current.enabled) observations.get(key)?.();
            else timer = setTimeout(expire, Math.max(1, (current.expiresAt ?? Date.now()) - Date.now()));
        };
        timer = setTimeout(expire, Math.max(1, (lease.expiresAt ?? Date.now()) - Date.now()));
        observations.set(key, () => {
            clearTimeout(timer);
            off!();
            observations.delete(key);
        });
    }
    /** Устанавливает наблюдатель только на время активной аренды профилирования. */
    function updateProfiling(r: Registry, journal: Journal): void {
        profiling.get(r.id)?.();
        const lease = journal.info();
        if (!lease.enabled || !refresh.has(r.id)) return;
        const registry = r.world.systems as unknown as {
            observeExecutions?: (observer: (entry: { system: { id: number; sequence: number }; durationMs: number; error?: unknown }) => void) => () => void;
        };
        if (!registry.observeExecutions) return;
        const off = registry.observeExecutions((entry) => {
            if (!journal.info().enabled) {
                profiling.get(r.id)?.();
                return;
            }
            let info = [...r.systems.values()].find((x) => x.sequence === entry.system.sequence);
            if (!info) {
                refresh.get(r.id)?.();
                info = [...r.systems.values()].find((x) => x.sequence === entry.system.sequence);
            }
            if (!info || r.manuallyInstrumented.has(info.id)) return;
            const ms = entry.durationMs;
            recordSample(r, info.id, ms, journal, 'core-invocation');
            if ('error' in entry) info.lastErrorPhase = 'update';
        });
        let timer: ReturnType<typeof setTimeout>;
        const expire = () => {
            const current = journal.info();
            if (!current.enabled) profiling.get(r.id)?.();
            else timer = setTimeout(expire, Math.max(1, (current.expiresAt ?? Date.now()) - Date.now()));
        };
        timer = setTimeout(expire, Math.max(1, (lease.expiresAt ?? Date.now()) - Date.now()));
        profiling.set(r.id, () => {
            clearTimeout(timer);
            off();
            profiling.delete(r.id);
        });
    }
    function lifecycle<T>(r: Registry, id: string, phase: 'init' | 'update' | 'destroy', action: () => T): T {
        const info = r.systems.get(id);
        try {
            const result = action();
            if (info && phase !== 'update') info.lifecycle = phase === 'init' ? 'initialized' : 'destroyed';
            return result;
        } catch (error) {
            if (info) {
                info.lastErrorPhase = phase;
                if (phase !== 'update') info.lifecycle = 'error';
            }
            throw error;
        }
    }
    function recordTiming(r: Registry, id: string, action: () => unknown): unknown {
        const info = r.systems.get(id);
        if (!info) fail('UNKNOWN_DESCRIPTOR', 'System unavailable');
        const systems = journals.get(r.id)?.systems;
        if (!systems?.info().enabled) return action();
        const start = nowMs();
        try {
            return action();
        } finally {
            const ms = Math.max(0, nowMs() - start);
            recordSample(r, id, ms, systems, 'wrapped-invocation');
        }
    }
    function recordSample(r: Registry, id: string, ms: number, systems: Journal, provenance: string): void {
        const info = r.systems.get(id);
        if (!info) return;
        const calls = (info.calls ?? 0) + 1;
        r.sample(id, ms);
        info.lastMs = ms;
        info.maxMs = Math.max(info.maxMs ?? 0, ms);
        info.meanMs = (info.meanMs ?? 0) + (ms - (info.meanMs ?? 0)) / calls;
        info.calls = calls;
        systems.append('update', id, { durationMs: ms }, { worldId: r.id, provenance });
    }
    const connection: DevtoolsConnection = {
        sessionId,
        request: dispatch,
        addWorld,
        registerRendererProviders(worldId, providers) {
            get(worldId);
            return renderers.register(worldId, providers);
        },
        registerRendererDiscovery(worldId, read) {
            get(worldId);
            return renderers.registerDiscovery(worldId, read);
        },
        worldId: (w) => [...worlds.values()].find((r) => r.world === w && !r.disposed)?.id,
        dispose() {
            if (disposed) return;
            disposed = true;
            for (const off of [...cleanup.values()]) off();
            journals.clear();
            if (root[BRIDGE_KEY] === connection) delete root[BRIDGE_KEY];
        },
        recordEvent(worldId, id, value) {
            const r = get(worldId),
                d = r.events.get(id);
            if (!d) fail('UNKNOWN_DESCRIPTOR', 'Event unavailable');
            const events = journals.get(r.id)!.events;
            if (events.info().enabled)
                events.append('mark', id, value, { worldId, provenance: 'app-mark' }, d.project);
        },
        captureState(worldId, id, value) {
            const r = get(worldId),
                d = r.states.get(id);
            if (!d) fail('UNKNOWN_DESCRIPTOR', 'State unavailable');
            const states = journals.get(r.id)!.states;
            if (states.info().enabled)
                states.append('observed', id, value, { worldId, provenance: 'app-observation' }, d.project);
        },
        instrumentSystem<T extends System | SystemFunction>(worldId: string, id: string, system: T): T {
            const r = get(worldId);
            if (!r.systems.has(id)) fail('UNKNOWN_DESCRIPTOR', 'System unavailable');
            r.manuallyInstrumented.add(id);
            if (typeof system === 'function')
                return function (this: unknown, ...args: Parameters<SystemFunction>) {
                    return lifecycle(r, id, 'update', () =>
                        recordTiming(r, id, () => system.apply(this, args)),
                    );
                } as T;
            const original = system as System;
            const wrapped = Object.create(original) as System;
            wrapped.update = function (this: unknown, ...args: Parameters<System['update']>) {
                return lifecycle(r, id, 'update', () =>
                    recordTiming(r, id, () => original.update.apply(original, args)),
                ) as void;
            };
            if (original.init)
                wrapped.init = (...args) =>
                    lifecycle(r, id, 'init', () => original.init!.apply(original, args));
            if (original.destroy)
                wrapped.destroy = (...args) =>
                    lifecycle(r, id, 'destroy', () => original.destroy!.apply(original, args));
            return wrapped as T;
        },
        instrumentDefinition<C extends object>(worldId: string, id: string, definition: SystemDefinition<C>) {
            const r = get(worldId);
            if (!r.systems.has(id)) fail('UNKNOWN_DESCRIPTOR', 'System unavailable');
            r.manuallyInstrumented.add(id);
            const wrapped: SystemDefinition<C> = {
                createContext: (w: World) => lifecycle(r, id, 'init', () => definition.createContext(w)),
                init: (ctx: C, w: World) => lifecycle(r, id, 'init', () => definition.init?.(ctx, w)),
                update: (ctx: C, dt: number, w: World) => {
                    lifecycle(r, id, 'update', () =>
                        recordTiming(r, id, () => definition.update(ctx, dt, w)),
                    );
                },
                destroy: (ctx: C, w: World) =>
                    lifecycle(r, id, 'destroy', () => definition.destroy?.(ctx, w)),
            };
            return createSystem<C, SystemDefinition<C>>(wrapped);
        },
    };
    if (enabled) {
        try {
            for (const config of initial ?? []) addWorld(config);
            initial = undefined;
            root[BRIDGE_KEY] = connection;
        } catch (e) {
            connection.dispose();
            throw e;
        }
    }
    return connection;
}
