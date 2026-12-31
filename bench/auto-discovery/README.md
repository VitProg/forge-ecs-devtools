# Reproduce the disconnected-core audit

Install dependencies and build two separate core checkouts with the same compiler: baseline `132c8f67eae7f3e54aa36eff5091207fe4880a10` and candidate `1eeb1f8fc2247c85e90ab0452ee103bae9fdef71`. The scanner uses the core checkout's classic TypeScript parser dependency. Substitute the corresponding checkout paths below.

```sh
node bench/auto-discovery/static-diff.mjs /path/to/baseline-core /path/to/candidate-core
node bench/auto-discovery/shape.mjs /path/to/baseline-core/dist/src/index.js /path/to/candidate-core/dist/src/index.js
node bench/auto-discovery/clocks.mjs /path/to/candidate-core/dist/src/index.js
node bench/auto-discovery/audit.mjs compare /path/to/baseline-core/dist/src/index.js /path/to/candidate-core/dist/src/index.js --restored
```

The last command prints seven alternating-order subprocess samples and summaries. `results.json` contains the recorded Node 24/Windows run. The scripts inspect internal shapes only as core implementation verification; the shipped adapter uses public APIs exclusively.

Timing is diagnostic evidence, not a threshold-based unit test. See [the report](../../docs/auto-discovery-audit.md) for workload sizes, warm-up, checksums and limitations.
