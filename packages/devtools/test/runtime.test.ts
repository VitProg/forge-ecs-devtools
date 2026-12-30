import test from 'node:test';
import assert from 'node:assert/strict';
import {
    createWorld,
    component,
    tag,
    multiComponent,
    relation,
    numericComponent,
    F32,
    resource,
    event,
    state,
} from '@forge-ecs/core';
import { attachDevtools, BRIDGE_KEY, snapshot } from '../src/index.js';

test('snapshot не вызывает getters, toJSON и пользовательские итераторы', () => {
    let calls = 0;
    const value: any = {
        a: 1,
        get danger() {
            calls++;
            throw Error('getter');
        },
        toJSON() {
            calls++;
            return 0;
        },
        [Symbol.iterator]() {
            calls++;
            throw Error('iterator');
        },
    };
    value.self = value;
    const node = snapshot(value);
    assert.equal(calls, 0);
    assert.equal(node.kind, 'object');
    if (node.kind === 'object') {
        assert.equal(node.entries.find((e) => e.key === 'danger')?.value.kind, 'unsupported');
        assert.equal(node.entries.find((e) => e.key === 'self')?.value.kind, 'reference');
    }
    const a = new Float32Array(10000);
    assert.equal(snapshot(a).kind, 'typed-array');
    assert.equal(a.byteLength, 40000);
    assert.equal(
        snapshot(
            new Proxy(
                {},
                {
                    ownKeys() {
                        throw Error('proxy');
                    },
                },
            ),
        ).kind,
        'error',
    );
});

test('world lifetime, paged query, graph, inspector, streams and cleanup', () => {
    const Pos = numericComponent({ x: F32 }, { name: 'Position' });
    const Active = tag({ name: 'Active' }),
        Bag = multiComponent(() => ({ n: 0 }), { name: 'Bag' });
    const Link = relation({ name: 'Link', many: true }),
        E = event<number>({ name: 'E' });
    const R = resource<{ n: number }>({ name: 'R' });
    const S = state({ stableId: 's', createData: () => ({ n: 0 }) });
    const w = createWorld();
    w.types.component(Pos).tag(Active).multi(Bag).relation(Link);
    w.setResource(R, { n: 3 });
    w.state.register(S);
    w.initialize();
    const a = w.newEntity().set(Pos, { x: 1 }).setTag(Active);
    const b = w.newEntity().set(Pos, { x: 2 });
    a.link(Link, b);
    b.link(Link, a);
    a.multi(Bag).add({ n: 7 });
    const connection = attachDevtools({
        enabled: true,
        worlds: [
            {
                world: w,
                label: 'test',
                observeCore: true,
                descriptors: [
                    { id: 'p', definition: Pos },
                    { id: 'a', definition: Active },
                    { id: 'm', definition: Bag },
                    { id: 'l', definition: Link },
                ],
                resources: [{ id: 'r', definition: R }],
                states: [{ id: 's', definition: S }],
                events: [{ id: 'e', definition: E }],
                systems: [{ id: 'sys' }],
            },
        ],
    });
    const worldId = connection.worldId(w)!;
    let serial = 0;
    const call = (op: string, args: unknown = {}) =>
        connection.request({ v: 1, id: String(++serial), op, worldId, args });
    const data = (op: string, args: unknown = {}) => {
        const r = call(op, args);
        assert.equal(r.ok, true, JSON.stringify(r.error));
        return r.data as any;
    };
    assert.ok((globalThis as any)[BRIDGE_KEY]);
    const p = data('query', { filter: { op: 'all', ids: ['a'] }, limit: 1 });
    assert.equal(p.items.length, 1);
    const h = p.items[0].handle;
    assert.equal(data('inspectEntity', { handle: h }).alive, true);
    const graph = data('inspectGraph', { handle: h, relationId: 'l', maxDepth: 4 });
    assert.equal(graph.nodes.length, 2);
    assert.equal(graph.edges.length, 2);
    const q = data('query', { filter: { op: 'relatedTo', relationId: 'l', target: h } });
    assert.equal(q.items[0].handle.id, b.id);
    assert.equal(data('inspectResource', { resourceId: 'r' }).info.present, true);
    assert.equal(data('inspectState', { stateId: 's' }).info.present, true);
    data('setCapture', { stream: 'events', enabled: true, owner: 'test' });
    w.sendEvent(E, 5);
    assert.deepEqual(
        data('readEvents').records.map((r: any) => r.kind),
        ['dispatch-before', 'dispatch-completed'],
    );
    data('setCapture', { stream: 'systems', enabled: true, owner: 'test' });
    const measured = connection.instrumentSystem(worldId, 'sys', () => {});
    measured(0, w);
    assert.equal(data('inspectSystem', { systemId: 'sys' }).calls, 1);
    w.reset();
    assert.equal(data('inspectEntity', { handle: h }).alive, false);
    connection.dispose();
    assert.equal((globalThis as any)[BRIDGE_KEY], undefined);
    assert.equal(call('listWorlds').ok, false);
    w.dispose();
});

