# Implementation and acceptance status

Updated 2026-12-30. The user tested the first version in Chrome and approved release, reporting only dropdowns closing on polling. That issue is fixed with a stable-node regression test. The implementation uses three `gpt-6-luna` agents with medium reasoning, plus the integrator. This report separates implemented code, automated evidence and extended acceptance; publication state is tracked in [the release guide](release.md).

## Task ledger

| Tasks   | Implementation                                                                                       | Evidence / remaining acceptance                                                                                                  |
| ------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| T01–T06 | Explicit catalogs, lifecycle handles, bounded native entity source, filters and safe value snapshots | `packages/devtools/src`, `packages/devtools/test`; old public-interface fallback is separately labelled                          |
| T07–T08 | MV3 transport, single-flight scheduler, shell and Entities                                           | `apps/chrome/src`, bridge/scheduler tests; actual extension-host review pending                                                  |
| T09     | Buildable first vertical, two-world fixture, production and tarball gates                            | `scripts/build.mjs`, `check-production.mjs`, `check-pack.mjs`; manual review moved to final review                               |
| T10–T16 | Full wire operations, columns/history/pin, Stats, numeric, Multi, relations and bounded graph        | Protocol/runtime tests and runtime-backed DOM tests; native one-use relation cursor back/forward regression                      |
| T17–T19 | Logical/relation AST, builder/count, presets/remapping and local preferences                         | Query/preset tests; no arbitrary executable predicates                                                                           |
| T20–T22 | Resources, State Explorer and observed differences                                                   | Snapshot/diff/state tests; observations explicitly differ from exact dispatch history                                            |
| T23–T25 | Per-world bounded rings, owner leases, app capture and system wrappers                               | Runtime tests for ownership, limits, teardown, exceptions and actual wrapped calls                                               |
| T26–T29 | Minimal public core scans and event/state observations, integrated adapter                           | Core debug-observation/debug-relations tests, integration tests; core source build required for native capabilities              |
| T30     | Optional dirty-mark tracing explicitly unavailable                                                   | Dispatch capture and app observations supported; arbitrary unmarked assignments are not reconstructed                            |
| T31–T33 | State log, Events channels/history and Systems profiling screens                                     | Runtime-backed DOM tests and fixtures; missing frame/source/old values remain explicit                                           |
| T34–T35 | Main/unique direct-frame targets, reconnect, themes and Settings                                     | Transport/scheduler/settings tests; actual Chrome frame and accessibility review pending                                         |
| T36     | Guarded imports, SSR/cold imports, cleanup and three-bundler production matrix                       | `npm run check:production`; emitted graphs and all JS/maps, enabled negative controls                                            |
| T37     | Automated integration, lifecycle, caps and Node workload measurements                                | `npm run check`, `npm run report`; Chrome frame-time, heap retainers, visual/keyboard/zoom audit and user feedback still pending |
| T38     | ESM/types/pure protocol tarballs, fresh consumer, unpacked extension, ZIP and guides                 | `npm run check:pack`, `npm run package:extension`; final user acceptance, registry/Store submission and release tag are pending  |

The panel renders at most a bounded loaded page, rather than an unbounded DOM list. Pagination is the chosen alternative to scrolling a fully materialized entity result. No ECS mutation commands, automatic private-registry discovery, renderer picking or worker transport are included.

## A01–A25 applicability and evidence

“Automated” below means Node/DOM coverage of the described behavior, not proof of Chrome layout or extension-host behavior. The exact test cases are committed with the source; reports are measurements from a local run, not universal performance guarantees.

