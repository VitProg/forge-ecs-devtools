# Verification and limits

## 0.1.1 interface refresh

The compact neutral theme passed 43 tests, including DevTools host theme precedence, explicit light/dark overrides, live theme changes and listener cleanup. Chrome preview was visually checked in dark/light modes at 1280×800 and in a 400×800 dock layout. Both sizes had no document-level horizontal overflow. The dropdown identity regression remains covered. The adapter and inspection protocol are unchanged.

## Source delivery validation

Local validation on 2026-12-30 used Node 24.24.0 on Windows x64 and core commit [`db59b20`](https://github.com/VitProg/forge-ecs/commit/db59b20523bd71bd93a45e65ae56e7594cd272e2), proposed in [core PR #1](https://github.com/VitProg/forge-ecs/pull/1). The core's full GitHub CI also passed for that commit.

- 154 core tests, declaration/consumer type checks and changed-file ESLint/format checks passed.
- 36 DevTools tests passed, including runtime-backed DOM integration, native captures, City lifecycle, relation-page regression tests and stable dropdown nodes across polling.
- `npm run check` passed: strict types, extension/fixture builds, tests, eight production output-graph checks, and a fresh packed ESM/types consumer.
- `npm run report` measured 100,000 dense / 10,000 sparse entities and bounded no-match scans; results and environment are in `reports/performance.json`.
- `npm run package:extension` built the extension ZIP; its file listing was checked independently with the system archive reader.

The initial source checks above preceded the core 0.5.1 release. Current publication state is recorded in [the release guide](release.md), separately from the automated test results.

## Automated verification

`npm run check` runs strict TypeScript checking, production extension/fixture builds, unit and real-core integration tests, the bundler isolation matrix and a clean tarball consumer. `npm run report` produces local measured snapshot/capture metrics. `npm run package:extension` creates the unpacked-loadable archive.

The production matrix checks Vite, esbuild and webpack outputs, every emitted JS/map chunk and module graph. Each bundler has an enabled negative control that must contain the adapter. Both the normal and custom-mode Vite fixture builds must exclude it. Turning a button off is not treated as production exclusion.

DOM integration uses happy-dom with the actual adapter and core. It covers the eight screens, entity selection/filter/query/count, native journals, system wrappers and hidden polling. This is not a real Chrome layout or extension-host smoke test.

Native core tests cover cross-world/epoch/version cursors, bounded scans, observer failures/reentrancy and state rollback. Diagnostic observation never installs a gameplay receiver. Per-world streams, owner leases and capture limits have regression tests.

The legacy compatibility test disables the new native methods on the local core to simulate the older public interface. It does not claim a separate run against a pristine registry installation of every supported core version.

## Manual Chrome review

The user tested the initial version in real Chrome and approved it, reporting only dropdowns closing during automatic refresh. The fix keeps the same select/option nodes during unchanged polls and has a DOM regression test covering focus, options and changing selections. This user smoke test does not constitute a complete browser performance, heap-retainer or accessibility audit. The extended checklist remains below.

1. Run the Vite fixture and load `dist/chrome` through `chrome://extensions` → Developer mode → Load unpacked.
2. Open the fixture's DevTools and select ForgeECS. Select Alpha/Beta and inspect numeric/object/tag/Multi/relation data. Follow links and open Graph.
3. Run logical/relation Queries and Count. Save/remap a preset. Change columns and pin/history selection.
4. Open Resources, State Explorer and observed differences. Start State/Event recording and Systems profiling, then advance the fixture.
5. Verify missing metadata, capture scope/outcomes, gaps and Pause view/Stop recording/Clear view. Delete/recreate/reset worlds and reload the page.
6. Check a narrow dock, keyboard focus, light/dark theme and known unique direct iframe URLs. Ambiguous/nested/worker targets must not silently inspect another realm.
7. Inspect browser frame-time/heap retainers under the desired game workload. Node snapshot timings are not FPS or proof of browser heap cleanup.

## Explicit limits

- Inspection covers registered definitions. It is not automatic discovery of private core registries.
- Exact send/dispatch capture requires the native source APIs described in `core-integration.md`. Legacy core only supports marked app observations/public-query fallback, with explicit provenance.
- A Multi record index is not stable identity. Supply an application revision for robust pagination when records can be reordered without a structural change.
- The native core provides bounded entity/relation scanners; legacy public query and adjacency APIs may materialize/copy an entire collection.
- Timing covers wrapped synchronous callbacks. It does not measure asynchronous continuation, GPU time or a full frame unless the application supplies those boundaries.
- Diagnostic callbacks/projectors are trusted opt-in application code. Exceptions are isolated, but arbitrary synchronous JS cannot be preempted by a timer.
- The cooperative scan timer bounds traversal between checks, not the wall-clock time of serialization, response validation, GC or application callbacks. A local p95 snapshot may exceed that timer; see the measured [performance report](performance.md).
- Dirty-mark tracing is an optional capability; dispatch logs are not a complete history of every field assignment or unmarked mutable write.
- Chrome Web Store/npm publication and production deployment are separate release actions. This source implementation and local packages do not claim those external releases have occurred.
