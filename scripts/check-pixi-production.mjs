import assert from 'node:assert/strict';
import { build as esbuild } from 'esbuild';
import { build as vite } from 'vite';
import webpack from 'webpack';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { root, files } from './lib.mjs';
const base = path.join(root, 'dist/pixi-production');
await mkdir(base, { recursive: true });
const entry = path.join(base, 'entry.js');
const plugin = path.join(root, 'packages/devtools-pixi/dist/index.js');
await writeFile(
    entry,
    "if (__FORGE_DEVTOOLS__) { void import('@forge-ecs/devtools-pixi').then(m => { globalThis.__pixiProof = m.attachDevtools; }); }\nglobalThis.__productionFixture = true;\n",
);
await writeFile(
    path.join(base, 'index.html'),
    '<!doctype html><script type="module" src="./entry.js"></script>',
);
const reports = [];
async function verify(tool, enabled, out, modules) {
    const outputs = await files(out, (f) => /\.(js|map)$/.test(f));
    const contents = (await Promise.all(outputs.map((f) => readFile(f, 'utf8')))).join('\n');
    const renderer = contents.includes('forge-ecs.render-contexts.v1');
    const bridge = contents.includes('__FORGE_ECS_DEVTOOLS__');
    assert.equal(renderer, enabled, tool + ': renderer code');
    assert.equal(bridge, enabled, tool + ': bridge code');
    const paths = modules.map(String).map((s) => s.replaceAll('\\', '/'));
    assert.equal(
        paths.some((s) => s.includes('/devtools-pixi/dist/')),
        enabled,
        tool + ': module graph',
    );
    assert.ok(
        !paths.some((s) => s.includes('/@pixi/3d/') || s.includes('/pixi.js/')),
        tool + ': no engine runtime imports',
    );
    reports.push({ tool, enabled, outputs: outputs.length });
}
for (const enabled of [false, true]) {
    const out = path.join(base, 'esbuild-' + enabled);
    const result = await esbuild({
        entryPoints: [entry],
        outdir: out,
        bundle: true,
        splitting: true,
        format: 'esm',
        platform: 'browser',
        minify: true,
        sourcemap: true,
        metafile: true,
        alias: { '@forge-ecs/devtools-pixi': plugin },
        define: { __FORGE_DEVTOOLS__: String(enabled) },
    });
    const modules = Object.values(result.metafile.outputs).flatMap((o) =>
        Object.entries(o.inputs)
            .filter(([, v]) => v.bytesInOutput > 0)
            .map(([k]) => path.resolve(root, k)),
    );
    await verify('esbuild', enabled, out, modules);
}
for (const enabled of [false, true]) {
    const out = path.join(base, 'vite-' + enabled),
        modules = [];
    await vite({
        configFile: false,
        root: base,
        base: './',
        logLevel: 'error',
        resolve: { alias: { '@forge-ecs/devtools-pixi': plugin } },
        define: { __FORGE_DEVTOOLS__: String(enabled) },
        build: { outDir: out, emptyOutDir: true, sourcemap: true },
        plugins: [
            {
                name: 'capture',
                generateBundle(_, bundle) {
                    for (const x of Object.values(bundle))
                        if (x.type === 'chunk') modules.push(...Object.keys(x.modules));
                },
            },
        ],
    });
    await verify('Vite', enabled, out, modules);
}
for (const enabled of [false, true]) {
    const out = path.join(base, 'webpack-' + enabled);
    const stats = await new Promise((resolve, reject) => {
        const c = webpack({
            mode: 'production',
            entry,
            target: ['web', 'es2022'],
            devtool: 'source-map',
            resolve: {
                alias: {
                    '@forge-ecs/devtools-pixi$': plugin,
                    '@forge-ecs/devtools$': path.join(root, 'packages/devtools/dist/index.js'),
                },
            },
            plugins: [new webpack.DefinePlugin({ __FORGE_DEVTOOLS__: JSON.stringify(enabled) })],
            output: { path: out, filename: 'main.js', chunkFilename: '[id].js', clean: true },
        });
        c.run((e, r) =>
            c.close((ce) =>
                e || ce || r.hasErrors()
                    ? reject(e || ce || Error(r.toString({ errors: true })))
                    : resolve(r),
            ),
        );
    });
    const modules = [];
    const collect = (ms) => {
        for (const m of ms || []) {
            if (m.name) modules.push(m.name);
            collect(m.modules);
        }
    };
    for (const c of stats.toJson({ all: false, chunks: true, chunkModules: true, nestedModules: true })
        .chunks || [])
        collect(c.modules);
    await verify('webpack', enabled, out, modules);
}
await mkdir(path.join(root, 'reports'), { recursive: true });
await writeFile(path.join(root, 'reports/pixi-production.json'), JSON.stringify(reports, null, 2) + '\n');
console.log('Pixi production matrix passed:', reports.length);
