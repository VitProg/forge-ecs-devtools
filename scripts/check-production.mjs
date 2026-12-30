import assert from 'node:assert/strict';
import { build as esbuild } from 'esbuild';
import { build as viteBuild } from 'vite';
import webpack from 'webpack';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { root, files } from './lib.mjs';

const base = path.join(root, 'dist/compatibility');
await mkdir(base, { recursive: true });
const entry = path.join(base, 'entry.js');
await writeFile(
    entry,
    `if (__FORGE_DEVTOOLS__) { void import('@forge-ecs/devtools').then(m => { globalThis.__adapterProof = m.attachDevtools; }); }\nglobalThis.__productionFixture = true;\n`,
);
await writeFile(
    path.join(base, 'index.html'),
    '<!doctype html><script type="module" src="./entry.js"></script>',
);
const adapter = path.join(root, 'packages/devtools').replaceAll('\\', '/');
const containsAdapter = (value) => String(value).replaceAll('\\', '/').includes('/packages/devtools/');
const reports = [];

async function assertOutput(out, enabled, tool, evidence) {
    const outputs = await files(out, (f) => /\.(js|map)$/.test(f));
    const bridgeText = (await Promise.all(outputs.map((f) => readFile(f, 'utf8')))).some((text) =>
        text.includes('__FORGE_ECS_DEVTOOLS__'),
    );
    assert.equal(
        bridgeText,
        enabled,
        `${tool}: all emitted JS/maps must ${enabled ? 'contain negative-control' : 'exclude'} adapter bridge`,
    );
    assert.equal(
        evidence.some(containsAdapter),
        enabled,
        `${tool}: emitted module graph must prove exclusion`,
    );
    reports.push({
        tool,
        mode: enabled ? 'development-negative-control' : 'production',
        emittedFiles: outputs.length,
        bridgeText,
        adapterModules: evidence.filter(containsAdapter).length,
    });
}
for (const enabled of [false, true]) {
    const out = path.join(base, `esbuild-${enabled}`);
    const result = await esbuild({
        entryPoints: [entry],
        outdir: out,
        bundle: true,
        splitting: true,
        format: 'esm',
        platform: 'browser',
        target: 'chrome120',
        minify: true,
        sourcemap: true,
        metafile: true,
        define: { __FORGE_DEVTOOLS__: String(enabled) },
    });
    const used = Object.values(result.metafile.outputs).flatMap((output) =>
        Object.entries(output.inputs)
            .filter(([, info]) => info.bytesInOutput > 0)
            .map(([name]) => path.resolve(root, name)),
    );
    await assertOutput(out, enabled, 'esbuild', used);
}
for (const enabled of [false, true]) {
    const out = path.join(base, `vite-${enabled}`),
        emitted = [];
    await viteBuild({
        configFile: false,
        root: base,
        base: './',
        logLevel: 'error',
        define: { __FORGE_DEVTOOLS__: String(enabled) },
        build: { outDir: out, emptyOutDir: true, sourcemap: true, target: 'chrome120' },
        plugins: [
            {
                name: 'capture-output-modules',
                generateBundle(_options, bundle) {
                    for (const item of Object.values(bundle))
                        if (item.type === 'chunk') emitted.push(...Object.keys(item.modules));
                },
            },
        ],
    });
    await assertOutput(out, enabled, 'Vite', emitted);
}
for (const enabled of [false, true]) {
    const out = path.join(base, `webpack-${enabled}`);
    const stats = await new Promise((resolve, reject) => {
        const compiler = webpack({
            mode: 'production',
            entry,
            target: ['web', 'es2022'],
            resolve: {
                alias: { '@forge-ecs/devtools$': path.join(root, 'packages/devtools/dist/index.js') },
            },
            output: { path: out, filename: 'main.js', chunkFilename: '[id].js', clean: true },
            devtool: 'source-map',
            plugins: [new webpack.DefinePlugin({ __FORGE_DEVTOOLS__: JSON.stringify(enabled) })],
            optimization: { minimize: true },
        });
        compiler.run((error, result) =>
            compiler.close((closeError) =>
                error || closeError || result.hasErrors()
                    ? reject(error || closeError || new Error(result.toString({ all: false, errors: true })))
                    : resolve(result),
            ),
        );
    });
    const used = [];
    const collect = (modules) => {
        for (const mod of modules ?? []) {
            if (mod.name) used.push(mod.name);
            collect(mod.modules);
        }
    };
    for (const chunk of stats.toJson({ all: false, chunks: true, chunkModules: true, nestedModules: true })
        .chunks ?? [])
        collect(chunk.modules);
    await assertOutput(out, enabled, 'webpack', used);
}
// Test the actual consumer fixture as well as controlled bundler cases.
for (const mode of ['production', 'development']) {
    const out = path.join(base, `actual-fixture-${mode}`),
        emitted = [];
    await viteBuild({
        configFile: path.join(root, 'fixtures/vite-app/vite.config.mjs'),
        mode,
        logLevel: 'error',
        build: { outDir: out, sourcemap: true },
        plugins: [
            {
                name: 'audit-fixture',
                generateBundle(_options, bundle) {
                    for (const item of Object.values(bundle))
                        if (item.type === 'chunk') emitted.push(...Object.keys(item.modules));
                },
            },
        ],
    });
    await assertOutput(out, false, `Vite actual fixture --mode ${mode}`, emitted);
}
await mkdir(path.join(root, 'reports'), { recursive: true });
await writeFile(
    path.join(root, 'reports/production.json'),
    JSON.stringify({ node: process.version, adapter: 'packages/devtools', checks: reports }, null, 2) + '\n',
);
console.log(
    `Production isolation: ${reports.length} output-graph checks passed, including negative controls.`,
);
