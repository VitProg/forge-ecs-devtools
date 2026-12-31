import { build } from 'esbuild';
import path from 'node:path';
import { root, files, run, outputDir } from './lib.mjs';
const candidates = (
    await Promise.all(
        ['packages/devtools/test', 'packages/devtools-pixi/test', 'apps/chrome/test', 'test/integration'].map((dir) =>
            files(path.join(root, dir), (file) => /\.test\.(ts|mjs)$/.test(file)),
        ),
    )
).flat();
if (!candidates.length) throw new Error('No tests found');
const out = await outputDir('tests');
const entries = Object.fromEntries(
    candidates.map((file) => [path.relative(root, file).replace(/\.test\.(ts|mjs)$/, '.test'), file]),
);
await build({
    entryPoints: entries,
    outdir: out,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    packages: 'external',
    sourcemap: 'inline',
});
run(process.execPath, [
    '--test',
    '--test-concurrency=1',
    ...Object.keys(entries).map((name) => path.join(out, name + '.js')),
]);
