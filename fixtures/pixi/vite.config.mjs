import { defineConfig } from 'vite';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../../', import.meta.url));
const allowed = [
    root,
    ...['@forge-ecs/core', '@forge-ecs/pixi', '@forge-ecs/pixi-3d', 'pixi.js', '@pixi/3d'].map((n) =>
        realpathSync(path.join(root, 'node_modules', n)),
    ),
];
export default defineConfig({
    root: fileURLToPath(new URL('.', import.meta.url)),
    resolve: {
        dedupe: ['pixi.js', '@pixi/3d', '@forge-ecs/core'],
        alias: [
            {
                find: /^@forge-ecs\/devtools\/protocol$/,
                replacement: path.join(root, 'packages/devtools/src/protocol.ts'),
            },
            {
                find: /^@forge-ecs\/devtools$/,
                replacement: path.join(root, 'packages/devtools/src/index.ts'),
            },
        ],
    },
    optimizeDeps: { exclude: ['@forge-ecs/devtools', '@forge-ecs/devtools/protocol'] },
    server: { host: '127.0.0.1', port: 5176, strictPort: true, fs: { allow: allowed } },
    build: { outDir: '../../dist/pixi-fixture', emptyOutDir: true, target: 'chrome120' },
});
