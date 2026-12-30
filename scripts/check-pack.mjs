import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile, realpath } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { root, npm } from './lib.mjs';
const out = path.join(root, 'dist/tarballs');
await mkdir(out, { recursive: true });
npm([
    'pack',
    '--workspace',
    '@forge-ecs/devtools',
    '--pack-destination',
    out,
    '--ignore-scripts',
    '--silent',
]);
const manifest = JSON.parse(await readFile(path.join(root, 'packages/devtools/package.json'), 'utf8'));
const tarball = path.join(out, `forge-ecs-devtools-${manifest.version}.tgz`);
const consumer = await mkdtemp(path.join(root, 'dist/packed-consumer-'));
const corePath = (await realpath(path.join(root, 'node_modules/@forge-ecs/core'))).replaceAll('\\', '/');
const coreManifest = JSON.parse(await readFile(path.join(corePath, 'package.json'), 'utf8'));
npm(['pack', corePath, '--pack-destination', out, '--ignore-scripts', '--silent']);
const coreTarball = path.join(out, `forge-ecs-core-${coreManifest.version}.tgz`);
await writeFile(
    path.join(consumer, 'package.json'),
    JSON.stringify(
        {
            private: true,
            type: 'module',
            dependencies: {
                '@forge-ecs/core': 'file:' + coreTarball.replaceAll('\\', '/'),
                '@forge-ecs/devtools': 'file:' + tarball.replaceAll('\\', '/'),
            },
        },
        null,
        2,
    ),
);
npm(['install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: consumer });
await writeFile(
    path.join(consumer, 'consumer.mjs'),
    `import assert from 'node:assert/strict';\nimport {attachDevtools} from '@forge-ecs/devtools';\nimport {BRIDGE_KEY} from '@forge-ecs/devtools/protocol';\nassert.equal(globalThis[BRIDGE_KEY],undefined);\nassert.equal(typeof attachDevtools,'function');\nconsole.log('Packed ESM consumer and pure protocol import passed');\n`,
);
execFileSync(process.execPath, ['consumer.mjs'], { cwd: consumer, stdio: 'inherit' });
await writeFile(
    path.join(consumer, 'consumer.ts'),
    `import {attachDevtools, type AttachOptions} from '@forge-ecs/devtools';\nimport {type Request} from '@forge-ecs/devtools/protocol';\nconst options: AttachOptions = {enabled: false, worlds: []};\nconst request: Request = {v: 1, id: 'cold', op: 'handshake'};\nvoid attachDevtools(options);\nvoid request;\n`,
);
execFileSync(
    process.execPath,
    [
        path.join(root, 'node_modules/typescript/bin/tsc'),
        '--ignoreConfig',
        '--noEmit',
        '--strict',
        '--skipLibCheck',
        '--target',
        'es2022',
        '--module',
        'nodenext',
        '--moduleResolution',
        'nodenext',
        'consumer.ts',
    ],
    { cwd: consumer, stdio: 'inherit' },
);
assert.ok(manifest.exports['./protocol']);
const protocol = await readFile(path.join(root, 'packages/devtools/dist/protocol.js'), 'utf8');
assert.ok(!protocol.includes('@forge-ecs/core'), 'Pure protocol cannot import core');
await mkdir(path.join(root, 'reports'), { recursive: true });
await writeFile(
    path.join(root, 'reports/pack.json'),
    JSON.stringify(
        { tarball: path.relative(root, tarball), consumer: 'passed', protocolIndependent: true },
        null,
        2,
    ) + '\n',
);
