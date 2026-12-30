import { realpath, readFile } from 'node:fs/promises';
import path from 'node:path';
import { npm, root } from './lib.mjs';
const target = await realpath(process.argv[2] || path.resolve(root, '../forge-ecs'));
const manifest = JSON.parse(await readFile(path.join(target, 'package.json'), 'utf8'));
if (manifest.name !== '@forge-ecs/core') throw new Error('Expected the ForgeECS core checkout');
npm([
    'install',
    '--no-save',
    '--package-lock=false',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    '--install-links=false',
    target,
]);
console.log(`Linked core ${manifest.version}; run its build after changing source.`);
