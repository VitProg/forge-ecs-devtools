import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpus, totalmem, freemem, platform, release, arch } from 'node:os';
import { performance } from 'node:perf_hooks';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createWorld, component, event, numericComponent, F32, state, tag } from '@forge-ecs/core';
import { attachDevtools, BRIDGE_KEY } from '@forge-ecs/devtools';
import { root } from './lib.mjs';

const seed = 0x5eed1234;
const count = 100000;
const Position = numericComponent({ x: F32, y: F32 }, { name: 'Position' });
const Payload = component(() => ({ value: 0 }), { name: 'Payload' });
const Rare = tag({ name: 'Rare' });
const Pulse = event({ name: 'Pulse' });
const Simulation = state({ stableId: 'report.simulation', createData: () => ({ ticks: 0 }) });
let serial = 0;
function call(connection, op, worldId, args = {}) {
    const response = connection.request({ v: 1, id: String(++serial), op, worldId, args });
    assert.equal(response.ok, true, response.error?.message);
    return response;
}
function sample(fn, runs = 30, warmup = 5) {
    const times = [];
    let last;
    for (let i = 0; i < runs + warmup; i++) {
        const start = performance.now();
        last = fn(i);
        const elapsed = performance.now() - start;
        if (i >= warmup) times.push(elapsed);
    }
    times.sort((a, b) => a - b);
    return {
        runs,
        warmup,
        meanMs: times.reduce((a, b) => a + b, 0) / runs,
        p95Ms: times[Math.ceil(runs * 0.95) - 1],
        last,
    };
}
function coldImports() {
    const cases = {};
    for (const mode of ['core-only', 'core-then-disabled-devtools-import']) {
        const runs = [];
        for (let i = 0; i < 2; i++) {
            const source = `
                import {performance} from 'node:perf_hooks';
                const start=performance.now();
                await import('@forge-ecs/core');
                const coreMs=performance.now()-start;
                const before=performance.now();
                if (process.argv[1]==='core-then-disabled-devtools-import') await import('@forge-ecs/devtools');
                const importMs=performance.now()-before;
                process.stdout.write(JSON.stringify({coreMs,importMs,bridgePresent:!!globalThis.__FORGE_ECS_DEVTOOLS__}));
            `;
            const child = spawnSync(process.execPath, ['--input-type=module', '-e', source, mode], {
                cwd: root,
                encoding: 'utf8',
                timeout: 15000,
            });
            if (child.status !== 0) throw new Error(child.stderr || String(child.error));
            const result = JSON.parse(child.stdout);
            assert.equal(result.bridgePresent, false);
            runs.push(result);
        }
        cases[mode] = runs;
    }
    return cases;
}
const imports = coldImports();
const memory = { beforeWorld: process.memoryUsage() };
const world = createWorld();
assert.equal(typeof world.scanEntities, 'function', 'Use the local core with native scan support');
assert.equal(typeof world.scanRelations, 'function', 'Use the local core with native relation scans');
assert.equal(typeof world.events.observe, 'function', 'Use the local core with observers');
world.types.component(Position).component(Payload).tag(Rare);
const simulation = world.state.register(Simulation);
world.initialize();
let random = seed;
function nextRandom() {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    return random;
}
const entities = [];
for (let i = 0; i < count; i++) {
    entities.push(
        world
            .newEntity()
            .set(Position, { x: nextRandom() / 4294967296, y: i })
            .set(Payload, { value: i }),
    );
}
memory.dense = process.memoryUsage();
const attach = () =>
    attachDevtools({
        enabled: true,
        worlds: [
            {
                world,
                label: 'report',
                observeCore: true,
                descriptors: [
                    { id: 'position', definition: Position },
                    { id: 'payload', definition: Payload },
                    { id: 'rare', definition: Rare },
                ],
                events: [{ id: 'pulse', definition: Pulse }],
                states: [{ id: 'simulation', definition: Simulation }],
                systems: [{ id: 'step', phase: 'update' }],
            },
        ],
    });
