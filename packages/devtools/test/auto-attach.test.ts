import test from 'node:test';
import assert from 'node:assert/strict';
import { component, createWorld, event, resource, state, tag } from '@forge-ecs/core';
import { attachDevtools, BRIDGE_KEY } from '../src/index.js';

test('world-only attachment discovers public definitions, values and late registrations', () => {
    const Position = component(() => ({ x: 0 }), { name: 'Position', description: 'Coordinates' });
    const A = tag({ name: 'Same' }), B = tag({ name: 'Same' });
    const Settings = resource<{ speed: number }>({ name: 'Settings' });
    const Pulse = event<number>({ name: 'Pulse' });
    const Simulation = state({ stableId: 'auto.simulation', name: 'Simulation', createData: () => ({ ticks: 0 }) });
    const world = createWorld();
    world.types.component(Position).tag(A).tag(B).event(Pulse);
    world.setResource(Settings, { speed: 2 });
    const simulation = world.state.register(Simulation);
    let updates = 0;
    world.systems.addUpdate(() => { updates++; }, 0, { name: 'Tick', description: 'Updates' });
    world.initialize();
    const entity = world.newEntity().set(Position, { x: 4 }).setTag(A);
    const connection = attachDevtools(world);
    const worldId = connection.worldId(world)!;
    const call = (op: string, args: unknown = {}) => {
        const response = connection.request({ v: 1, id: 'test', op, worldId, args });
        assert.equal(response.ok, true, JSON.stringify(response.error));
        return response.data as any;
    };
    try {
        const descriptors = call('listDescriptors').items;
        const pos = descriptors.find((d: any) => d.label === 'Position');
        const same = descriptors.filter((d: any) => d.label === 'Same');
        assert.equal(pos.description, 'Coordinates');
        assert.equal(same.length, 2);
        assert.notEqual(same[0].id, same[1].id);
        const q = call('query', { filter: { op: 'all', ids: [pos.id] } });
        assert.equal(q.items[0].handle.id, entity.id);
        const detail = call('inspectEntity', { handle: q.items[0].handle });
        assert.equal(detail.components.find((c: any) => c.descriptorId === pos.id).value.entries[0].value.value, 4);
        const resources = call('listResources').items;
        const settings = resources.find((r: any) => r.label === 'Settings');
        assert.equal(call('inspectResource', { resourceId: settings.id }).value.entries[0].value.value, 2);
        const states = call('listState').items;
        const sim = states.find((s: any) => s.label === 'Simulation');
        const alias = resources.find((r: any) => r.stateId === sim.id);
        assert.ok(alias);
        assert.equal(call('inspectState', { stateId: sim.id }).value.entries[0].value.value, 0);
        assert.equal(call('inspectResource', { resourceId: alias.id }).value.entries[0].value.value, 0);
        const channel = call('listEvents').items.find((e: any) => e.label === 'Pulse');
        call('setCapture', { stream: 'events', enabled: true, owner: 'test' });
        world.sendEvent(Pulse, 7);
        assert.deepEqual(call('readEvents').records.map((r: any) => r.id), [channel.id, channel.id]);
        call('setCapture', { stream: 'state', enabled: true, owner: 'test' });
        simulation.set('ticks', 1);
        world.state.dispatch();
        assert.ok(call('readStateChanges').records.length > 0);
        const system = call('listSystems').items.find((s: any) => s.label === 'Tick');
        assert.equal(system.description, 'Updates');
        world.update(0);
        assert.equal(call('inspectSystem', { systemId: system.id }).calls, 0);
        call('setCapture', { stream: 'systems', enabled: true, owner: 'test' });
        world.update(0);
        assert.equal(call('inspectSystem', { systemId: system.id }).calls, 1);
        call('setCapture', { stream: 'systems', enabled: false, owner: 'test' });
        world.update(0);
        assert.equal(call('inspectSystem', { systemId: system.id }).calls, 1);
        const Late = tag({ name: 'Late' });
        world.types.tag(Late);
        const late = call('listDescriptors').items.find((d: any) => d.label === 'Late');
        assert.ok(late);
        assert.equal(call('listDescriptors').items.find((d: any) => d.label === 'Position').id, pos.id);
        assert.equal(call('query', { filter: { op: 'all', ids: [late.id] } }).items.length, 0);
        assert.ok(updates >= 3);
    } finally {
        connection.dispose();
        world.dispose();
    }
    assert.equal((globalThis as any)[BRIDGE_KEY], undefined);
});

