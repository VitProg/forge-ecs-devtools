import { fixtureCount, fixturePicking, fixtureGesture, fixtureSelectionCounter } from './config.js';
import { createWorld, numericComponent, F64, createFeature, type Entity } from '@forge-ecs/core';
import { Application } from 'pixi.js';
import { View3D, Mesh3D, CubeGeometry, FlatMaterial, BatchedMesh3D, RenderPassBit } from '@pixi/3d';
import {
    createPixi3DFeature,
    Pixi3DVisual,
    Pixi3DSelectionRequest,
    Pixi3DDynamic,
    createPixi3DBatchSlotPool,
    setPixi3DBatchSlot,
} from '@forge-ecs/pixi-3d';
import { attachDevtools } from '../../packages/devtools-pixi/src/index.js';

export async function start3D(batched: boolean) {
    const host = document.querySelector<HTMLElement>('#canvas')!;
    const app = new Application();
    await app.init({
        resizeTo: host,
        background: '#101827',
        antialias: true,
        autoDensity: true,
        resolution: Math.min(devicePixelRatio, 2),
    });
    host.append(app.canvas);
    const view = new View3D({ autoResize: true });
    view.camera.position.set(12, 13, 16);
    view.camera.lookAt({ x: 0, y: 0, z: 0 });
    app.stage.addChild(view);
    const world = createWorld();
    const Position = numericComponent({ x: F64, y: F64 });
    const Height = numericComponent({ height: F64 });
    world.features.add(
        createFeature({
            registerTypes(ecs) {
                ecs.types.component(Position).component(Height);
            },
        }),
    );
    world.features.add(
        createPixi3DFeature({
            parent: view.root,
            view,
            renderer: app.renderer,
            position: Position,
            plane: 'xz',
            height: Height,
            focusBounds: (b) => {
                const x = (b.min.x + b.max.x) / 2,
                    y = (b.min.y + b.max.y) / 2,
                    z = (b.min.z + b.max.z) / 2;
                const radius = Math.max(
                    1,
                    Math.hypot(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z),
                );
                const p = view.camera.position,
                    dx = p.x - x,
                    dy = p.y - y,
                    dz = p.z - z,
                    len = Math.hypot(dx, dy, dz) || 1;
                p.set(x + (dx / len) * radius * 3, y + (dy / len) * radius * 3, z + (dz / len) * radius * 3);
                view.camera.lookAt({ x, y, z });
            },
            picking: fixturePicking,
            selection: { gesture: fixtureGesture },
        }),
    );
    if (fixturePicking) {
        const countSelection = fixtureSelectionCounter();
        world.systems.addEventReceiver(Pixi3DSelectionRequest, () => countSelection());
    }
    world.initialize();
    const geometry = new CubeGeometry(),
        material = new FlatMaterial({ baseColor: '#49d5a4' });
    const count = fixtureCount();
    const batch = batched ? new BatchedMesh3D({ size: count }) : undefined;
    if (batch) view.root.addChild(batch);
    const pool = batch ? createPixi3DBatchSlotPool(batch) : undefined;
    function spawn(i: number): Entity {
        const e = world
            .newEntity()
            .set(Position, { x: (i % 6) * 2 - 5, y: Math.floor(i / 6) * 2 - 2 })
            .set(Height, { height: 0 })
            .setTag(Pixi3DDynamic);
        if (pool) {
            const slot = pool.allocate()!;
            slot.setGeometry(geometry);
            batch!.setMaterialAt(slot.index, material);
            batch!.setPassesAt(slot.index, RenderPassBit.OPAQUE);
            setPixi3DBatchSlot(e, slot);
        } else e.set(Pixi3DVisual, { create: () => new Mesh3D({ geometry, material }) });
        return e;
    }
    const entities = Array.from({ length: count }, (_, i) => spawn(i));
    let running = true,
        alpha = 0.5;
    app.ticker.add((t) => {
        if (running) world.update(t.deltaMS / 1000);
        world.render(alpha);
    });
    const connection = attachDevtools(world);
if (fixturePicking) Object.assign(globalThis, { __PIXI_FIXTURE__: { app, world, connection, view } });
    document.querySelector('#pause')!.addEventListener('click', () => {
        running = !running;
    });
    document.querySelector('#replace')!.addEventListener('click', () => {
        entities[0]!.destroy();
        entities[0] = spawn(0);
    });
    document.querySelector('#status')!.textContent =
        (batched ? 'Batch' : 'Direct') + ' 3D - ' + count + ' entities';
    window.addEventListener(
        'pagehide',
        () => {
            connection.dispose();
            world.dispose();
            pool?.dispose();
            view.destroy();
            app.destroy(true);
            geometry.destroy();
        },
        { once: true },
    );
}
