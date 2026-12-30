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
} from '@forge-ecs/core';
import { attachDevtools, BRIDGE_KEY } from '@forge-ecs/devtools';

function setup() {
    const Position = numericComponent({ x: F32 }, { name: 'Position' });
    const Name = component(() => ({ value: '' }));
    const Active = tag();
    const Items = multiComponent(() => ({ amount: 0 }));
    const Link = relation({ many: true });
    const Pulse = event();
    const Game = state({ stableId: 'game', createData: () => ({ score: 0 }) });
    const Settings = resource();
    const first = createWorld();
    const second = createWorld();
    for (const world of [first, second]) {
        world.types.component(Position).component(Name).tag(Active).multi(Items).relation(Link);
        world.state.register(Game);
        world.setResource(Settings, { speed: 2 });
        const a = world.newEntity().set(Position, { x: 1 }).set(Name, { value: 'A' }).setTag(Active);
        const b = world.newEntity().set(Position, { x: 2 }).set(Name, { value: 'B' });
        a.multi(Items).add({ amount: 4 });
        a.link(Link, b);
        b.link(Link, a);
        world.initialize();
    }
    const config = (world, label) => ({
        world,
        label,
        observeCore: true,
        descriptors: [
            { id: 'position', definition: Position },
            { id: 'name', definition: Name },
            { id: 'active', definition: Active },
            { id: 'items', definition: Items },
            { id: 'link', definition: Link },
        ],
        states: [{ id: 'game', definition: Game }],
        resources: [{ id: 'settings', definition: Settings }],
        events: [{ id: 'pulse', definition: Pulse }],
        systems: [{ id: 'work' }],
    });
    const connection = attachDevtools({
        enabled: true,
        worlds: [config(first, 'First'), config(second, 'Second')],
    });
    const worldId = connection.worldId(first);
    const otherId = connection.worldId(second);
    let serial = 0;
    function request(op, args = {}, id = worldId) {
        return connection.request({ v: 1, id: String(++serial), op, worldId: id, args });
    }
    function read(op, args = {}, id = worldId) {
        const response = request(op, args, id);
        assert.equal(response.ok, true, JSON.stringify(response.error));
        return response.data;
    }
    function dispose() {
        connection.dispose();
        first.dispose();
        second.dispose();
    }
    return { first, second, connection, worldId, otherId, request, read, dispose, Game, Pulse, Link };
}

test('real core inspection, bounded pagination, graphs and stale handles across reset', () => {
    const f = setup();
    try {
        assert.equal(f.read('listWorlds').items.length, 2);
        const version = f.first.structuralVersion;
        const page = f.read('listEntities', { limit: 1, workBudget: 1 });
        assert.equal(page.items.length, 1);
        assert.equal(page.hasMore, true);
        const handle = page.items[0].handle;
        const detail = f.read('inspectEntity', { handle });
        assert.equal(detail.alive, true);
        assert.equal(detail.components.find((c) => c.descriptorId === 'position').numeric[0].value, 1);
        assert.equal(detail.components.find((c) => c.descriptorId === 'items').total, 1);
        const graph = f.read('inspectGraph', { handle, relationId: 'link', maxDepth: 4 });
        assert.equal(graph.nodes.length, 2);
        assert.equal(graph.edges.length, 2);
        const filtered = f.read('query', {
            filter: {
                op: 'and',
                nodes: [
                    { op: 'all', ids: ['position'] },
                    { op: 'not', node: { op: 'all', ids: ['active'] } },
                ],
            },
        });
        assert.equal(filtered.items.length, 1);
        assert.equal(f.read('inspectResource', { resourceId: 'settings' }).info.present, true);
        assert.equal(f.read('inspectState', { stateId: 'game' }).info.version, 0);
        assert.equal(f.first.structuralVersion, version);
        assert.equal(f.first.events.receiverCount, 0);
        assert.equal(f.read('inspectEntity', { handle }, f.otherId).alive, false);
        f.first.reset();
        f.first.newEntity();
        assert.equal(f.read('inspectEntity', { handle }).alive, false);
        assert.equal(f.request('listEntities', { cursor: page.nextCursor }).ok, false);
    } finally {
        f.dispose();
    }
    assert.equal(globalThis[BRIDGE_KEY], undefined);
});

test('native observations capture only while enabled and do not alter gameplay', () => {
    const f = setup();
    try {
        f.first.sendEvent(f.Pulse, { n: 0 });
        assert.equal(f.read('readEvents').records.length, 0);
        f.read('setCapture', { stream: 'events', enabled: true, owner: 'test' });
        f.read('setCapture', { stream: 'state', enabled: true, owner: 'test' });
        f.first.sendEvent(f.Pulse, { n: 1 });
        f.first.state.get(f.Game).set('score', 5);
        f.first.state.dispatch();
        const events = f.read('readEvents').records;
        assert.deepEqual(
            events.map((x) => x.kind),
            ['dispatch-before', 'dispatch-completed'],
        );
        const changes = f.read('readStateChanges').records;
        assert.deepEqual(
            changes.map((x) => x.kind),
            ['dispatch-before-send', 'dispatch-committed'],
        );
        assert.equal(f.first.events.receiverCount, 0);
        f.read('setCapture', { stream: 'systems', enabled: true, owner: 'test' });
        const fail = f.connection.instrumentSystem(f.worldId, 'work', () => {
            throw new Error('system failed');
        });
        assert.throws(fail, /system failed/);
        assert.equal(f.read('inspectSystem', { systemId: 'work' }).calls, 1);
        f.read('setCapture', { stream: 'events', enabled: false, owner: 'test' });
        f.first.sendEvent(f.Pulse, { n: 2 });
        assert.equal(f.read('readEvents').records.length, 2);
    } finally {
        f.dispose();
    }
});

test('invalid requests, competing owners and detached worlds fail explicitly', () => {
    const f = setup();
    try {
        assert.equal(f.request('query', { filter: { op: 'all', ids: ['missing'] } }).ok, false);
        assert.equal(f.connection.request({ v: 2, id: 'bad', op: 'handshake' }).ok, false);
        f.read('setCapture', { stream: 'events', enabled: true, owner: 'one' });
        assert.equal(
            f.request('setCapture', { stream: 'events', enabled: true, owner: 'two' }).error.code,
            'BUSY',
        );
        f.second.dispose();
        assert.equal(f.request('describeWorld', {}, f.otherId).error.code, 'WORLD_GONE');
    } finally {
        f.connection.dispose();
        f.first.dispose();
        if (!f.second.isDisposed) f.second.dispose();
    }
});
