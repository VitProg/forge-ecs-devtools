# Changelog

## 0.2.0 — 2027-01-01

- Add depth-tested 3D silhouette outlines with a soft cyan halo for supported meshes and valid batch slots through `@forge-ecs/pixi-3d` 0.2.2. Unsupported targets retain bounds highlighting.
- Create highlight resources only during inspection. Clear and dispose them with their owning inspection session, including asynchronous creation and target invalidation; helper meshes remain outside the scene tree and picking.
- Preserve the optional 2D and 3D entry points without adding a 3D runtime to 2D applications or instrumentation to production builds.
- Breaking: require base adapter `@forge-ecs/devtools` ^0.2.0. The inherited world-level `entityLabel` option is removed; move custom labels to component `toString` display metadata.

The Chrome panel is distributed with the matching base DevTools 0.2.0 release. Core is not published by this release.
