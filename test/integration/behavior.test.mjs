import test from 'node:test';
import assert from 'node:assert/strict';
import {
    createWorld,
    component,
    numericComponent,
    F32,
    tag,
    multiComponent,
    relation,
    event,
    state,
    resource,
    all,
    any,
    none,
    and,
    or,
    not,
    relatedTo,
    relatedFrom,
    reachableTo,
    reachableFrom,
    withTarget,
    withSource,
    createSystem,
} from '@forge-ecs/core';
import { attachDevtools, BRIDGE_KEY } from '@forge-ecs/devtools';

function fixture() {
    const Position = numericComponent({ x: F32 });
    const Name = component(() => ({ value: '' }));
    const Active = tag();
    const Items = multiComponent(() => ({ amount: 0 }));
    const Link = relation({ many: true });
    const Pulse = event();
    const Broken = event({
        clone() {
            throw Error('clone failed');
        },
    });
    const Game = state({ stableId: 'game', createData: () => ({ score: 0 }) });
    const Failing = state({
        stableId: 'failing',
        createData: () => ({ n: 0 }),
        captureDetailedChanges: () => ({
            send() {
                throw Error('state send failed');
            },
            clear() {},
            restore() {},
        }),
    });
    const Settings = resource();
    const Missing = resource();
    const Undefined = resource();
    const MissingState = state({ stableId: 'missing', createData: () => ({ n: 0 }) });
    const world = createWorld();
    world.types.component(Position).component(Name).tag(Active).multi(Items).relation(Link);
    const handle = world.state.register(Game);
    const failing = world.state.register(Failing);
    world.setResource(Settings, { speed: 3 });
    world.setResource(Undefined, undefined);
    const entities = ['A', 'B', 'C', 'D'].map((value, i) =>
        world
            .newEntity()
            .set(Name, { value })
            .set(Position, { x: i + 0.5 }),
    );
    entities[0].setTag(Active);
    entities[1].setTag(Active);
    entities[0].link(Link, entities[1]);
    entities[1].link(Link, entities[2]);
    for (let i = 0; i < 5; i++) entities[0].multi(Items).add({ amount: i });
    world.initialize();
    const config = {
        world,
        label: 'test',
        observeCore: true,
        descriptors: [
            { id: 'position', definition: Position },
            { id: 'name', definition: Name },
            { id: 'active', definition: Active },
            { id: 'items', definition: Items },
            { id: 'link', definition: Link },
        ],
        states: [
            { id: 'game', definition: Game },
            { id: 'missing', definition: MissingState },
            { id: 'failing', definition: Failing },
        ],
        resources: [
            { id: 'settings', definition: Settings },
            { id: 'missing', definition: Missing },
            { id: 'game', definition: Game.resource, stateId: 'game' },
            { id: 'undefined', definition: Undefined, present: () => true },
        ],
        events: [
            { id: 'pulse', definition: Pulse },
            { id: 'broken', definition: Broken },
        ],
        systems: [{ id: 'work' }],
    };
    const connection = attachDevtools({ enabled: true, worlds: [config] });
    const id = connection.worldId(world);
    let serial = 0;
    const raw = (op, args = {}, worldId = id) =>
        connection.request({ v: 1, id: String(++serial), op, worldId, args });
    const read = (op, args = {}, worldId = id) => {
        const r = raw(op, args, worldId);
        assert.equal(r.ok, true, JSON.stringify(r.error));
        return r.data;
    };
    const handles = entities.map((e) => ({
        worldId: id,
        epoch: e.epoch,
        id: e.id,
        generation: e.generation,
    }));
    return {
        world,
        entities,
        handles,
        id,
        connection,
        config,
        raw,
        read,
        handle,
        failing,
        Position,
        Name,
        Active,
        Items,
        Link,
        Pulse,
        Broken,
        Game,
        dispose() {
            connection.dispose();
            world.dispose();
        },
    };
}

