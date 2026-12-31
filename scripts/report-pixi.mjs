import { performance } from 'node:perf_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
import { createWorld, component, createFeature } from '@forge-ecs/core';
import { Container } from 'pixi.js';
import { Container3D } from '@pixi/3d';
import { createPixiFeature, PixiVisual } from '@forge-ecs/pixi';
import { createPixi3DFeature, Pixi3DVisual, Pixi3DDynamic } from '@forge-ecs/pixi-3d';
import { attachDevtools } from '../packages/devtools-pixi/dist/index.js';

const count = Math.max(1, Math.min(10000, Number(process.env.PIXI_BENCH_COUNT) || 500));
const frames = 100,
    results = [];
for (const kind of ['2d', '3d'])
    for (const mode of ['baseline', 'attached-idle', 'inspect']) {
        const world = createWorld();
        const Position = component(() => ({ x: 0, y: 0, z: 0 }));
        world.features.add(
            createFeature({
                registerTypes(w) {
                    w.types.component(Position);
                },
            }),
        );
        const parent = kind === '2d' ? new Container() : new Container3D();
        world.features.add(
            kind === '2d'
                ? createPixiFeature({ parent, position: Position, picking: false })
                : createPixi3DFeature({ parent, position: Position, picking: false }),
        );
        world.initialize();
        const entities = Array.from({ length: count }, (_, i) => {
            const e = world.newEntity().set(Position, { x: i % 100, y: Math.floor(i / 100), z: 0 });
            if (kind === '2d') e.set(PixiVisual, { create: () => new Container() });
            else e.set(Pixi3DVisual, { create: () => new Container3D() }).setTag(Pixi3DDynamic);
            return e;
        });
        const connection = mode === 'baseline' ? undefined : attachDevtools(world);
        world.render(1);
        let lease, worldId, entity;
        if (mode === 'inspect') {
            worldId = connection.worldId(world);
            let id = 0;
            const call = (op, args = {}) => {
                const r = connection.request({ v: 1, id: String(++id), op, worldId, args });
                if (!r.ok) throw Error(r.error?.message);
                return r.data;
            };
            const providers = call('renderer.discover');
            lease = call('renderer.session.open', { owner: 'benchmark', providerId: providers[0].id }).id;
            const first = entities[0];
            entity = { worldId, id: first.id, generation: first.generation, epoch: first.epoch };
        }
        for (let i = 0; i < 20; i++) world.render(1);
        globalThis.gc?.();
        const heapBefore = process.memoryUsage().heapUsed,
            samples = [];
        for (let i = 0; i < frames; i++) {
            const start = performance.now();
            world.render(1);
            if (mode === 'inspect') {
                const r = connection.request({
                    v: 1,
                    id: 'sample',
                    op: 'renderer.views',
                    worldId,
                    args: { owner: 'benchmark', sessionId: lease, entity },
                });
                if (!r.ok) throw Error(r.error?.message);
            }
            samples.push(performance.now() - start);
        }
        globalThis.gc?.();
        const heapAfter = process.memoryUsage().heapUsed;
        samples.sort((a, b) => a - b);
        results.push({
            kind,
            mode,
            count,
            frames,
            p50Ms: samples[50],
            p95Ms: samples[95],
            heapDeltaBytes: heapAfter - heapBefore,
        });
        connection?.dispose();
        world.dispose();
        parent.destroy();
    }
await mkdir('reports', { recursive: true });
await writeFile(
    'reports/pixi-sync.json',
    JSON.stringify(
        {
            node: process.version,
            gc: !!globalThis.gc,
            scope: 'CPU ECS render synchronization and optional one entity inspection per frame; no GPU or browser frame timing',
            results,
        },
        null,
        2,
    ) + '\n',
);
console.log('Pixi sync benchmark written to reports/pixi-sync.json');
