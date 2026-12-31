import test from 'node:test';
import assert from 'node:assert/strict';
import { RendererRegistry } from '../src/renderer-bridge.js';
import type { Registry } from '../src/registry.js';
import type { RendererProvider } from '../src/renderer-provider.js';

test('discovery refresh preserves unchanged providers and closes removed leases', () => {
    let closed = 0,
        reads = 0,
        serial = 0;
    const registry = new RendererRegistry(() => String(++serial), Date.now);
    const world = { id: 'w', epoch: 0 } as Registry;
    const provider = {
        describe: () => ({ id: 'p', kind: 'test', label: 'test', capabilities: {} }),
        beginSession: () => ({
            dispose() {
                closed++;
            },
        }),
    } as unknown as RendererProvider;
    let providers = [provider];
    const registration = registry.registerDiscovery('w', () => {
        reads++;
        return providers;
    });
    assert.equal(reads, 0);
    const call = (op: string, args: any) => registry.dispatch(world, op as any, args, 10);
    const lease = call('renderer.session.open', { owner: 'a', providerId: 'p' }) as any;
    call('renderer.discover', {});
    assert.equal(closed, 0);
    assert.equal(call('renderer.session.touch', { owner: 'a', sessionId: lease.id }) !== null, true);
    assert.equal(reads, 2);
    providers = [];
    assert.deepEqual(call('renderer.discover', {}), []);
    assert.equal(closed, 1);
    assert.throws(() => call('renderer.session.touch', { owner: 'a', sessionId: lease.id }));
    registration.dispose();
    registry.remove('w');
});