| Cases   | Automated evidence                                                                            | Manual acceptance                                                       |
| ------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| A01     | Cold adapter/protocol imports, disabled attach and packed ESM/types consumer                  | Verify production page has no bridge                                    |
| A02–A03 | No-bridge/empty responses, explicit two-world fixture and per-world isolation                 | Review empty-state messages and world picker                            |
| A04     | Generation/epoch/reset/load/dispose guards in core and runtime                                | Delete/reuse/recreate/HMR and page navigation in Chrome                 |
| A05     | All/None/Any AST and Entities controls, columns independent of membership                     | Check column widths and keyboard use                                    |
| A06     | Native maxVisited and DTO caps; reproducible workload report                                  | Large game workload and docked panel frame-time/DOM behavior            |
| A07     | Cursor structural-version and scope invalidation, one-use native relation cursors             | Change a running world between pages                                    |
| A08     | Stable inspector handle and out-of-filter presentation                                        | Inspect a live selection after a filter change                          |
| A09     | Real numeric/Multi/cyclic relations, bounded graph/query and paged native relation regression | Navigate all inspectors and graph links                                 |
| A10     | Cycles/accessors/toJSON/typed arrays/projector errors/UTF-8 caps                              | Inspect truncation and local error presentation                         |
| A11–A13 | State snapshots, unsigned masks/sections, observed differences and exact dispatch batches     | Review clean/version/dirty and difference labels                        |
| A14–A15 | Missing fields, provenance, outcomes, bounded rings and gaps                                  | Fast stream, selected details and overwritten record behavior           |
| A16–A17 | No-receiver native sends do not retain game events; capture leases and journal operations     | Start / Pause view / Stop recording / Clear view                        |
| A18     | Actual wrapped system calls, rate-limited inner callbacks and exception preservation          | Review timing units, missing data and capture state                     |
| A19–A20 | Hidden polling and slow single-flight eval/scope changes; lease expiration and dispose        | Actual DevTools hide/close/navigation behavior                          |
| A21     | Bounded request/response validation and typed protocol failures; text-only rendering          | Review failure recovery on a real inspected page                        |
| A22     | Target uniqueness probe, duplicate/unknown direct-frame handling in tests                     | Chrome Main/unique/duplicate frame behavior; workers remain unsupported |
| A23     | CSS themes/responsive layout and focus semantics implemented                                  | Real 400/700/1200px, light/dark, keyboard and zoom audit pending        |
| A24     | Descriptor identity, stable-key presets and unresolved remap checks                           | Reload/remap a saved query across sessions                              |
| A25     | Runtime-backed equivalent fixture covers entity → relation → Multi → state/event data         | Complete the fixture walkthrough in Chrome                              |

## Panel usability follow-up

- Adapter 0.1.2 is published to npm. Registry `latest`, release tarball shasum and a fresh registry installation/import were verified. User guides use npm installation and a short existing-world connection; the complete integration example is a separate optional reference.

- The toolbar keeps a single row where possible: labels and brand text disappear progressively, while the official logo and tooltips remain.
- Count, find-entities and copy-name table actions use labelled icon buttons. Inspector actions use a compact icon-and-text row.
- At panel widths of 620px and above, lists and inspectors share a full-height split view with independent scrolling and a resizable divider. Narrow panels switch between list and details; polling preserves Back to list.
- Entity/component and value foldouts start expanded. Manual expansion state survives polling for the same selection and resets for another entity or world lifetime.
- Query and entity filters show selected conditions plus searchable Add component, Add tag and Add relation pickers. Results exclude selected types and are capped at 50 visible options, with a prompt to refine large matches.
- Automated evidence: descriptor-picker tests exercise 600 types, category scopes, search, Escape, focus and unresolved selections; integration tests cover changing snapshots and foldouts. `npm run check` passes 47 tests, production isolation and fresh packed-consumer checks. The extension ZIP builds successfully. Chrome preview review and four unmodified 1280×800 documentation screenshots were completed for 0.1.2; this does not replace extension-host or performance acceptance.

## Reproduce

Build the pinned native core, run `npm ci --ignore-scripts`, `npm run use:core -- <core-checkout>`, then `npm run check`, `npm run report`, and `npm run package:extension`. See [verification](verification.md) for the manual checklist and [core integration](core-integration.md) for opt-in setup and legacy limits.

Initial user Chrome acceptance is recorded above. Browser FPS/heap certification and Chrome Web Store approval are not implied by that smoke test; registry and release publication states are tracked separately.
