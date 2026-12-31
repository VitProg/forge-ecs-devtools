import { access, mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { root, npm } from './lib.mjs';

const out = path.join(root, 'dist/tarballs');
await mkdir(out, { recursive: true });
const packages = [
    path.join(root, 'packages/devtools'),
    path.join(root, 'packages/devtools-pixi'),
    ...(await Promise.all(
        ['@forge-ecs/core', '@forge-ecs/pixi', '@forge-ecs/pixi-3d'].map((n) =>
            realpath(path.join(root, 'node_modules', n)),
        ),
    )),
];
// Validate cold integration outputs before packing. A stale 3D build can retain a removed 2D dependency.
for (const name of ['@forge-ecs/pixi', '@forge-ecs/pixi-3d']) {
    const dir = await realpath(path.join(root, 'node_modules', name));
    const js = await readFile(path.join(dir, 'dist/src/render-context.js'), 'utf8');
    assert.ok(js.includes('render-contexts.v1'), name + ': rebuild rendering integration');
    if (name.endsWith('3d'))
        assert.ok(!js.includes('@forge-ecs/pixi'), 'Rebuild 3D integration without a 2D dependency');
}
const artifacts = new Map(),
    checksums = {};
for (const dir of packages) {
    const m = JSON.parse(await readFile(path.join(dir, 'package.json'), 'utf8'));
    if (m.name === '@forge-ecs/pixi' || m.name === '@forge-ecs/pixi-3d') {
        // pnpm converts workspace dependencies to published version ranges when packing.
        const result = spawnSync('corepack', ['pnpm', 'pack', '--pack-destination', process.platform === 'win32' ? '"' + out + '"' : out], {
            cwd: dir, stdio: 'inherit', shell: process.platform === 'win32',
        });
        if (result.error || result.status !== 0) throw result.error || Error('pnpm pack failed');
    } else npm(['pack', dir, '--pack-destination', out, '--ignore-scripts', '--silent']);
    const file = path.join(out, m.name.replace(/^@/, '').replaceAll('/', '-') + '-' + m.version + '.tgz');
    artifacts.set(m.name, file);
    checksums[path.basename(file)] = createHash('sha256')
        .update(await readFile(file))
        .digest('hex');
}
for (const mode of ['none', '2d', '3d', 'both']) {
    const names = ['@forge-ecs/core', '@forge-ecs/devtools', '@forge-ecs/devtools-pixi'];
    if (mode === '2d' || mode === 'both') names.push('@forge-ecs/pixi', 'pixi.js');
    if (mode === '3d' || mode === 'both') {
        if (!names.includes('pixi.js')) names.push('pixi.js');
        // The 3D adapter shares the 2D package's pointer gesture helper.
        if (!names.includes('@forge-ecs/pixi')) names.push('@forge-ecs/pixi');
        names.push('@forge-ecs/pixi-3d', '@pixi/3d');
    }
    const dir = await mkdtemp(path.join(os.tmpdir(), 'forge-pixi-consumer-' + mode + '-'));
    const dependencies = Object.fromEntries(
        names.map((n) => [
            n,
            artifacts.has(n)
                ? 'file:' + artifacts.get(n).replaceAll('\\', '/')
                : n === 'pixi.js'
                  ? '8.24.0'
                  : '0.2.1',
        ]),
    );
    await writeFile(
        path.join(dir, 'package.json'),
        JSON.stringify({ private: true, type: 'module', dependencies }, null, 2),
    );
    // Optional peers are installed explicitly in each scenario.
    npm(['install', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: dir });
    const code = [
        "import assert from 'node:assert/strict';",
        "import { attachDevtools } from '@forge-ecs/devtools-pixi';",
        "import '@forge-ecs/devtools-pixi/protocol';",
        "import '@forge-ecs/devtools-pixi/pixi';",
        "import '@forge-ecs/devtools-pixi/pixi-3d';",
        ...(mode === '2d' || mode === 'both' ? ["import '@forge-ecs/pixi';"] : []),
        ...(mode === '3d' || mode === 'both' ? ["import '@forge-ecs/pixi-3d';"] : []),
        "assert.equal(typeof attachDevtools,'function');",
        'assert.equal(globalThis.__FORGE_ECS_DEVTOOLS__,undefined);',
        ...(!names.includes('@forge-ecs/pixi-3d')
            ? ["assert.throws(()=>import.meta.resolve('@forge-ecs/pixi-3d'));"]
            : []),
        ...(!names.includes('@pixi/3d') ? ["assert.throws(()=>import.meta.resolve('@pixi/3d'));"] : []),
    ].join('\n');
    await writeFile(path.join(dir, 'consumer.mjs'), code);
    execFileSync(process.execPath, ['consumer.mjs'], { cwd: dir, stdio: 'inherit' });
    const installedPlugin = path.join(dir, 'node_modules/@forge-ecs/devtools-pixi');
    for (const name of ['README.md', 'README.ru.md', 'README.es.md']) {
        const markdown = await readFile(path.join(installedPlugin, name), 'utf8');
        for (const match of markdown.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
            const link = match[1].split('#')[0];
            if (!link || /^(https?:|mailto:)/.test(link)) continue;
            await access(path.resolve(installedPlugin, link));
        }
    }

    const entry = path.join(dir, 'bundle.mjs');
    const imports = ["import {attachDevtools} from '@forge-ecs/devtools-pixi';"];
    if (mode === '2d' || mode === 'both')
        imports.push(
            "import {createPixiFeature} from '@forge-ecs/pixi';",
            "import {Application} from 'pixi.js';",
            'globalThis.two = [createPixiFeature, Application];',
        );
    if (mode === '3d' || mode === 'both')
        imports.push(
            "import {createPixi3DFeature} from '@forge-ecs/pixi-3d';",
            "import {View3D} from '@pixi/3d';",
            'globalThis.three = [createPixi3DFeature, View3D];',
        );
    imports.push('globalThis.attach = attachDevtools;');
    await writeFile(entry, imports.join('\n'));
    const bundle = await build({
        entryPoints: [entry],
        bundle: true,
        platform: 'browser',
        format: 'esm',
        write: false,
        metafile: true,
    });
    const modules = Object.keys(bundle.metafile.inputs).map((s) => s.replaceAll('\\', '/'));
    if (mode === '2d' || mode === 'none')
        assert.ok(
            !modules.some((s) => s.includes('/@pixi/3d/') || s.includes('/@forge-ecs/pixi-3d/')),
            mode + ': unexpected 3D',
        );
    if (mode === 'none')
        assert.ok(
            !modules.some((s) => s.includes('/@forge-ecs/pixi/')),
            mode + ': unexpected 2D integration',
        );
    if (mode === '3d') {
        assert.ok(modules.some((s) => s.includes('/@forge-ecs/pixi/') && s.includes('pointer-selection')),
            '3d: shared pointer selection helper missing');
        assert.ok(!modules.some((s) => s.includes('/@forge-ecs/pixi/dist/src/index.js')),
            '3d: unexpected 2D rendering integration entry');
    }
}
await mkdir(path.join(root, 'reports'), { recursive: true });
await writeFile(
    path.join(root, 'reports/pixi-pack.json'),
    JSON.stringify({ consumers: ['none', '2d', '3d', 'both'], sha256: checksums }, null, 2) + '\n',
);
console.log('Packed Pixi consumer matrix passed.');
