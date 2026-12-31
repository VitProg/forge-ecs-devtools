import { realpath, readFile, mkdir, symlink, lstat } from 'node:fs/promises';
import path from 'node:path';
import { root } from './lib.mjs';

const source = await realpath(process.argv[2] || path.resolve(root, '../forge-ecs'));
const readManifest = async (dir) => JSON.parse(await readFile(path.join(dir, 'package.json'), 'utf8'));
if ((await readManifest(source)).name !== '@forge-ecs/core') throw Error('Expected ForgeECS source checkout');
async function findPackage(name, start) {
    for (let dir = start; ; dir = path.dirname(dir)) {
        const candidate = path.join(dir, 'node_modules', name);
        try {
            return await realpath(candidate);
        } catch (e) {
            if (e.code !== 'ENOENT') throw e;
        }
        if (dir === path.dirname(dir)) throw Error('Cannot resolve ' + name + ' from ' + start);
    }
}
const core = await findPackage('@forge-ecs/core', root);
for (const name of ['pixi', 'pixi-3d']) {
    const dir = path.join(source, 'packages', name);
    if ((await readManifest(dir)).name !== '@forge-ecs/' + name) throw Error('Invalid integration package');
    if ((await findPackage('@forge-ecs/core', dir)) !== core)
        throw Error(
            'Different core identity for ' + name + '. Link the same core in the integration checkout first.',
        );
}
async function link(name, destination) {
    const target = await realpath(destination);
    const linkPath = path.join(root, 'node_modules', name);
    await mkdir(path.dirname(linkPath), { recursive: true });
    try {
        await lstat(linkPath);
        if ((await realpath(linkPath)) !== target) throw Error('Conflicting dependency: ' + name);
        return;
    } catch (e) {
        if (e.code !== 'ENOENT') throw e;
    }
    await symlink(target, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
}
for (const name of ['pixi', 'pixi-3d']) await link('@forge-ecs/' + name, path.join(source, 'packages', name));
await link('pixi.js', await findPackage('pixi.js', path.join(source, 'packages/pixi')));
await link('@pixi/3d', await findPackage('@pixi/3d', path.join(source, 'packages/pixi-3d')));
console.log('Linked rendering integration and engine types with matching core identity.');