test('disabled attach, malformed requests, leases and stale cursors', () => {
    const w = createWorld();
    w.initialize();
    const disabled = attachDevtools({ enabled: false });
    assert.equal((globalThis as any)[BRIDGE_KEY], undefined);
    disabled.dispose();
    const c = attachDevtools({ enabled: true, worlds: [{ world: w, label: 'w' }] });
    const worldId = c.worldId(w)!;
    const call = (op: string, args: unknown = {}) => c.request({ v: 1, id: 'x', op, worldId, args });
    assert.equal(c.request({ v: 2, id: 'x', op: 'handshake' }).error?.code, 'PROTOCOL_MISMATCH');
    assert.equal(
        call('query', { filter: { op: 'all', ids: ['missing'] } }).error?.code,
        'UNKNOWN_DESCRIPTOR',
    );
    call('setCapture', { stream: 'events', enabled: true, owner: 'one' });
    assert.equal(call('setCapture', { stream: 'events', enabled: false, owner: 'two' }).error?.code, 'BUSY');
    w.newEntity();
    w.newEntity();
    const first = call('listEntities', { limit: 1 }) as any;
    w.newEntity();
    assert.equal(
        call('listEntities', { limit: 1, cursor: first.data.nextCursor }).error?.code,
        'CURSOR_INVALIDATED',
    );
    c.dispose();
    w.dispose();
});

test('UTF-8 response cap, bounded labels and request accessors', () => {
    const w = createWorld();
    w.initialize();
    const descriptors = Array.from({ length: 100 }, (_, i) => ({
        id: String(i),
        definition: tag({ name: '界'.repeat(800) }),
    }));
    const c = attachDevtools({
        enabled: true,
        worlds: [{ world: w, label: '界'.repeat(10000), descriptors }],
    });
    const worldId = c.worldId(w)!;
    let reads = 0;
    const malformed = {
        v: 1,
        id: 'x',
        op: 'handshake',
        get args() {
            reads++;
            throw Error('getter');
        },
    };
    assert.equal(c.request(malformed).ok, false);
    assert.equal(reads, 0);
    const worlds = c.request({ v: 1, id: 'x', op: 'listWorlds' }).data as any;
    assert.equal(worlds.items[0].label.length, 512);
    const response = c.request({ v: 1, id: 'x', op: 'listDescriptors', worldId, args: { limit: 100 } });
    assert.equal(response.error?.code, 'LIMIT_REACHED');
    c.dispose();
    w.dispose();
});

test('typed array length overrides are not invoked', () => {
    let calls = 0;
    class CustomArray extends Float32Array {
        get length() {
            calls++;
            throw Error('length');
        }
    }
    const value = new CustomArray(10);
    const node = snapshot(value);
    assert.equal(node.kind, 'typed-array');
    assert.equal(calls, 0);
});

test('expired leases do not execute capture projectors', () => {
    const original = Date.now;
    let time = 1000;
    Date.now = () => time;
    const w = createWorld();
    w.initialize();
    const E = event<number>({ name: 'E' });
    let projections = 0;
    const c = attachDevtools({
        enabled: true,
        worlds: [
            {
                world: w,
                label: 'w',
                observeCore: true,
                events: [
                    {
                        id: 'e',
                        definition: E,
                        project: (v) => {
                            projections++;
                            return v;
                        },
                    },
                ],
                systems: [{ id: 's' }],
            },
        ],
    });
    try {
        const worldId = c.worldId(w)!;
        const call = (op: string, args: unknown = {}) => c.request({ v: 1, id: 'x', op, worldId, args });
        call('setCapture', { stream: 'events', enabled: true, owner: 'x' });
        call('setCapture', { stream: 'systems', enabled: true, owner: 'x' });
        w.sendEvent(E, 1);
        assert.equal(projections, 2);
        time += 30001;
        w.sendEvent(E, 2);
        c.recordEvent(worldId, 'e', 3);
        const fn = c.instrumentSystem(worldId, 's', () => {});
        fn(0, w);
        assert.equal(projections, 2);
        assert.equal((call('inspectSystem', { systemId: 's' }).data as any).calls, 0);
    } finally {
        Date.now = original;
        c.dispose();
        w.dispose();
    }
});

test('журналы и leases изолированы по миру при одинаковых каналах', () => {
    const E = event<number>({ name: 'E' });
    const a = createWorld(),
        b = createWorld();
    a.initialize();
    b.initialize();
    const c = attachDevtools({
        enabled: true,
        worlds: [a, b].map((world) => ({
            world,
            label: 'same',
            observeCore: true,
            events: [{ id: 'e', definition: E }],
        })),
    });
    try {
        const aid = c.worldId(a)!,
            bid = c.worldId(b)!;
        const call = (worldId: string, op: string, args: unknown = {}) =>
            c.request({ v: 1, id: 'x', op, worldId, args });
        call(aid, 'setCapture', { stream: 'events', enabled: true, owner: 'a' });
        call(bid, 'setCapture', { stream: 'events', enabled: true, owner: 'b' });
        a.sendEvent(E, 1);
        b.sendEvent(E, 2);
        const ar = (call(aid, 'readEvents').data as any).records;
        const br = (call(bid, 'readEvents').data as any).records;
        assert.equal(ar.length, 2);
        assert.equal(br.length, 2);
        assert.equal(ar[0].value.value, 1);
        assert.equal(br[0].value.value, 2);
        assert.equal(ar[0].metadata.worldId, aid);
        assert.equal(br[0].metadata.worldId, bid);
    } finally {
        c.dispose();
        a.dispose();
        b.dispose();
    }
});