test('logical and directed relation queries agree with native query results', () => {
    const f = fixture();
    try {
        const [a, b, c] = f.entities;
        const { Active, Position, Items, Link } = f;
        const [ha, hb, hc] = f.handles;
        const cases = [
            [
                and(all(Active), not(all(Position, Items))),
                {
                    op: 'and',
                    nodes: [
                        { op: 'all', ids: ['active'] },
                        { op: 'not', node: { op: 'all', ids: ['position', 'items'] } },
                    ],
                },
            ],
            [
                or(all(Active), none(Active)),
                {
                    op: 'or',
                    nodes: [
                        { op: 'all', ids: ['active'] },
                        { op: 'none', ids: ['active'] },
                    ],
                },
            ],
            [any(Active, Items), { op: 'any', ids: ['active', 'items'] }],
            [relatedTo(Link, b), { op: 'relatedTo', relationId: 'link', target: hb }],
            [relatedFrom(Link, a), { op: 'relatedFrom', relationId: 'link', target: ha }],
            [
                reachableTo(Link, c, { maxDepth: 3 }),
                { op: 'reachableTo', relationId: 'link', target: hc, maxDepth: 3 },
            ],
            [
                reachableFrom(Link, a, { maxDepth: 3 }),
                { op: 'reachableFrom', relationId: 'link', target: ha, maxDepth: 3 },
            ],
            [
                withTarget(Link, all(Active)),
                { op: 'withTarget', relationId: 'link', node: { op: 'all', ids: ['active'] } },
            ],
            [
                withSource(Link, all(Active)),
                { op: 'withSource', relationId: 'link', node: { op: 'all', ids: ['active'] } },
            ],
        ];
        for (const [native, filter] of cases) {
            const expected = [];
            f.world.query(native).forEach((e) => expected.push(e.id));
            const actual = f.read('query', { filter }).items.map((e) => e.handle.id);
            assert.deepEqual(actual.sort(), expected.sort(), JSON.stringify(filter));
        }
        assert.equal(
            f.raw('query', {
                filter: { op: 'withTarget', relationId: 'position', node: { op: 'all', ids: [] } },
            }).ok,
            false,
        );
    } finally {
        f.dispose();
    }
});

test('scan cursors reject mutations, other worlds and a new session', () => {
    const f = fixture();
    const other = createWorld();
    let next;
    try {
        const cursor = f.read('listEntities', { limit: 1 }).nextCursor;
        const otherWorld = f.connection.addWorld({ ...f.config, world: other, label: 'other' });
        assert.equal(f.raw('listEntities', { cursor }, otherWorld.worldId).ok, false);
        f.world.newEntity();
        assert.equal(f.raw('listEntities', { cursor }).error.code, 'CURSOR_INVALIDATED');
        const current = f.read('listEntities', { limit: 1 }).nextCursor;
        f.connection.dispose();
        next = attachDevtools({ enabled: true, worlds: [f.config] });
        const response = next.request({
            v: 1,
            id: 'next',
            op: 'listEntities',
            worldId: next.worldId(f.world),
            args: { cursor: current },
        });
        assert.equal(response.ok, false);
        assert.equal(f.connection.request({ v: 1, id: 'old', op: 'handshake' }).ok, false);
        assert.equal(f.connection.worldId(f.world), undefined);
        otherWorld.dispose();
    } finally {
        next?.dispose();
        f.dispose();
        other.dispose();
    }
    assert.equal(globalThis[BRIDGE_KEY], undefined);
});