test('overrides retain IDs, projectors and labels while discovering remaining definitions', () => {
    const A = component(() => ({ x: 1 }), { name: 'A' });
    const B = tag({ name: 'B' });
    const world = createWorld();
    world.types.component(A).tag(B);
    world.initialize();
    world.newEntity().set(A, { x: 3 });
    const c = attachDevtools(world, {
        label: 'Custom world',
        descriptors: [{ id: 'custom', definition: A, label: 'Custom A', project: (v: any) => v.x * 2 }],
    });
    try {
        const call = (op: string, args: unknown = {}) =>
            c.request({ v: 1, id: 'x', op, worldId: c.worldId(world), args }).data as any;
        const ds = call('listDescriptors').items;
        assert.equal(ds.length, 2);
        assert.equal(ds.find((d: any) => d.id === 'custom').label, 'Custom A');
        const h = call('query', { filter: { op: 'all', ids: ['custom'] } }).items[0].handle;
        assert.equal(call('inspectEntity', { handle: h }).components[0].value.value, 6);
    } finally { c.dispose(); world.dispose(); }
});

test('disabled world attachment installs no bridge or observers', () => {
    const w = createWorld();
    const c = attachDevtools(w, { enabled: false });
    assert.equal(c.worldId(w), undefined);
    assert.equal((globalThis as any)[BRIDGE_KEY], undefined);
    c.dispose();
    w.dispose();
});

test('system subscription is removed on stop, expiration and disposal', () => {
    const w = createWorld();
    w.systems.addUpdate(() => {});
    w.initialize();
    let subscriptions = 0;
    const observe = w.systems.observeExecutions.bind(w.systems);
    w.systems.observeExecutions = (fn) => {
        subscriptions++;
        const off = observe(fn);
        return () => { subscriptions--; off(); };
    };
    const c = attachDevtools(w);
    const worldId = c.worldId(w)!;
    const set = (enabled: boolean) => c.request({
        v: 1, id: 'x', op: 'setCapture', worldId, args: { stream: 'systems', enabled, owner: 'test' },
    });
    const original = Date.now;
    let now = original();
    Date.now = () => now;
    try {
        assert.equal(subscriptions, 0);
        assert.equal(set(true).ok, true);
        assert.equal(subscriptions, 1);
        assert.equal(set(false).ok, true);
        assert.equal(subscriptions, 0);
        set(true);
        now += 31000;
        w.update(0);
        assert.equal(subscriptions, 0);
        set(true);
        assert.equal(subscriptions, 1);
        c.dispose();
        assert.equal(subscriptions, 0);
    } finally { Date.now = original; c.dispose(); w.dispose(); }
});

test('profiling expires without requests or system updates', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
    const world = createWorld();
    world.systems.addUpdate(() => {});
    world.initialize();
    let subscriptions = 0;
    const observe = world.systems.observeExecutions.bind(world.systems);
    world.systems.observeExecutions = (fn) => {
        subscriptions++;
        const off = observe(fn);
        return () => { subscriptions--; off(); };
    };
    const connection = attachDevtools(world);
    try {
        const response = connection.request({
            v: 1, id: 'x', op: 'setCapture', worldId: connection.worldId(world),
            args: { stream: 'systems', enabled: true, owner: 'test' },
        });
        assert.equal(response.ok, true);
        assert.equal(subscriptions, 1);
        t.mock.timers.tick(30001);
        assert.equal(subscriptions, 0);
    } finally { connection.dispose(); world.dispose(); }
});

test('old cores require explicit definitions for world-only attachment', () => {
    const world = createWorld();
    const A = tag({ name: 'A' });
    world.types.tag(A);
    world.initialize();
    world.newEntity().setTag(A);
    Object.defineProperty(world, 'getCatalog', {
        configurable: true,
        get() { throw new Error('catalog must not be accessed while disabled'); },
    });
    try {
        const disabled = attachDevtools(world, { enabled: false });
        disabled.dispose();
        Object.defineProperty(world, 'getCatalog', { configurable: true, value: undefined });
        assert.throws(() => attachDevtools(world), (error: any) =>
            error.code === 'UNSUPPORTED_CAPABILITY' && /Upgrade.*AttachOptions/.test(error.message));
        assert.equal((globalThis as any)[BRIDGE_KEY], undefined);
        const explicit = attachDevtools({
            enabled: true,
            worlds: [{ world, label: 'Legacy', descriptors: [{ id: 'a', definition: A }] }],
        });
        try {
            const response = explicit.request({
                v: 1, id: 'x', op: 'query', worldId: explicit.worldId(world),
                args: { filter: { op: 'all', ids: ['a'] } },
            });
            assert.equal(response.ok, true);
            assert.equal((response.data as any).items.length, 1);
        } finally { explicit.dispose(); }
    } finally { world.dispose(); }
});

