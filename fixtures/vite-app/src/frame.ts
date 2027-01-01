import { component, createWorld } from '@forge-ecs/core';

const nameDisplay = { name: 'Frame name', toString: (value: { value: string }) => value.value };
const Name = component(() => ({ value: '' }), nameDisplay);
const world = createWorld();
world.types.component(Name);
const label = new URL(location.href).searchParams.get('case') ?? 'frame';
world.newEntity().set(Name, { value: label });
world.initialize();
document.querySelector('#label')!.textContent = 'ForgeECS iframe · ' + label;

let disposed = false;
let connection: { dispose(): void } | undefined;
if (import.meta.env.DEV) {
    void import('@forge-ecs/devtools').then(({ attachDevtools }) => {
        if (disposed) return;
        connection = attachDevtools({
            enabled: true,
            worlds: [
                {
                    world,
                    label: 'Frame ' + label,
                    descriptors: [{ id: 'name', definition: Name }],
                },
            ],
        });
    });
}
import.meta.hot?.dispose(() => {
    disposed = true;
    connection?.dispose();
    world.dispose();
});
