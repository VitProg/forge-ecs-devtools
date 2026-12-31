# Automatic discovery overhead audit

## Summary

The checked hot-path method bodies match the baseline. System profiling installs wrappers only on subscription and restores the original functions after the last unsubscribe. A clock-spy check observed zero clock calls before subscription and after removal. Timing samples show overlapping ranges and do not establish a timing advantage or regression. These microbenchmarks cannot establish zero timing overhead on every runtime.

## Method

The baseline is core commit `132c8f67eae7f3e54aa36eff5091207fe4880a10`; the candidate source is committed as `1eeb1f8fc2247c85e90ab0452ee103bae9fdef71`. The SHA-256 of the measured source diff saved with Git `--output` was `76d346a598b900fd3ee243a6a5bc07eea047b65f3f0256eb815cd98b502d92b7`. Both versions were compiled with the same TypeScript native compiler. Node.js v24.24.0 on Windows ran seven independent, alternating-order subprocess rounds for the baseline, candidate without subscriptions, and candidate after the last system observer was removed. Each workload used a 20% warm-up. Setup, warm-up, checksum verification and disposal were excluded from timing. [Scripts, raw measurements and reproduction commands](../bench/auto-discovery/README.md) are included in the repository.

The workloads cover 300,000 updates of 32 systems, 4,000 query traversals over 3,000 entities, and 30,000 cycles sending 32 events with state changes and dispatch. All subprocesses verified their checksums.

## Static and behavioral checks

TypeScript scanner token comparisons found identical bodies for 17 methods covering `World.update/fixed/late/render/runQuery/sendEvent`, `Query.forEach/forEachComponents`, the SystemRegistry phase methods and `run`, `EventBus.sendEvent`, `Receiver.forEach`, `Channel.send` and `CoreState.dispatch`. Existing event and state observer checks were already present in the baseline.

The clock-spy check also covered two observers, repeated unsubscribe, rate-limited execution and individual event callbacks. Empty event queues produced no execution observations. Catalog data is assembled on demand and system registration information is cached on first read. A separate check confirmed that SystemRegistry own keys and all six system entry keys match the baseline in order for function, lifecycle, rate-limited, event, one-shot and explicitly named registrations. Keys remain unchanged after catalog access, subscription and unsubscription.

The adapter regression suite also verifies that native event/state observers and their expiry timers are absent before recording and after Stop or expiry. Event/state dispatches before and after the lease cause no diagnostic clock reads. The browser fixture was checked using only `attachDevtools(world)`: catalogs and descriptions appeared automatically, native event/state records were captured, system profiling measured an actual call, and Stop prevented subsequent samples.

## Final measurements

Median and range of seven samples in milliseconds

| Workload | Baseline | No subscriptions | After unsubscribe |
| --- | ---: | ---: | ---: |
| Systems | 58.90 (51.30–70.84) | 54.66 (52.32–64.86) | 58.41 (54.60–67.46) |
| Queries | 104.28 (91.43–111.86) | 98.62 (89.07–114.77) | 104.44 (96.79–108.81) |
| Events and state | 100.51 (90.87–116.17) | 95.09 (88.56–114.30) | 101.68 (91.05–111.77) |

Ranges overlap substantially. The samples do not establish the cause of the differences. JIT compilation, garbage collection and OS load can affect results.

## Scope

Metadata storage and registration can require additional memory and initialization work. New APIs also increase code size. These checks do not measure startup, retained heap, browser performance or connected DevTools overhead. Deterministic behavioral checks provide regression coverage without timing thresholds.





