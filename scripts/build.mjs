import { build as bundle } from 'esbuild';
import { build as viteBuild } from 'vite';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { root, run, files } from './lib.mjs';
await bundle({
    entryPoints: { index: 'packages/devtools/src/index.ts', protocol: 'packages/devtools/src/protocol.ts' },
    outdir: 'packages/devtools/dist',
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    external: ['@forge-ecs/core'],
    sourcemap: true,
    absWorkingDir: root,
});
run(process.execPath, [
    path.join(root, 'node_modules/typescript/bin/tsc'),
    '-p',
    'packages/devtools/tsconfig.build.json',
]);
run(process.execPath, [
    path.join(root, 'node_modules/typescript/bin/tsc'),
    '-p', 'packages/devtools-pixi/tsconfig.build.json',
]);
await viteBuild({ configFile: path.join(root, 'apps/chrome/vite.config.mjs') });
await copyFile(path.join(root, 'apps/chrome/manifest.json'), path.join(root, 'dist/chrome/manifest.json'));
await viteBuild({ configFile: path.join(root, 'fixtures/vite-app/vite.config.mjs') });
await mkdir(path.join(root, 'reports'), { recursive: true });
await writeFile(
    path.join(root, 'reports/build.json'),
    JSON.stringify(
        {
            node: process.version,
            extensionFiles: (await files(path.join(root, 'dist/chrome'))).map((f) => path.relative(root, f)),
            createdAt: new Date().toISOString(),
        },
        null,
        2,
    ) + '\n',
);
