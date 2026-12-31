# World-only connection

[Русский](auto-discovery.ru.md) · [Español](auto-discovery.es.md)

This source change is not part of npm adapter 0.1.2. It requires the new public `World.getCatalog()` API from the accompanying core change. Core publication remains separate.

```ts
const connection = attachDevtools(world);
```

No adapter catalogs or system wrappers are required. The adapter discovers the world's components, tags, numeric/Multi definitions, relations, resources, state, events and registered systems through the public catalog. Definitions registered later appear on the next panel refresh. IDs are based on token identity rather than display names, so equal names remain distinct.

Keep the adapter import and connection behind the application's development build guard. Dispose the returned connection before replacing the world, during HMR or on application teardown. Existing `AttachOptions` registrations and explicit projectors remain supported. On core builds without the catalog API, world-only connection reports an unsupported capability instead of silently showing an empty world.

## Optional names and descriptions

Names and descriptions belong to the definitions:

```ts
const Position = component(() => ({ x: 0, y: 0 }), {
    name: 'Position',
    description: 'World-space coordinates, in metres.',
});

const Active = tag({
    name: 'Active',
    description: 'Entities that participate in the simulation.',
});

const Movement = createSystem(updateMovement, {
    name: 'Movement',
    description: 'Updates positions using velocity.',
});
```

The same optional metadata is available on resource/event/state definitions and system lifecycle objects. Names do not establish identity, and descriptions are rendered as text. No metadata is required for discovery.

## Recording and profiling

Event/state recording remains explicit. Native event, state and system observers are installed independently only while their stream is enabled. The adapter removes the corresponding observer when capture stops, its 30-second lease expires, the world is removed, or the connection is disposed. An attached adapter with no recording does not leave native event/state observers running. No manual `instrumentSystem` call is required for automatically discovered systems. Explicit instrumentation remains available and is excluded from automatic sample collection to avoid double counting.

## Disconnected behavior

The normal system/query/event/state hot methods are unchanged. Catalog enumeration runs only on request. Profiling state is allocated lazily outside the normal registry object, callbacks are wrapped only while subscribed, and original callbacks are restored after the last unsubscribe. Cold import and disabled attachment do not install observers or timers. Production exclusion is verified with the existing bundler matrix.

The [audit](auto-discovery-audit.md) records deterministic hot-path, object-shape and clock checks as well as workload measurements and their limitations. It does not claim zero additional core code bytes or prove equal timings on every machine.

For a real browser fixture, build the matching core source and DevTools, run `npm run dev`, and open `/auto.html`. It uses exactly `attachDevtools(world)`, optional definition metadata and no adapter-side catalogs.