test('numeric and multi values paginate, and directed graphs honor cycle caps', () => {
    const f = fixture();
    try {
        const [a, , c] = f.entities;
        c.link(f.Link, a);
        const h = f.handles[0];
        const inspect = (args) => f.read('inspectEntity', { handle: h, ...args });
        assert.equal(inspect({}).components.find((x) => x.descriptorId === 'position').numeric[0].value, 0.5);
        const first = inspect({ descriptorId: 'items', limit: 2 }).components[0];
        assert.equal(first.total, 5);
        assert.equal(first.multi.items.length, 2);
        const second = inspect({ descriptorId: 'items', limit: 2, cursor: first.multi.nextCursor })
            .components[0];
        assert.equal(second.multi.items.length, 2);
        const third = inspect({ descriptorId: 'items', limit: 2, cursor: second.multi.nextCursor })
            .components[0];
        assert.equal(third.multi.items.length, 1);
        assert.equal(third.multi.nextCursor, null);
        const graph = f.read('inspectGraph', {
            handle: h,
            relationId: 'link',
            maxDepth: 4,
            maxNodes: 2,
            maxEdges: 2,
        });
        assert.equal(graph.nodes.length, 2);
        assert.equal(graph.truncated, true);
        const full = f.read('inspectGraph', { handle: h, relationId: 'link', maxDepth: 4 });
        assert.equal(full.nodes.length, 3);
        assert.equal(full.edges.length, 3);
        const incoming = inspect({ descriptorId: 'link', direction: 'incoming' }).components[0].relations
            .items;
        assert.equal(incoming[0].id, c.id);
        const outgoing = inspect({ descriptorId: 'link', direction: 'outgoing' }).components[0].relations
            .items;
        assert.equal(outgoing[0].id, f.entities[1].id);
        assert.equal(a.isAlive, true);
    } finally {
        f.dispose();
    }
});

test('resource aliases, absent resources and absent states remain distinct', () => {
    const f = fixture();
    try {
        assert.equal(f.read('inspectResource', { resourceId: 'settings' }).info.present, true);
        assert.equal(f.read('inspectResource', { resourceId: 'missing' }).info.present, false);
        assert.equal(f.read('inspectResource', { resourceId: 'undefined' }).info.present, true);
        assert.equal(f.read('inspectState', { stateId: 'missing' }).info.present, false);
        f.handle.set('score', 42);
        const state = f.read('inspectState', { stateId: 'game' });
        const alias = f.read('inspectResource', { resourceId: 'game' });
        assert.deepEqual(alias.value, state.value);
        assert.equal(alias.info.stateId, 'game');
    } finally {
        f.dispose();
    }
});

test('native event/state journals preserve failure outcomes and do not retain game queues', () => {
    const f = fixture();
    try {
        f.read('setCapture', { stream: 'events', enabled: true, owner: 'qa' });
        f.read('setCapture', { stream: 'state', enabled: true, owner: 'qa' });
        f.world.sendEvent(f.Pulse, { n: 1 });
        assert.equal(f.world.events.receiverCount, 0);
        assert.equal(f.world.events.bufferedEventCount, 0);
        f.handle.set('score', 7);
        f.world.state.dispatch();
        const events = f.read('readEvents').records;
        assert.deepEqual(
            events.map((x) => x.kind),
            ['dispatch-before', 'dispatch-completed'],
        );
        assert.deepEqual(
            f.read('readStateChanges').records.map((x) => x.kind),
            ['dispatch-before-send', 'dispatch-committed'],
        );
        const receiver = f.world.events.registerEventReceiver(f.Broken);
        assert.throws(() => f.world.sendEvent(f.Broken, 2), /clone failed/);
        receiver.dispose();
        assert.deepEqual(
            f
                .read('readEvents')
                .records.slice(-2)
                .map((x) => x.kind),
            ['dispatch-before', 'dispatch-failed'],
        );
        f.failing.set('n', 1);
        assert.throws(() => f.world.state.dispatch(), /state send failed/);
        assert.equal(f.failing.hasChanges(), true);
        assert.deepEqual(
            f
                .read('readStateChanges')
                .records.slice(-2)
                .map((x) => x.kind),
            ['dispatch-before-send', 'dispatch-rolledback'],
        );
        assert.equal(f.world.events.bufferedEventCount, 0);
        f.connection.dispose();
        f.world.sendEvent(f.Pulse, { n: 2 });
        assert.equal(f.world.events.bufferedEventCount, 0);
    } finally {
        f.dispose();
    }
});