test('manual system instrumentation and native observation do not double count', () => {
    const world = createWorld();
    let update = () => {};
    world.systems.addUpdate(() => update());
    world.initialize();
    const connection = attachDevtools(world, { systems: [{ id: 'manual', sequence: 0 }] });
    const worldId = connection.worldId(world);
    try {
        update = connection.instrumentSystem(worldId!, 'manual', () => {});
        const capture = connection.request({
            v: 1, id: 'x', op: 'setCapture', worldId,
            args: { stream: 'systems', enabled: true, owner: 'test' },
        });
        assert.equal(capture.ok, true);
        world.update(0);
        const info = connection.request({ v: 1, id: 'x', op: 'inspectSystem', worldId, args: { systemId: 'manual' } });
        assert.equal(info.ok, true);
        assert.equal((info.data as any).calls, 1);
    } finally { connection.dispose(); world.dispose(); }
});

test('native observations exist only for their own active capture leases', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
    const world = createWorld();
    const E = event<number>({ name: 'E' });
    const S = state({ stableId: 'lease.state', createData: () => ({ n: 0 }) });
    world.types.event(E);
    const handle = world.state.register(S);
    world.initialize();
    let events = 0, states = 0, eventCalls = 0, stateCalls = 0;
    const observe = world.events.observe.bind(world.events);
    const dispatch = world.state.observeDispatch.bind(world.state);
    world.events.observe = (fn) => {
        events++;
        const off = observe((o) => { eventCalls++; fn(o); });
        return () => { events--; off(); };
    };
    world.state.observeDispatch = (fn) => {
        states++;
        const off = dispatch((o) => { stateCalls++; fn(o); });
        return () => { states--; off(); };
    };
    const c = attachDevtools(world);
    const worldId = c.worldId(world);
    const capture = (stream: 'events' | 'state', enabled: boolean) => {
        const response = c.request({ v: 1, id: 'x', op: 'setCapture', worldId,
            args: { stream, enabled, owner: 'test' } });
        assert.equal(response.ok, true);
    };
    const dispatchGame = () => {
        world.sendEvent(E, 1);
        handle.set('n', handle.read().n + 1);
        world.state.dispatch();
    };
    const now = Date.now;
    let clockReads = 0;
    Date.now = () => { clockReads++; return now(); };
    try {
        assert.deepEqual([events, states], [0, 0]);
        clockReads = 0;
        dispatchGame();
        assert.equal(clockReads, 0);
        assert.deepEqual([eventCalls, stateCalls], [0, 0]);
        capture('events', true);
        assert.deepEqual([events, states], [1, 0]);
        dispatchGame();
        assert.ok(eventCalls > 0);
        assert.equal(stateCalls, 0);
        capture('state', true);
        assert.deepEqual([events, states], [1, 1]);
        dispatchGame();
        assert.ok(stateCalls > 0);
        capture('events', false);
        assert.deepEqual([events, states], [0, 1]);
        t.mock.timers.tick(30001);
        assert.deepEqual([events, states], [0, 0]);
        const before = [eventCalls, stateCalls];
        clockReads = 0;
        dispatchGame();
        assert.equal(clockReads, 0);
        assert.deepEqual([eventCalls, stateCalls], before);
        capture('events', true);
        capture('state', true);
        c.dispose();
        assert.deepEqual([events, states], [0, 0]);
    } finally { Date.now = now; c.dispose(); world.dispose(); }
});

test('component formatters label entities without an entity-level callback', () => {
    const world = createWorld();
    const Broken = component(() => ({ value: 0 }), { name: 'Broken', toString: () => { throw Error('bad formatter'); } });
    const Name = component(() => ({ value: '' }), { name: 'Name', toString: (value) => value.value });
    const Plain = component(() => ({ value: 0 }), { name: 'Plain' });
    world.types.component(Broken).component(Name).component(Plain);
    world.initialize();
    const named = world.newEntity().set(Broken, { value: 1 }).set(Name, { value: 'Resident' });
    const plain = world.newEntity().set(Plain, { value: 1 });
    const connection = attachDevtools(world);
    const worldId = connection.worldId(world)!;
    try {
        const response = connection.request({ v: 1, id: 'list', op: 'listEntities', worldId });
        assert.equal(response.ok, true, JSON.stringify(response.error));
        const rows = (response.data as any).items;
        assert.equal(rows.find((row: any) => row.handle.id === named.id).label, 'Resident');
        assert.equal(rows.find((row: any) => row.handle.id === plain.id).label, undefined);
        const detail = connection.request({ v: 1, id: 'detail', op: 'inspectEntity', worldId, args: { handle: rows.find((row: any) => row.handle.id === named.id).handle } });
        assert.equal(detail.ok, true, JSON.stringify(detail.error));
        assert.equal((detail.data as any).label, 'Resident');
    } finally { connection.dispose(); world.dispose(); }
});
