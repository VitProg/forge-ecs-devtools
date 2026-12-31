import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '@forge-ecs/core';
import { attachDevtools, type RendererProvider, type RendererProviderSession } from '../src/index.js';
import type { RendererTarget, EntityHandle } from '../src/protocol.js';

test('renderer leases enforce ownership, current targets and cleanup', () => {
    const world = createWorld();
    world.initialize();
    const e = world.newEntity();
    const connection = attachDevtools(world);
    const worldId = connection.worldId(world)!;
    const entity: EntityHandle = { worldId, epoch: e.epoch, id: e.id, generation: e.generation };
    let generation = 1,
        disposed = 0,
        highlights = 0,
        scans = 0;
    const target = (): RendererTarget => ({ providerId: 'canvas', nodeId: 'node', generation, entity });
    const session: RendererProviderSession = {
        inspectViews: () => [{ target: target(), label: 'node', kind: 'sprite', visible: true, details: {} }],
        children: () => {
            scans++;
            return { items: [], nextCursor: null, hasMore: false };
        },
        search: () => ({ items: [], nextCursor: null, hasMore: false }),
        resolve: (id) =>
            id === 'node'
                ? { target: target(), label: 'node', kind: 'sprite', visible: true, details: {} }
                : null,
        startPick() {},
        pollPick: () => ({ revision: 0, state: 'waiting' }),
        stopPick() {},
        highlight() {
            highlights++;
        },
        clearHighlight() {},
        focus() {},
        dispose() {
            disposed++;
        },
    };
    const provider: RendererProvider = {
        describe: () => ({
            id: 'canvas',
            kind: 'pixi-2d',
            label: 'Canvas',
            capabilities: { pick: true, highlight: true, focus: true, batch: false },
        }),
        beginSession: () => session,
    };
    const registration = connection.registerRendererProviders(worldId, [provider]);
    const call = (op: string, args: object = {}) =>
        connection.request({ v: 1, id: 'test', op, worldId, args });
    try {
        assert.equal(scans, 0);
        assert.equal(call('renderer.discover').ok, true);
        assert.equal(scans, 0);
        const opened = call('renderer.session.open', { owner: 'a', providerId: 'canvas' });
        assert.equal(opened.ok, true);
        const sessionId = (opened.data as any).id;
        assert.equal(call('renderer.session.open', { owner: 'b', providerId: 'canvas' }).error?.code, 'BUSY');
        assert.equal(call('renderer.highlight', { owner: 'b', sessionId, target: target() }).ok, false);
        assert.equal(call('renderer.highlight', { owner: 'a', sessionId, target: target() }).ok, true);
        const stale = target();
        generation++;
        assert.equal(
            call('renderer.highlight', { owner: 'a', sessionId, target: stale }).error?.code,
            'STALE_TARGET',
        );
        assert.equal(highlights, 1);
        assert.equal(call('renderer.session.touch', { owner: 'a', sessionId }).ok, true);
        assert.equal(scans, 0);
        registration.dispose();
        assert.equal(disposed, 1);
        assert.equal(call('renderer.session.touch', { owner: 'a', sessionId }).ok, false);
    } finally {
        registration.dispose();
        connection.dispose();
        world.dispose();
    }
});
