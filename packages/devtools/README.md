# @forge-ecs/devtools

Opt-in development adapter for [ForgeECS DevTools](https://github.com/VitProg/forge-ecs-devtools).

Install the matching adapter `.tgz` from [GitHub Releases](https://github.com/VitProg/forge-ecs-devtools/releases) as a development dependency. Complete setup and screenshots: [English](https://github.com/VitProg/forge-ecs-devtools/blob/main/docs/guide.md), [Русский](https://github.com/VitProg/forge-ecs-devtools/blob/main/docs/guide.ru.md), [Español](https://github.com/VitProg/forge-ecs-devtools/blob/main/docs/guide.es.md). The extension uses free unpacked installation; npm and Chrome Web Store publication are not required.

```ts
if (import.meta.env.DEV && !import.meta.env.SSR) {
    const { attachDevtools } = await import('@forge-ecs/devtools');
    const connection = attachDevtools({
        enabled: true,
        worlds: [{
            world,
            label: 'Game',
            descriptors: [{ id: 'position', definition: Position }],
            states: [{ id: 'game', definition: GameState }],
            observeCore: true,
        }],
    });
    import.meta.hot?.dispose(() => connection.dispose());
}
```

Keep the import inside a compile-time development guard. Dispose the connection before disposing/replacing worlds. If imports can still be pending during teardown, use a cancellation flag as shown in the fixture. The adapter has no import-time global registration. Production exclusion must be verified for your bundler; a runtime boolean alone cannot remove imported code.

Register descriptors explicitly. Inspection covers those registered types, not an automatically discovered catalog. Entity handles include world/session, epoch and generation. Values are detached, capped read-only previews; getters, codecs and arbitrary predicates are not executed for display.

The pure `@forge-ecs/devtools/protocol` export has no core/runtime dependency. It contains the wire types, operation allowlist and protocol constants used by the Chrome panel.

Core builds with `scanEntities`, `scanRelations`, event `observe`, and state `observeDispatch` provide bounded enumeration and exact diagnostic sources. Legacy core versions use an explicitly labelled public-query fallback and cannot provide native history. Capture is opt-in, per-world, owner-scoped and leased. System timing covers wrapped synchronous invocations only.

This development package is built from source; npm and Chrome Web Store publication are separate release steps. See the repository's integration guide for the exact APIs, capabilities and limitations.
