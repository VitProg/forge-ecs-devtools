/// <reference types="vite/client" />
import { all, component, createSystem, createWorld, event, resource, state, tag } from '@forge-ecs/core';

const Position = component(() => ({ x: 0, y: 0 }), {
    name: 'Position',
    description: 'World-space coordinates, in metres.',
});
const Active = tag({ name: 'Active', description: 'Entities that participate in the simulation.' });
const Settings = resource<{ speed: number }>({ name: 'Settings', description: 'Simulation settings.' });
const Pulse = event<{ ticks: number }>({ name: 'Tick completed', description: 'Sent after each manual update.' });
const Simulation = state({
    stableId: 'auto.simulation',
    name: 'Simulation',
    description: 'Current simulation counters.',
    createData: () => ({ ticks: 0 }),
});
const world = createWorld();
world.types.component(Position).tag(Active).event(Pulse);
world.setResource(Settings, { speed: 2 });
const simulation = world.state.register(Simulation);
world.systems.addUpdate(createSystem((dt, ecs) => {
    const speed = ecs.getResource(Settings).speed;
    ecs.query(all(Position)).forEachStableEntityComponents((_entity, value) => {
        value.x += speed * dt;
    });
}, { name: 'Movement', description: 'Moves registered entities using the simulation speed.' }));
for (let i = 0; i < 3; i++) world.newEntity().set(Position, { x: i, y: i }).setTag(Active);
world.initialize();

if (import.meta.env.DEV) {
    const { attachDevtools } = await import('@forge-ecs/devtools');
    const connection = attachDevtools(world);
    import.meta.hot?.dispose(() => connection.dispose());
}
const status = document.querySelector<HTMLPreElement>('#status')!;
const render = () => { status.textContent = 'Ticks: ' + simulation.read().ticks; };
document.querySelector<HTMLButtonElement>('#step')!.onclick = () => {
    world.update(0.5);
    const ticks = simulation.read().ticks + 1;
    simulation.set('ticks', ticks);
    world.sendEvent(Pulse, { ticks });
    world.state.dispatch();
    render();
};
render();
import.meta.hot?.dispose(() => world.dispose());
