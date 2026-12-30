# ForgeECS DevTools

[Русский](README.ru.md)

Chrome DevTools extension and an optional development integration package for [ForgeECS](https://github.com/VitProg/forge-ecs).

**Status: planning.** This repository currently contains the specification, implementation plan, and technical checklists. No npm package or Chrome extension has been released yet.

## Documentation

The detailed planning documents are currently in Russian:

- [Implementation plan: 38 tasks](docs/chrome-devtools-implementation-plan.ru.md).
- [Technical checklists](docs/chrome-devtools-work-checklists.ru.md) — steps within the main tasks, not separate assignments.
- [Specification and interface descriptions](docs/chrome-devtools.ru.md).

The specification describes the reference UI workflows in text. Original game screenshots are not included.

## Design

The planned `@forge-ecs/devtools` adapter will explicitly register worlds, types, state, resources, and the required readers or projectors. The Chrome extension will read bounded snapshots through a versioned protocol.

Development integration will be loaded separately and excluded from normal production builds using verified build recipes. The core ECS library will remain independent of DevTools; small public API additions will be considered only for demonstrated limitations.

The goal is full read-only inspection and diagnostics: Entities, Queries, Relations, Resources, State Explorer and Change Log, Events, Systems profiling, settings, and development/production integration. The first working version will be a browser review checkpoint, followed by implementation of the complete feature set.

## Implementation

Implementation starts with T01. Each task has dependencies, a concrete outcome, and acceptance criteria. All implementation tasks are currently marked `todo`.

The first user review is T09. Full acceptance and release are T37/T38. Publishing these plans does not constitute a product release.
