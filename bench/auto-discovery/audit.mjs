import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const [mode, baseline, candidate] = process.argv.slice(2);
if (mode === 'worker') {
  const { createWorld, component, all, event, state } = await import(pathToFileURL(baseline));
  const results = [];
  for (const kind of ['systems', 'query', 'events-state']) {
    const world = createWorld();
    const position = component(() => ({ x: 0 }));
    const tick = event();
    const counter = state({ stableId: 'audit.counter', createData: () => ({ n: 0 }),
      actions: c => ({ inc: () => c.set('n', c.read().n + 1) }) });
    world.types.component(position);
    const handle = world.state.register(counter);
    let sum = 0;
    let query;
    if (kind === 'systems') {
      for (let i = 0; i < 32; i++) world.systems.addUpdate(() => { sum++; });
    }
    world.initialize();
    if (kind === 'query') {
      for (let i = 0; i < 3000; i++) world.newEntity().set(position, { x: 0 });
      query = world.query(all(position));
    }
    const receiver = world.registerEventReceiver(tick);
    const changed = world.registerEventReceiver(counter.changedEvent);
    const onEntity = e => { e.ref(position).x++; sum++; };
    const onEvent = () => { handle.actions.inc(); sum++; };
    const onChanged = () => { sum++; };
    const step = kind === 'systems' ? () => world.update(1 / 60)
      : kind === 'query' ? () => query.forEach(onEntity)
      : () => {
          for (let i = 0; i < 32; i++) world.sendEvent(tick, 1);
          receiver.forEach(onEvent);
          world.state.dispatch();
          changed.forEach(onChanged);
        };
    const iterations = kind === 'query' ? 4000 : kind === 'systems' ? 300000 : 30000;
    const warmup = Math.floor(iterations / 5);
    // Optional restoration mode is added only when the new API is available.
    if (candidate === 'restored') {
      const stop = world.systems.observeExecutions(() => {});
      stop();
    }
    for (let i = 0; i < warmup; i++) step();
    const start = performance.now();
    for (let i = 0; i < iterations; i++) step();
    const elapsedMs = performance.now() - start;
    const expected = (iterations + warmup) * (kind === 'query' ? 3000 : kind === 'systems' ? 32 : 33);
    if (sum !== expected) throw Error(kind + ': checksum ' + sum + ' expected ' + expected);
    if (kind === 'events-state' && handle.read().n !== (iterations + warmup) * 32) throw Error('state checksum');
    results.push({ kind, elapsedMs, iterations, warmup, checksum: sum });
    world.dispose();
  }
  console.log(JSON.stringify(results));
} else {
  const variants = [['baseline', baseline, 'off'], ['candidate', candidate, 'off']];
  if (process.env.AUDIT_RESTORED === '1' || process.argv.includes('--restored')) variants.push(['restored', candidate, 'restored']);
  const rows = [];
  for (let round = 0; round < 7; round++) {
    for (const [label, path, state] of (round % 2 ? [...variants].reverse() : variants)) {
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'worker', path, state], { encoding: 'utf8' });
      if (r.status !== 0) throw Error(r.stderr || r.stdout);
      rows.push({ round, label, results: JSON.parse(r.stdout) });
    }
  }
  const summary = {};
  for (const [label] of variants) {
    summary[label] = {};
    for (const kind of ['systems', 'query', 'events-state']) {
      const values = rows.filter(r => r.label === label).map(r => r.results.find(x => x.kind === kind).elapsedMs).sort((a,b) => a-b);
      summary[label][kind] = { medianMs: values[3], minMs: values[0], maxMs: values[6] };
    }
  }
  console.log(JSON.stringify({ node: process.version, v8: process.versions.v8, summary, rows }, null, 2));
}

