# ForgeECS DevTools

[Русский](README.ru.md)

Chrome DevTools extension and an optional development integration package for [ForgeECS](https://github.com/VitProg/forge-ecs).

**Status: implementation ready for manual Chrome review.** The adapter, eight panel screens, diagnostic sources, fixtures and packaging are implemented. Automated validation is described below. The extension has not yet been reviewed in real Chrome; npm and Chrome Web Store releases are pending.

## Build and try

Use Node 24 and npm. For native bounded scans and exact event/state diagnostics, build the matching [core source branch](https://github.com/VitProg/forge-ecs/tree/codex/devtools-observers) in a sibling `forge-ecs` checkout first. CI pins the exact core commit. The published core package may not contain those APIs yet.

```sh
npm ci --ignore-scripts
npm run use:core -- ../forge-ecs
npm run check
npm run package:extension
npm run dev
```

Open the printed fixture URL (normally `http://localhost:5173`). In `chrome://extensions`, enable Developer mode and load `dist/chrome` unpacked. Open the fixture's DevTools and select **ForgeECS**. The fixture has two worlds, real data and controls for exercising the panel. `npm run preview:panel` is a clearly marked offline UI preview, separate from the real extension bridge.

The extension archive is `dist/forge-ecs-devtools-chrome.zip`; local adapter/core tarballs are in `dist/tarballs`. The core tarball is a source-preview build, not a new registry release. `npm run check:pack` tests a fresh tarball consumer. Build/test commands never publish packages.

## Features

- Worlds / Stats and paged Entities with All/None/Any filters, columns, pinning and selection history.
- Numeric values, Multi pages, relation navigation and a bounded graph.
- Logical and relation Queries, incremental counts, saved presets and descriptor remapping.
- Resources, State Explorer, observed differences and State Change Log.
- Events channels/history and synchronous Systems profiling with explicit recording leases.
- Settings, light/dark themes, reconnect and explicit unique direct-frame targets.

Inspection covers explicitly registered definitions. It is read-only. Missing metadata, unavailable native capture and incomplete scans are displayed explicitly.

## Documentation

Setup and reference:

- [Core integration](docs/core-integration.md) and [adapter contract](packages/devtools/CONTRACT.md).
- [Chrome panel guide](docs/chrome-guide.md).
- [Verification, manual review and limits](docs/verification.md).
- [Measured Node workload and methodology](docs/performance.md).
- [Task status and acceptance matrix](docs/implementation-status.md).

The original detailed planning documents are in Russian:

- [Implementation plan: 38 tasks](docs/chrome-devtools-implementation-plan.ru.md).
- [Technical checklists](docs/chrome-devtools-work-checklists.ru.md) — steps within the main tasks, not separate assignments.
- [Specification and interface descriptions](docs/chrome-devtools.ru.md).

The specification describes the reference UI workflows in text. Original game screenshots are not included.

## Design

The `@forge-ecs/devtools` adapter explicitly registers worlds, types, state, resources, and readers/projectors. The Chrome extension reads capped snapshots through a versioned protocol. A pure `/protocol` export keeps the panel independent of the ECS runtime.

Load the adapter inside a compile-time development guard; dispose it during teardown/HMR. `npm run check:production` verifies Vite, esbuild and webpack module graphs and every emitted JS/map chunk, with enabled negative controls. Native core observation APIs remain independent of DevTools. They have a small generic code/branch cost; production exclusion is not a zero-byte claim about the core.

`npm run check` runs TypeScript checks, builds, runtime/DOM integration tests, the production matrix and packed-consumer validation. `npm run report` writes reproducible Node measurements to `reports`. Automated DOM tests do not replace Chrome extension-host, visual, frame-time or heap-retainer review. See the acceptance matrix for remaining manual checks.
