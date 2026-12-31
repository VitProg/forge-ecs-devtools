import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { SceneView } from '../src/views/scene';
import type { Context } from '../src/types';

test('partial scene search reports its limit', async () => {
    const win = new Window();
    for (const [key, value] of Object.entries({ window: win, document: win.document }))
        Object.defineProperty(globalThis, key, { value, configurable: true });
    const ctx = {
        clientId: 'panel',
        settings: { limit: 20 },
        async call(op: string) {
            switch (op) {
                case 'renderer.discover':
                    return [
                        {
                            id: 'p',
                            label: 'Canvas',
                            kind: 'pixi-2d',
                            capabilities: { pick: false, highlight: false, focus: false, batch: false },
                        },
                    ];
                case 'renderer.session.open':
                    return { id: 's', providerId: 'p', expiresAt: Date.now() + 30000 };
                case 'renderer.children':
                    return { items: [], nextCursor: null, hasMore: false };
                case 'renderer.search':
                    return {
                        items: [],
                        nextCursor: null,
                        hasMore: false,
                        costWarning: 'Search limited to 50000 nodes',
                    };
                default:
                    return null;
            }
        },
    } as unknown as Context;
    const scene = new SceneView(ctx);
    win.document.body.append(scene.element as never);
    try {
        await scene.refresh();
        const input = scene.element.querySelector('input')!;
        input.value = 'needle';
        input.dispatchEvent(new win.Event('input') as never);
        await new Promise((resolve) => setTimeout(resolve, 220));
        assert.match(scene.element.textContent ?? '', /Search limited to 50000 nodes/);
    } finally {
        scene.dispose();
        await win.happyDOM.close();
    }
});