let connection = attach();
let worldId = connection.worldId(world);
assert.ok(worldId);
function snapshots(filter) {
    const response = call(connection, 'listEntities', worldId, { limit: 100, workBudget: 2000, filter });
    assert.ok(response.data.scanned <= 2000);
    assert.ok(response.data.items.length <= 100);
    return {
        scanned: response.data.scanned,
        rows: response.data.items.length,
        bytes: Buffer.byteLength(JSON.stringify(response)),
    };
}
const dense = sample(() => snapshots({ op: 'all', ids: ['position'] }));
for (let i = 0; i < entities.length; i++)
    if (i % 10 !== 0) {
        entities[i].destroy();
        entities[i] = undefined;
    }
memory.sparse = process.memoryUsage();
const sparse = sample(() => snapshots({ op: 'all', ids: ['position'] }));
const sparseNoMatch = sample(() => snapshots({ op: 'all', ids: ['rare'] }));
assert.equal(sparseNoMatch.last.rows, 0);

const iterations = 3000;
function step(i) {
    return i + 1;
}
function gameplay(stepFn, visible = false) {
    const start = performance.now();
    let sum = 0;
    for (let i = 0; i < iterations; i++) {
        sum += stepFn(i, world);
        simulation.set('ticks', i + 1);
        world.sendEvent(Pulse, i);
        world.update(0);
        if (visible && i % 100 === 0) snapshots({ op: 'all', ids: ['position'] });
    }
    assert.equal(sum, (iterations * (iterations + 1)) / 2);
    return performance.now() - start;
}
// Один и тот же разреженный мир используется во всех режимах.
connection.dispose();
assert.equal(globalThis[BRIDGE_KEY], undefined);
const noObserverMs = gameplay(step);
connection = attach();
worldId = connection.worldId(world);
assert.ok(worldId);
const measuredStep = connection.instrumentSystem(worldId, 'step', step);
// Наблюдатели установлены, но leases и запросы панели выключены.
const attachedIdleMs = gameplay(measuredStep);
const attachedVisibleMs = gameplay(measuredStep, true);
for (const stream of ['events', 'state', 'systems']) {
    call(connection, 'setCapture', worldId, { stream, owner: 'report', enabled: true });
}
const fullCaptureMs = gameplay(measuredStep, true);
const captures = call(connection, 'describeCapture', worldId).data;
for (const capture of captures) {
    assert.ok(capture.count <= 1000 && capture.bytes <= 1048576);
    call(connection, 'setCapture', worldId, { stream: capture.stream, owner: 'report', enabled: false });
}
assert.equal(world.events.bufferedEventCount, 0);
connection.dispose();
assert.equal(globalThis[BRIDGE_KEY], undefined);
world.dispose();
memory.afterDispose = process.memoryUsage();
const result = {
    measuredAt: new Date().toISOString(),
    environment: {
        node: process.version,
        platform: platform(),
        release: release(),
        architecture: arch(),
        cpu: cpus()[0]?.model ?? 'unknown',
        logicalCpus: cpus().length,
        totalMemoryBytes: totalmem(),
        freeMemoryBytes: freemem(),
    },
    workload: {
        seed,
        generator: 'LCG32 (1664525, 1013904223)',
        highWaterEntities: count,
        sparseLiveEntities: count / 10,
        sparsePolicy: 'destroy indices not divisible by 10 after dense measurement',
        pageLimit: 100,
        scanLimit: 2000,
        gameplayIterations: iterations,
        visibleSnapshotEvery: 100,
        gameplay: 'one function invocation, state mark, event send and world.update per iteration',
    },
    imports,
    snapshots: { dense, sparse, sparseNoMatch },
    gameplay: {
        noObserverMs,
        attachedIdleMs,
        attachedVisibleMs,
        fullCaptureAndVisibleMs: fullCaptureMs,
        captures,
        gameQueueRetained: 0,
    },
    memory,
    cleanup: { globalBridgeRemoved: true, disposedWorlds: 1 },
    limitations: [
        'Node timings are local wall-clock observations, not Chrome frame time or FPS.',
        'Gameplay modes are sequential single runs; JIT, GC and ordering affect comparisons.',
        'Snapshot timing includes request validation, construction and response size measurement, not UI rendering.',
        'Process memory includes the entire process and allocator behavior; it does not identify retained objects or prove absence of leaks.',
        'Legacy public targets/sources can copy an entire adjacency list; native scanRelations has a visited-edge budget.',
        'Optional native core observers add a branch and storage; zero overhead is not claimed.',
    ],
};
await mkdir(path.join(root, 'reports'), { recursive: true });
await writeFile(path.join(root, 'reports/performance.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
