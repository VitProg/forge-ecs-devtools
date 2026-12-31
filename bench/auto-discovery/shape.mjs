import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const [base, next] = process.argv.slice(2);
const b = await import(pathToFileURL(base)), n = await import(pathToFileURL(next));
function fixture(core) {
  const w = core.createWorld();
  const e = core.event();
  w.systems.addUpdate(() => {});
  w.systems.addUpdate({ update() {} });
  w.systems.addRateLimitedUpdate(2, () => {});
  w.systems.addEventReceiver(e, () => {});
  w.systems.addCallOnce(() => {});
  w.systems.addUpdate(() => {}, 1, { name: 'named', description: 'metadata' });
  return w;
}
const bw = fixture(b), nw = fixture(n);
const keys = x => Reflect.ownKeys(x).map(String);
const shape = w => ({ registry: keys(w.systems), entries: w.systems.entries.map(keys) });
assert.deepEqual(shape(nw), shape(bw));
const initial = shape(nw);
nw.initialize(); nw.getCatalog();
assert.deepEqual(shape(nw), initial);
const off = nw.systems.observeExecutions(() => {});
assert.deepEqual(shape(nw), initial);
off(); assert.deepEqual(shape(nw), initial);
bw.dispose(); nw.dispose();
console.log(JSON.stringify({ registryAndEntryKeysMatchBaseline: true, stableAcrossCatalogAndSubscription: true, shape: initial }));
