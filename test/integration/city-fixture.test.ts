import test from 'node:test';
import assert from 'node:assert/strict';
import { attachDevtools } from '@forge-ecs/devtools';
import { createSimulation } from '../../fixtures/vite-app/src/main';

test('City walkthrough boards a passenger, reuses its slot and restores the checkpoint', () => {
    const city = createSimulation('City', 0, true);
    const bridge = attachDevtools({ enabled: true, worlds: [city.definition()] });
    const worldId = bridge.worldId(city.world)!;
    const read = (op: string, args = {}) => {
        const response = bridge.request({ v: 1, id: 'city', op, worldId, args });
        assert.equal(response.ok, true, JSON.stringify(response.error));
        return response.data as any;
    };
    const find = (id: string) => read('query', { filter: { op: 'all', ids: [id] } }).items[0].handle;
    try {
        const passenger = find('pedestrian');
        const bus = find('bus');
        const relation = read('inspectEntity', { handle: passenger, descriptorId: 'connected' });
        assert.equal(relation.components[0].relations.items[0].id, bus.id);
        read('setCapture', { stream: 'events', enabled: true, owner: 'qa' });
        city.cityStep();
        city.cityStep();
        assert.equal(read('inspectEntity', { handle: passenger, descriptorId: 'wait' }).alive, true);
        city.cityStep();
        assert.equal(read('inspectEntity', { handle: bus, descriptorId: 'queue' }).components[0].total, 1);
        const score = read('inspectState', { stateId: 'simulation' }).value;
        assert.equal(score.entries.find((x: { key: string }) => x.key === 'boarded').value.value, 1);
        assert.ok(
            read('readEvents').records.some(
                (r: { id: string; kind: string }) => r.id === 'boarded' && r.kind === 'dispatch-completed',
            ),
        );
        city.deleteReuse();
        const replacement = find('pedestrian');
        assert.equal(replacement.id, passenger.id);
        assert.notEqual(replacement.generation, passenger.generation);
        assert.equal(read('inspectEntity', { handle: passenger }).alive, false);
        city.loadCheckpoint();
        assert.equal(read('inspectEntity', { handle: replacement }).alive, false);
        const restored = find('pedestrian');
        assert.notEqual(restored.epoch, replacement.epoch);
        assert.equal(
            read('inspectEntity', { handle: find('bus'), descriptorId: 'queue' }).components.length,
            0,
        );
    } finally {
        bridge.dispose();
        city.world.dispose();
    }
});

test('Beta exposes a paged public source with explicit cost provenance', () => {
    const beta = createSimulation('Beta', 7);
    const bridge = attachDevtools({ enabled: true, worlds: [beta.definition()] });
    const worldId = bridge.worldId(beta.world)!;
    const read = (args = {}) => {
        const response = bridge.request({ v: 1, id: 'beta', op: 'listEntities', worldId, args });
        assert.equal(response.ok, true, JSON.stringify(response.error));
        return response.data as any;
    };
    try {
        beta.setSlow(true);
        const first = read({ limit: 3 });
        assert.equal(first.source, 'Public query fixture');
        assert.match(first.costWarning, /materializes/);
        beta.setSlow(false);
        const second = read({ limit: 3, cursor: first.nextCursor });
        assert.equal(second.items.length, 3);
        assert.equal(new Set([...first.items, ...second.items].map((x) => x.handle.id)).size, 6);
    } finally {
        bridge.dispose();
        beta.world.dispose();
    }
});
