import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { mountPanel } from '../../apps/chrome/src/app';
import { defaults } from '../../apps/chrome/src/settings';
import { previewRequest } from '../../apps/chrome/src/preview';
const tick = () => new Promise<void>((r) => setTimeout(r, 10));
async function until(test: () => boolean) {
    for (let i = 0; i < 200; i++) {
        if (test()) return;
        await tick();
    }
    throw Error('Timed out');
}
test('polling preserves native select and option nodes and focus while changes still work', async () => {
    const win = new Window({ url: 'http://localhost/' });
    const keys = ['window', 'document', 'HTMLElement', 'Event'] as const;
    const previous = new Map(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
    for (const k of keys)
        Object.defineProperty(globalThis, k, {
            configurable: true,
            writable: true,
            value: k === 'window' ? win : win[k],
        });
    const host = win.document.createElement('div') as unknown as HTMLElement;
    win.document.body.append(host as never);
    let polls = 0;
    const targets: string[] = [];
    const panel = await mountPanel({
        host,
        preview: true,
        settings: { ...defaults, interval: 0, frames: ['https://example.test/frame'] },
        request: async (op, w, args, target) => {
            if (op === 'handshake') {
                polls++;
                targets.push(target?.frameURL ?? 'main');
            }
            return previewRequest(op, w, args);
        },
    });
    try {
        await until(
            () => host.querySelector<HTMLSelectElement>('[data-control=world]')?.options.length === 3,
        );
        const controls = ['frame', 'world', 'auto'].map((k) =>
            host.querySelector<HTMLSelectElement>('[data-control=' + k + ']')!,
        );
        const options = controls.map((c) => Array.from(c.options));
        controls[1]!.focus();
        for (let i = 0; i < 3; i++) {
            const before = polls;
            host.querySelector<HTMLButtonElement>('[data-control=refresh]')!.click();
            await until(() => polls > before);
            await tick();
            for (let j = 0; j < controls.length; j++) {
                assert.equal(
                    host.querySelector('[data-control=' + ['frame', 'world', 'auto'][j] + ']'),
                    controls[j],
                );
                assert.deepEqual(Array.from(controls[j]!.options), options[j]);
            }
            assert.equal(win.document.activeElement, controls[1]);
        }
        const change = (c: HTMLSelectElement, value: string) => {
            c.value = value;
            c.dispatchEvent(new win.Event('change') as unknown as Event);
        };
        change(controls[1]!, 'city');
        await until(() => host.textContent?.includes('Registered descriptors') === true);
        change(controls[1]!, 'sim');
        await until(() => host.textContent?.includes('Simulation') === true);
        assert.equal(controls[1]!.value, 'sim');
        change(controls[0]!, 'https://example.test/frame');
        await until(() => targets.includes('https://example.test/frame'));
        change(controls[0]!, '');
        await until(() => targets.at(-1) === 'main');
        change(controls[2]!, '500');
        assert.equal(controls[2]!.value, '500');
        change(controls[2]!, '0');
        assert.equal(controls[2]!.value, '0');
    } finally {
        panel.dispose();
        await win.happyDOM.abort();
        for (const k of keys) {
            const d = previous.get(k);
            if (d) Object.defineProperty(globalThis, k, d);
            else Reflect.deleteProperty(globalThis, k);
        }
    }
});
