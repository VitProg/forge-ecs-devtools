# Core integration

The adapter registers worlds and descriptors explicitly. Keep debug IDs stable within a registration and unique within each catalog. A world ID belongs to one bridge session. Entity handles also carry the world epoch and entity generation, so they cannot identify a recycled slot.

## Development setup

Load the adapter behind a build-time development guard. For Vite, for example

```ts
if (import.meta.env.DEV) {
    const { attachDevtools } = await import('@forge-ecs/devtools');
    const connection = attachDevtools({
        enabled: true,
        worlds: [
            {
                world,
                label: 'Simulation',
                observeCore: true,
                descriptors: [{ id: 'position', definition: Position }],
                states: [{ id: 'game', definition: Game }],
                resources: [{ id: 'game', definition: Game.resource, stateId: 'game' }],
                events: [{ id: 'pulse', definition: Pulse }],
                systems: [{ id: 'movement', label: 'Movement', phase: 'update' }],
            },
        ],
    });
    // Dispose the connection before replacing the world or during HMR cleanup.
    // connection.dispose();
}
```

Register projectors for values that need application-specific presentation. A state resource alias can specify `stateId` to display the state data. Supply a resource `present` callback when a registered `undefined` must be distinguished from absence. Use `connection.addWorld` and its returned `dispose` for worlds with a shorter lifetime.

Register system IDs and wrap the actual callback with `connection.instrumentSystem(worldId, id, callback)`. For a stateful system definition, use `instrumentDefinition` and register the returned factory. Timing covers synchronous invocations while system capture is enabled. A rate-limited system should wrap the callback inside the rate limiter to measure actual invocations.

## Native diagnostics

Core source builds with the following optional public APIs provide native diagnostics. Core 0.5.0 uses the legacy fallback and cannot provide native send/dispatch capture. Check the installed build's capabilities; a version in the source manifest is not evidence of registry availability. The former core 0.5.1 GitHub release is not an installation source, and core publication is independent of DevTools.

- `world.scanEntities({ cursor, limit, maxVisited })` reads live entity wrappers while bounding inspected slots. Pass the returned `nextCursor` unchanged to continue. Cursors contain a native world identity and structural version and are invalid after structural changes. They are not wire-format handles.
- `world.scanRelations(definition, entityOrGid, { direction, cursor, limit, maxVisited })` reads a bounded page of neighbor GIDs. Outgoing scans return targets and incoming scans return sources. Pass the opaque `nextCursor` unchanged to the next call. It is single-use and bound to the world, descriptor, entity, direction and structural version. Discard it after a structural change.
- `world.events.observe(callback)` reports `before`, `completed`, and `failed` sends, including sends without receivers. It returns an unsubscribe function. Observation does not create an event receiver or retain a gameplay queue.
- `world.state.observeDispatch(callback)` reports captured batches at `before-send`, `committed`, and `rolledback`, with the descriptor, handle, dirty mask and version. A batch that rolls back before its send may have no `before-send` notification. This is dispatch history, not a history of every state mutation.
- `world.entityEpoch` and `world.isDisposed` expose lifecycle information without inspecting private storage.

Observer exceptions are isolated and nested diagnostic notifications are suppressed. Observers should be read-only and inexpensive. Unsubscribe when the diagnostic consumer is removed.

With an older core, the adapter can use a public query to enumerate entities. That path may materialize the whole query and reports its cost. Native send and dispatch history is unavailable without the observation APIs. Applications can explicitly call `recordEvent` and `captureState` for application marks and observations. These records have different provenance and do not establish an exact core history.

Capture is opt-in and leased. Dispose the connection when the integration is removed to release observers and the global bridge. Verify the production bundle excludes the adapter and its dynamic chunk for the build configuration in use.
## Component display metadata

Entity-level `entityLabel` callbacks are not part of the adapter configuration. Set optional `name` and `toString(value)` on the component descriptor instead:

```ts
const Name = component(() => ({ value: '' }), {
    name: 'Name',
    toString: (value) => value.value,
});
const connection = attachDevtools(world);
```

The formatter runs only during inspection. Keep it synchronous, side-effect-free, and inexpensive. It is not used by simulation, codecs, or snapshots. The first present component with an explicit formatter that returns a nonempty string supplies the entity summary. Without a formatter, the standard entity handle remains the fallback. Exceptions are isolated; labels are bounded to 512 characters. Inherited `Object.prototype.toString` is never called. This contract requires the Core source revision that adds descriptor formatters; older Core releases still work without them.
