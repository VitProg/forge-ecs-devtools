import { component, createWorld } from '@forge-ecs/core';

const Name = component(() => ({ value: '' }));
const world = createWorld();
world.types.component(Name);
world.newEntity().set(Name, { value: 'Worker entity' });
world.initialize();
postMessage('Worker world is running');
