import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { detailView } from '../src/views/entity';
import { SceneView } from '../src/views/scene';
import type { Context } from '../src/types';

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

test('entity scene link chooses the matching renderer and highlights a view without framing', async () => {
    const win = new Window();
    for (const [key, value] of Object.entries({ window: win, document: win.document }))
        Object.defineProperty(globalThis, key, { value, configurable: true });
    const entity = { worldId: 'w', epoch: 1, id: 8, generation: 2 };
    const target = { providerId: '3d', nodeId: 'mesh', generation: 3, entity };
    const calls: { op: string; args: Record<string, unknown> }[] = [];
    let scene: SceneView | undefined;
    const ctx = {
        clientId: 'panel',
        descriptors: [],
        settings: { limit: 20 },
        openScene(h: typeof entity) {
            scene = new SceneView(ctx, h);
            win.document.body.append(scene.element as never);
        },
        async call(op: string, args: Record<string, unknown> = {}) {
            calls.push({ op, args });
            switch (op) {
                case 'renderer.discover':
                    return ['2d', '3d'].map((id) => ({
                        id, label: id, kind: 'pixi-' + id,
                        capabilities: { pick: true, highlight: true, focus: true, batch: false },
                    }));
                case 'renderer.session.open':
                    return { id: args.providerId, providerId: args.providerId, expiresAt: Date.now() + 30000 };
                case 'renderer.views':
                    assert.deepEqual(args.entity, entity);
                    return args.sessionId === '3d'
                        ? [{ target, label: 'Mesh', kind: 'mesh', visible: true, details: {} }]
                        : [];
                case 'renderer.children':
                    return { items: [], nextCursor: null, hasMore: false };
                case 'renderer.resolve':
                    assert.deepEqual(args.target, target);
                    return { target, label: 'Mesh', kind: 'mesh', visible: true, details: {} };
                default: return null;
            }
        },
    } as unknown as Context;
    const detail = detailView(ctx, { handle: entity, alive: true, components: [] });
    win.document.body.append(detail as never);
    try {
        const link = [...detail.querySelectorAll('button')].find((b) =>
            b.textContent?.includes('Inspect entity views in scene'),
        )!;
        link.click();
        await scene!.refresh();
        await flush();
        assert.ok(calls.some(({ op, args }) => op === 'renderer.highlight' && args.sessionId === '3d'
            && JSON.stringify(args.target) === JSON.stringify(target)));
        assert.ok(!calls.some(({ op }) => op === 'renderer.focus'));
        assert.equal(scene!.element.querySelector('.inspector h2')?.textContent, 'Mesh');
        assert.equal(scene!.element.querySelector('.section-body button')?.getAttribute('aria-pressed'), 'true');
    } finally {
        scene?.dispose();
        await flush();
        await win.happyDOM.close();
    }
});
