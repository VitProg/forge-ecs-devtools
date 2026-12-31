import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { SceneView } from '../src/views/scene';
import type { Context } from '../src/types';
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

test('hidden scene releases and resumes; failed picking stops input capture', async () => {
    const win = new Window();
    let hidden = false,
        opens = 0;
    Object.defineProperty(win.document, 'hidden', { get: () => hidden, configurable: true });
    for (const [key, value] of Object.entries({ window: win, document: win.document }))
        Object.defineProperty(globalThis, key, { value, configurable: true });
    const calls: string[] = [];
    const ctx = {
        clientId: 'panel',
        settings: { limit: 20 },
        async call(op: string) {
            calls.push(op);
            switch (op) {
                case 'renderer.discover':
                    return [
                        {
                            id: 'p',
                            label: 'Canvas',
                            kind: 'pixi-2d',
                            capabilities: { pick: true, highlight: true, focus: false, batch: false },
                        },
                    ];
                case 'renderer.session.open':
                    return { id: String(++opens), providerId: 'p', expiresAt: Date.now() + 30000 };
                case 'renderer.children':
                    return { items: [], nextCursor: null, hasMore: false };
                case 'renderer.pick.poll':
                    throw Error('Transport failed');
                default:
                    return null;
            }
        },
    } as unknown as Context;
    const scene = new SceneView(ctx);
    win.document.body.append(scene.element as never);
    try {
        await scene.refresh();
        hidden = true;
        win.document.dispatchEvent(new win.Event('visibilitychange') as never);
        await flush();
        assert.equal(calls.filter((x) => x === 'renderer.session.close').length, 1);
        await scene.refresh();
        assert.equal(opens, 1);
        hidden = false;
        win.document.dispatchEvent(new win.Event('visibilitychange') as never);
        await flush();
        assert.equal(opens, 2);
        const pick = [...scene.element.querySelectorAll('button')].find(
            (x) => x.getAttribute('aria-label') === 'Pick object on canvas',
        )!;
        pick.click();
        await flush();
        assert.ok(calls.includes('renderer.pick.stop'));
    } finally {
        scene.dispose();
        await flush();
        await win.happyDOM.close();
    }
});
