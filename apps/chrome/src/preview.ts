import type {
    Operation,
    Json,
    Response,
    EntityHandle,
    DescriptorInfo,
    ValueNode,
    QueryNode,
} from '@forge-ecs/devtools/protocol';
const descriptors: DescriptorInfo[] = [
    { id: 'position', label: 'Position', kind: 'numeric' },
    { id: 'walker', label: 'Pedestrian', kind: 'tag' },
    { id: 'bus', label: 'Bus', kind: 'tag' },
    { id: 'waiting', label: 'Waiting for bus', kind: 'component' },
    { id: 'queue', label: 'Passengers', kind: 'multi' },
    { id: 'route', label: 'Assigned bus', kind: 'relation' },
];
const worlds = [
    { id: 'city', label: 'City', epoch: 1, alive: true, entityCount: 121 },
    { id: 'sim', label: 'Simulation', epoch: 1, alive: true, entityCount: 4 },
];
const handle = (worldId: string, id: number): EntityHandle => ({ worldId, epoch: 1, id, generation: 0 });
const entities = (w: string) =>
    Array.from({ length: w === 'city' ? 121 : 4 }, (_, i) => ({
        handle: handle(w, i),
        label: i === 0 ? 'Bus 01' : 'Pedestrian ' + String(i).padStart(3, '0'),
        descriptorIds: i === 0 ? ['position', 'bus', 'queue'] : ['position', 'walker', 'waiting', 'route'],
    }));
const scalar = (value: null | boolean | number | string): ValueNode => ({ kind: 'scalar', value });
function match(n: QueryNode | undefined, e: ReturnType<typeof entities>[number]): boolean {
    if (!n) return true;
    if ('ids' in n) {
        if (n.op === 'all') return n.ids.every((x) => e.descriptorIds.includes(x));
        if (n.op === 'none') return n.ids.every((x) => !e.descriptorIds.includes(x));
        return !n.ids.length || n.ids.some((x) => e.descriptorIds.includes(x));
    }
    if (n.op === 'and') return n.nodes.every((x) => match(x, e));
    if (n.op === 'or') return n.nodes.some((x) => match(x, e));
    if (n.op === 'not') return !match(n.node, e);
    return e.descriptorIds.includes('route') && (!('target' in n) || n.target.id === 0);
}
function paged<T>(items: T[], args: Record<string, Json> = {}) {
    const start = Number(args.cursor ?? 0),
        limit = Math.min(200, Number(args.limit ?? 100));
    const end = start + limit;
    return {
        items: items.slice(start, end),
        nextCursor: end < items.length ? String(end) : null,
        hasMore: end < items.length,
        total: items.length,
        source: 'Preview fixture',
    };
}
const captures: Record<string, boolean> = { events: false, state: false, systems: false };
export async function previewRequest(
    op: Operation,
    w = 'city',
    args: Record<string, Json> = {},
): Promise<Response> {
    let data: unknown;
    const h = args.handle as unknown as EntityHandle | undefined;
    const es = entities(w);
    const filtered = es.filter((e) => match(args.filter as unknown as QueryNode, e));
    switch (op) {
        case 'handshake':
            data = {
                protocol: { major: 1, minor: 0 },
                sessionId: 'preview',
                capabilities: ['entities', 'queries', 'resources', 'state', 'events', 'systems', 'relations'],
                limits: { pageSize: 200 },
            };
            break;
        case 'listWorlds':
            data = paged(worlds, args);
            break;
        case 'describeWorld':
            data = { entityCount: es.length, source: 'Preview fixture' };
            break;
        case 'listDescriptors':
            data = paged(descriptors, args);
            break;
        case 'listEntities':
        case 'query':
            data = paged(filtered, args);
            break;
        case 'countQuery':
            data = { count: filtered.length, complete: true, source: 'Preview fixture' };
            break;
        case 'inspectEntity': {
            const e = es.find((x) => x.handle.id === h?.id);
            data = {
                handle: h,
                alive: !!e,
                label: e?.label,
                capturedAt: Date.now(),
                components: (e?.descriptorIds ?? []).map((id) => ({
                    descriptorId: id,
                    ...(id === 'position'
                        ? {
                              numeric: [
                                  { field: 'x', type: 'f32', value: (h?.id ?? 0) * 1.5 },
                                  { field: 'y', type: 'f32', value: 42 },
                              ],
                          }
                        : id === 'queue'
                          ? { multi: paged([scalar('Passenger 1'), scalar('Passenger 2')]) }
                          : id === 'route'
                            ? { relations: paged([handle(w, 0)]) }
                            : id === 'waiting'
                              ? {
                                    value: {
                                        kind: 'object',
                                        id: 1,
                                        entries: [{ key: 'seconds', value: scalar(3.2) }],
                                    },
                                }
                              : {}),
                })),
            };
            break;
        }
        case 'inspectGraph':
            data = {
                nodes: h ? [h, handle(w, 0)] : [],
                edges: h ? [{ from: h, to: handle(w, 0), relationId: 'route' }] : [],
                truncated: false,
            };
            break;
        case 'listResources':
            data = paged([{ id: 'clock', label: 'Simulation clock', present: true }], args);
            break;
        case 'inspectResource':
            data = {
                info: { id: 'clock', label: 'Simulation clock', present: true },
                value: { kind: 'object', id: 1, entries: [{ key: 'tick', value: scalar(120) }] },
            };
            break;
        case 'listState':
            data = paged(
                [
                    {
                        id: 'traffic',
                        label: 'Traffic state',
                        present: true,
                        version: 4,
                        dirty: 2,
                        sections: [{ name: 'Routes', mask: 2 }],
                    },
                ],
                args,
            );
            break;
        case 'inspectState':
            data = {
                info: { id: 'traffic', label: 'Traffic state', present: true, version: 4, dirty: 2 },
                value: { kind: 'object', id: 1, entries: [{ key: 'activeBuses', value: scalar(1) }] },
            };
            break;
        case 'listSystems':
            data = paged(
                [
                    {
                        id: 'move',
                        label: 'Movement',
                        phase: 'update',
                        group: 'Simulation',
                        ...(captures.systems ? { calls: 12, lastMs: 0.6, meanMs: 0.7, maxMs: 1.2 } : {}),
                    },
                ],
                args,
            );
            break;
        case 'inspectSystem':
            data = {
                id: 'move',
                label: 'Movement',
                phase: 'update',
                group: 'Simulation',
                ...(captures.systems ? { calls: 12, lastMs: 0.6, meanMs: 0.7, maxMs: 1.2 } : {}),
            };
            break;
        case 'listEvents':
            data = paged([{ id: 'board', label: 'Passenger boarded' }], args);
            break;
        case 'setCapture':
            captures[String(args.stream)] = args.enabled === true;
        case 'describeCapture':
            data = Object.entries(captures).map(([stream, enabled]) => ({
                stream,
                enabled,
                newest: 0,
                dropped: 0,
                count: 0,
                bytes: 0,
            }));
            break;
        case 'readEvents':
        case 'readStateChanges': {
            const stream = op === 'readEvents' ? 'events' : 'state';
            data = {
                records: [],
                nextSequence: 0,
                oldestAvailable: 0,
                newest: 0,
                gap: false,
                capture: { stream, enabled: captures[stream], newest: 0, dropped: 0, count: 0, bytes: 0 },
            };
            break;
        }
    }
    return {
        v: 1,
        id: 'preview',
        sessionId: 'preview',
        ok: true,
        capturedAt: Date.now(),
        data: data as Json,
    };
}
