import { spawnSync } from 'node:child_process';
import { readdir, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
export const root = fileURLToPath(new URL('../', import.meta.url));
export function run(command, args, options = {}) {
    const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`${path.basename(command)} exited ${result.status}`);
}
export function npm(args, options = {}) {
    const cli =
        process.env.npm_execpath ||
        path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
    return run(process.execPath, [cli, ...args], options);
}
export async function files(dir, predicate = () => true) {
    const result = [];
    try {
        for (const entry of await readdir(dir, { withFileTypes: true })) {
            const target = path.join(dir, entry.name);
            if (entry.isDirectory()) result.push(...(await files(target, predicate)));
            else if (predicate(target)) result.push(target);
        }
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
    return result;
}
export async function outputDir(name) {
    const result = path.join(root, 'dist', name);
    await mkdir(result, { recursive: true });
    return result;
}
