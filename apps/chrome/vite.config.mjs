import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
export default defineConfig({
    root: fileURLToPath(new URL('.', import.meta.url)),
    base: './',
    server: { host: '127.0.0.1' },
    build: {
        target: 'chrome120',
        outDir: '../../dist/chrome',
        emptyOutDir: true,
        rolldownOptions: {
            input: {
                devtools: fileURLToPath(new URL('devtools.html', import.meta.url)),
                panel: fileURLToPath(new URL('panel.html', import.meta.url)),
            },
        },
    },
});