test('instrumented systems preserve this, errors, lifecycle, rate and per-world factory contexts', () => {
    const world = createWorld();
    const connection = attachDevtools({
        enabled: true,
        worlds: [{ world, label: 'systems', systems: [{ id: 'work' }] }],
    });
    const id = connection.worldId(world);
    const calls = [];
    const req = (op, args) => connection.request({ v: 1, id: 'x', op, worldId: id, args });
    try {
        req('setCapture', { stream: 'systems', enabled: true, owner: 'qa' });
        const system = {
            count: 0,
            init() {
                calls.push('init');
            },
            update() {
                this.count++;
                if (this.count === 2) throw Error('boom');
            },
            destroy() {
                calls.push('destroy');
            },
        };
        world.systems.addRateLimitedUpdate(2, connection.instrumentSystem(id, 'work', system));
        world.systems.addCallOnce(() => calls.push('once'));
        const definition = {
            createContext: () => ({ count: 0 }),
            update(ctx) {
                ctx.count++;
                calls.push(ctx.count);
            },
        };
        world.systems.addUpdate(connection.instrumentDefinition(id, 'work', definition));
        world.initialize();
        world.update(0.25);
        assert.equal(system.count, 0);
        world.update(0.25);
        assert.equal(system.count, 1);
        world.update(0.5); // ошибка проходит через обёртку и движок
        assert.fail('Expected system error');
    } catch (error) {
        assert.match(String(error), /boom/);
        assert.equal(systemCount(calls, 'once'), 1);
    } finally {
        world.dispose();
        const info = req('inspectSystem', { systemId: 'work' });
        // После dispose мира инспекция недоступна.
        assert.equal(info.ok, false);
        connection.dispose();
        assert.equal(calls.includes('destroy'), true);
    }
});

function systemCount(calls, value) {
    return calls.filter((x) => x === value).length;
}

test('one instrumented factory creates independent contexts in different worlds', () => {
    const first = createWorld();
    const second = createWorld();
    const connection = attachDevtools({
        enabled: true,
        worlds: [first, second].map((world) => ({
            world,
            label: 'factory',
            systems: [{ id: 'work' }],
        })),
    });
    const seen = [];
    try {
        const definition = {
            createContext: () => ({ n: 0 }),
            update(ctx, _dt, world) {
                seen.push([world, ++ctx.n]);
            },
        };
        const factory = connection.instrumentDefinition(connection.worldId(first), 'work', definition);
        first.systems.addUpdate(factory);
        second.systems.addUpdate(factory);
        first.initialize();
        second.initialize();
        first.update(1);
        first.update(1);
        second.update(1);
        assert.deepEqual(seen, [
            [first, 1],
            [first, 2],
            [second, 1],
        ]);
    } finally {
        connection.dispose();
        first.dispose();
        second.dispose();
    }
});

test('capture leases expire without polling renewal and reject other owners', () => {
    const f = fixture();
    const original = Date.now;
    let now = original();
    Date.now = () => now;
    try {
        const enabled = f.read('setCapture', { stream: 'events', enabled: true, owner: 'one' });
        assert.ok(enabled.find((s) => s.stream === 'events').expiresAt > now);
        assert.equal(
            f.raw('setCapture', { stream: 'events', enabled: true, owner: 'two' }).error.code,
            'BUSY',
        );
        now += 60_000;
        assert.equal(f.read('describeCapture').find((s) => s.stream === 'events').enabled, false);
        f.world.sendEvent(f.Pulse, 1);
        assert.equal(f.read('readEvents').records.length, 0);
        f.read('setCapture', { stream: 'events', enabled: true, owner: 'two' });
        f.connection.dispose();
        assert.equal(globalThis[BRIDGE_KEY], undefined);
        assert.equal(f.world.events.receiverCount, 0);
    } finally {
        Date.now = original;
        f.dispose();
    }
});
