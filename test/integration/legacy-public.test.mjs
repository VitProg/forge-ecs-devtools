import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, component, event, state } from '@forge-ecs/core';
import { attachDevtools } from '@forge-ecs/devtools';

test('public 0.5-style API falls back to queries and explicit marks without native seams', () => {
    const world = createWorld();
    const Name = component(() => ({ value: '' }));
    const Pulse = event();
    const Game = state({ stableId: 'legacy', createData: () => ({ score: 0 }) });
    world.types.component(Name);
    world.state.register(Game);
    world.newEntity().set(Name, { value: 'A' });
    world.newEntity().set(Name, { value: 'B' });
    world.initialize();
    // Hide only the newer public capabilities on this isolated test instance.
    // The remaining calls still execute against the real core world.
    Object.defineProperties(world, {
        scanEntities: { value: undefined },
        entityEpoch: { value: undefined },
        isDisposed: { value: undefined },
    });
    Object.defineProperty(world.events, 'observe', { value: undefined });
    Object.defineProperty(world.state, 'observeDispatch', { value: undefined });
    const connection = attachDevtools({
        enabled: true,
        worlds: [
            {
                world,
                label: 'legacy',
                observeCore: true,
                descriptors: [{ id: 'name', definition: Name }],
                states: [{ id: 'game', definition: Game }],
                events: [{ id: 'pulse', definition: Pulse }],
            },
        ],
    });
    const id = connection.worldId(world);
    const read = (op, args = {}) => {
        const r = connection.request({ v: 1, id: 'test', op, worldId: id, args });
        assert.equal(r.ok, true, JSON.stringify(r.error));
        return r.data;
    };
    try {
        const page = read('listEntities', { limit: 1 });
        assert.equal(page.source, 'public-query');
        assert.match(page.costWarning, /materialize/i);
        assert.equal(page.items.length, 1);
        assert.equal(read('listEntities', { limit: 1, cursor: page.nextCursor }).items.length, 1);
        read('setCapture', { stream: 'events', enabled: true, owner: 'qa' });
        read('setCapture', { stream: 'state', enabled: true, owner: 'qa' });
        world.sendEvent(Pulse, 1);
        world.state.get(Game).set('score', 2);
        world.state.dispatch();
        assert.equal(read('readEvents').records.length, 0);
        assert.equal(read('readStateChanges').records.length, 0);
        connection.recordEvent(id, 'pulse', 1);
        connection.captureState(id, 'game', world.state.get(Game).read());
        assert.equal(read('readEvents').records[0].kind, 'mark');
        assert.equal(read('readStateChanges').records[0].kind, 'observed');
    } finally {
        connection.dispose();
        world.dispose();
    }
});
