import { fixtureCount, fixturePicking, fixtureGesture, fixtureSelectionCounter } from './config.js';
import { createWorld, numericComponent, F64, createFeature } from '@forge-ecs/core';
import { Application, Sprite, Texture, Container } from 'pixi.js';
import { createPixiFeature, PixiVisual, PixiSelectionRequest } from '@forge-ecs/pixi';
import { attachDevtools } from '../../packages/devtools-pixi/src/index.js';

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
const world = createWorld();
const Position = numericComponent({ x: F64, y: F64 });
world.features.add(
    createFeature({
        registerTypes(ecs) {
            ecs.types.component(Position);
        },
    }),
);
world.features.add(
    createPixiFeature({ parent: app.stage, renderer: app.renderer, position: Position, picking: fixturePicking, selection: { gesture: fixtureGesture } }),
);
if (fixturePicking) {
    const countSelection = fixtureSelectionCounter();
    world.systems.addEventReceiver(PixiSelectionRequest, () => countSelection());
}
world.initialize();
function spawn(i: number) {
    return world
        .newEntity()
        .set(Position, { x: 90 + (i % 6) * 125, y: 80 + Math.floor(i / 6) * 120 })
        .set(PixiVisual, {
            create: () => {
                const root = new Container();
                root.label = 'Ship ' + i;
                const sprite = new Sprite(Texture.WHITE);
                sprite.label = 'Hull ' + i;
                sprite.anchor.set(0.5);
                sprite.width = 60;
                sprite.height = 40;
                sprite.tint = [0x38bdf8, 0x4ade80, 0xfbbf24][i % 3]!;
                root.addChild(sprite);
                return root;
            },
        });
}
const count = fixtureCount();
const entities = Array.from({ length: count }, (_, i) => spawn(i));
let running = true;
app.ticker.add((t) => {
    if (running) world.update(t.deltaMS / 1000);
    world.render(1);
});
const connection = attachDevtools(world);
if (fixturePicking) Object.assign(globalThis, { __PIXI_FIXTURE__: { app, world, connection } });
document.querySelector('#pause')!.addEventListener('click', () => {
    running = !running;
});
document.querySelector('#replace')!.addEventListener('click', () => {
    entities[0]!.destroy();
    entities[0] = spawn(0);
});
document.querySelector('#status')!.textContent = '2D - ' + count + ' entities';
window.addEventListener(
    'pagehide',
    () => {
        connection.dispose();
        world.dispose();
        app.destroy(true);
    },
    { once: true },
);
