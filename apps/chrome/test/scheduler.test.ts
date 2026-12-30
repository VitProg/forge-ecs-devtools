import test from 'node:test';
import assert from 'node:assert/strict';
import { Scheduler } from '../src/scheduler';
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
test('single flight coalesces refresh and discards scope after invalidation', async () => {
    let release: () => void = () => {};
    let calls = 0;
    let valid: () => boolean = () => false;
    const s = new Scheduler(async (current) => {
        calls++;
        valid = current;
        await new Promise<void>((r) => {
            release = r;
        });
    });
    s.setInterval(0);
    s.refresh();
    s.refresh();
    s.refresh();
    assert.equal(calls, 1);
    s.invalidate();
    assert.equal(valid(), false);
    s.refresh();
    release();
    await tick();
    assert.equal(calls, 2);
    release();
    await tick();
    s.dispose();
});
test('hidden panels do not poll and resume only once', async () => {
    let calls = 0;
    const s = new Scheduler(async () => {
        calls++;
    });
    s.setInterval(0);
    s.setVisible(false);
    s.refresh();
    assert.equal(calls, 0);
    s.setVisible(true);
    await tick();
    assert.equal(calls, 1);
    s.dispose();
});
