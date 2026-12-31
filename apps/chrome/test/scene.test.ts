import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { SceneView } from '../src/views/scene';
import type { Context } from '../src/types';

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
test('scene retains tree interaction after selection and closes its lease on disposal', async () => {
    const win = new Window();
    for (const [key, value] of Object.entries({ window: win, document: win.document }))
        Object.defineProperty(globalThis, key, { value, configurable: true });
    const calls: string[] = [];
    const target = { providerId: 'p', nodeId: 'root', generation: 1 };
    const node = { target, label: 'Root', kind: 'container', hasChildren: true, owned: false };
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
                    return { id: 'lease', providerId: 'p', expiresAt: Date.now() + 30000 };
                case 'renderer.children':
                    return { items: [node], nextCursor: null, hasMore: false };
                case 'renderer.resolve':
                    return { ...node, visible: true, details: {} };
                default:
                    return null;
            }
        },
        selectEntity() {},
    } as unknown as Context;
    const scene = new SceneView(ctx);
    win.document.body.append(scene.element as never);
    try {
        await scene.refresh();
        const root = [...scene.element.querySelectorAll('button')].find((x) =>
            x.textContent?.startsWith('Root'),
        )!;
        root.click();
        await flush();
        const expand = [...scene.element.querySelectorAll('button')].find((x) => x.textContent === '+')!;
        expand.click();
        await flush();
        assert.equal(calls.filter((x) => x === 'renderer.children').length, 2);
        assert.ok(calls.includes('renderer.highlight'));
    } finally {
        scene.dispose();
        await flush();
        assert.ok(calls.includes('renderer.session.close'));
        await win.happyDOM.close();
    }
});
