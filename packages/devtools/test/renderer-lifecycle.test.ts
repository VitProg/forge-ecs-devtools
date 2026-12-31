import test from 'node:test';
import assert from 'node:assert/strict';
import { RendererRegistry, rendererDto } from '../src/renderer-bridge.js';
import type { Registry } from '../src/registry.js';
import type { RendererProvider } from '../src/renderer-provider.js';
import { LIMITS } from '../src/validate.js';

test('renderer DTO rejects accessors, engine objects, cycles and oversized data', () => {
    let calls = 0;
    assert.throws(() =>
        rendererDto({
            get value() {
                calls++;
                return 1;
            },
        }),
    );
    assert.equal(calls, 0);
    assert.throws(() => rendererDto(new Date()));
    const cycle: any = {};
    cycle.self = cycle;
    assert.throws(() => rendererDto(cycle));
    assert.throws(() => rendererDto('x'.repeat(8193)));
    assert.throws(() => rendererDto(Array(1001).fill(0)));
    assert.equal(JSON.stringify(rendererDto({ a: 1, b: undefined })), '{"a":1}');
});

test('lease expires without polling and epoch changes invalidate a live lease', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let now = 0,
        closed = 0,
        serial = 0;
    const registry = new RendererRegistry(
        () => String(++serial),
        () => now,
    );
    const world = { id: 'w', epoch: 1 } as Registry;
    const provider = {
        describe: () => ({ id: 'p', kind: 'test', label: 'test', capabilities: {} }),
        beginSession: () => ({
            dispose() {
                closed++;
            },
        }),
    } as unknown as RendererProvider;
    registry.register('w', [provider]);
    const opened = registry.dispatch(
        world,
        'renderer.session.open',
        { owner: 'a', providerId: 'p' },
        10,
    ) as any;
    now = LIMITS.leaseMs;
    t.mock.timers.tick(LIMITS.leaseMs);
    assert.equal(closed, 1);
    assert.throws(() =>
        registry.dispatch(world, 'renderer.session.touch', { owner: 'a', sessionId: opened.id }, 10),
    );
    const next = registry.dispatch(
        world,
        'renderer.session.open',
        { owner: 'a', providerId: 'p' },
        10,
    ) as any;
    (world as any).epoch = 2;
    assert.throws(() =>
        registry.dispatch(world, 'renderer.session.touch', { owner: 'a', sessionId: next.id }, 10),
    );
    assert.equal(closed, 2);
    registry.remove('w');
});