test('lifecycle отражает только наблюдаемые вызовы, порядок объявлен приложением', () => {
    const w = createWorld();
    w.initialize();
    const c = attachDevtools({
        enabled: true,
        worlds: [{ world: w, label: 'w', systems: [{ id: 's', order: 7, sequence: 2 }, { id: 'u' }] }],
    });
    const worldId = c.worldId(w)!;
    const info = (id: string) =>
        c.request({ v: 1, id: 'x', op: 'inspectSystem', worldId, args: { systemId: id } }).data as any;
    const system = c.instrumentSystem(worldId, 's', {
        init() {},
        update() {
            throw Error('update');
        },
        destroy() {},
    });
    try {
        assert.equal(info('s').order, 7);
        assert.equal(info('s').sequence, 2);
        assert.equal(info('s').lifecycle, undefined);
        assert.equal(info('u').order, undefined);
        system.init!(w);
        assert.equal(info('s').lifecycle, 'initialized');
        assert.throws(() => system.update(0, w));
        assert.equal(info('s').lastErrorPhase, 'update');
        system.destroy!(w);
        assert.equal(info('s').lifecycle, 'destroyed');
        const bad = c.instrumentSystem(worldId, 'u', {
            init() {
                throw Error('init');
            },
            update() {},
        });
        assert.throws(() => bad.init!(w));
        assert.equal(info('u').lifecycle, 'error');
    } finally {
        c.dispose();
        w.dispose();
    }
});

test('освобождённый мир удаляется из bridge при следующем запросе', () => {
    const a = createWorld(),
        b = createWorld();
    a.initialize();
    b.initialize();
    const c = attachDevtools({
        enabled: true,
        worlds: [
            { world: a, label: 'a' },
            { world: b, label: 'b' },
        ],
    });
    const aid = c.worldId(a)!,
        bid = c.worldId(b)!;
    c.request({
        v: 1,
        id: 'x',
        op: 'setCapture',
        worldId: aid,
        args: { stream: 'events', owner: 'x', enabled: true },
    });
    a.dispose();
    const worlds = c.request({ v: 1, id: 'x', op: 'listWorlds' }).data as any;
    assert.deepEqual(
        worlds.items.map((x: any) => x.id),
        [bid],
    );
    assert.equal(c.worldId(a), undefined);
    assert.equal(c.request({ v: 1, id: 'x', op: 'describeCapture', worldId: aid }).error?.code, 'WORLD_GONE');
    c.dispose();
    b.dispose();
});

test('bounded relation pages, graph and negation fail closed on excessive fanout', () => {
    const Link = relation({ name: 'Link', many: true });
    const w = createWorld();
    w.types.relation(Link);
    w.initialize();
    const root = w.newEntity();
    const leaves = Array.from({ length: 2001 }, () => w.newEntity());
    for (const leaf of leaves) root.link(Link, leaf);
    const c = attachDevtools({
        enabled: true,
        worlds: [{ world: w, label: 'w', descriptors: [{ id: 'l', definition: Link }] }],
    });
    const worldId = c.worldId(w)!,
        h = { worldId, epoch: root.epoch, id: root.id, generation: root.generation };
    const call = (op: string, args: unknown) => c.request({ v: 1, id: 'x', op, worldId, args });
    try {
        const first = call('inspectEntity', { handle: h, descriptorId: 'l', limit: 2 }).data as any;
        const p = first.components[0].relations;
        assert.equal(p.items.length, 2);
        assert.equal(p.costWarning, undefined);
        assert.ok(p.nextCursor);
        const second = call('inspectEntity', {
            handle: h,
            descriptorId: 'l',
            limit: 2,
            cursor: p.nextCursor,
        });
        assert.equal(second.ok, true);
        assert.equal(
            call('inspectEntity', { handle: h, descriptorId: 'l', limit: 2, cursor: p.nextCursor }).error
                ?.code,
            'CURSOR_INVALIDATED',
        );
        const graph = call('inspectGraph', { handle: h, relationId: 'l', maxEdges: 3 }).data as any;
        assert.equal(graph.edges.length, 3);
        assert.equal(graph.truncated, true);
        const result = call('query', {
            filter: { op: 'not', node: { op: 'relatedTo', relationId: 'l', target: h } },
        });
        assert.equal(result.error?.code, 'LIMIT_REACHED');
        const incoming = call('inspectEntity', {
            handle: {
                worldId,
                epoch: leaves[0]!.epoch,
                id: leaves[0]!.id,
                generation: leaves[0]!.generation,
            },
            descriptorId: 'l',
            direction: 'incoming',
        }).data as any;
        assert.equal(incoming.components[0].relations.items[0].id, root.id);
    } finally {
        c.dispose();
        w.dispose();
    }
});
