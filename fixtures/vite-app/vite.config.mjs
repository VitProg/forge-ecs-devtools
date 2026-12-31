import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const coreRoot = path.resolve(path.dirname(fileURLToPath(import.meta.resolve('@forge-ecs/core'))), '../..');
export default defineConfig({
    root: fileURLToPath(new URL('.', import.meta.url)),
    server: {
        host: '127.0.0.1',
        port: 5173,
        strictPort: true,
        fs: { allow: [fileURLToPath(new URL('../../', import.meta.url)), coreRoot] },
    },
    build: {
        target: 'chrome120',
        outDir: '../../dist/fixture',
        emptyOutDir: true,
        rolldownOptions: {
            input: {
                index: fileURLToPath(new URL('./index.html', import.meta.url)),
                auto: fileURLToPath(new URL('./auto.html', import.meta.url)),
            },
        },
    },
});
