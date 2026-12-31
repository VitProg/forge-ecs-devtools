import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
import { root, files } from './lib.mjs';
const zip = await readFile(path.join(root, 'dist/forge-ecs-devtools-chrome.zip'));
const entries = new Map();
let offset = 0;
while (zip.readUInt32LE(offset) === 0x04034b50) {
    const method = zip.readUInt16LE(offset + 8),
        size = zip.readUInt32LE(offset + 18);
    const nameSize = zip.readUInt16LE(offset + 26),
        extra = zip.readUInt16LE(offset + 28);
    assert.equal(method, 0, 'Expected stored ZIP entries');
    const name = zip.subarray(offset + 30, offset + 30 + nameSize).toString('utf8');
    assert.ok(!name.includes('..') && !name.startsWith('/'), 'Unsafe ZIP path');
    const start = offset + 30 + nameSize + extra;
    entries.set(name, zip.subarray(start, start + size));
    offset = start + size;
}
assert.equal(zip.readUInt32LE(offset), 0x02014b50);
const base = path.join(root, 'dist/chrome');
const built = await files(base);
assert.equal(entries.size, built.length, 'ZIP file count');
for (const file of built) {
    const name = path.relative(base, file).replaceAll('\\', '/');
    assert.deepEqual(entries.get(name), await readFile(file), 'ZIP entry ' + name);
}
const manifest = JSON.parse(entries.get('manifest.json').toString('utf8'));
const adapter = JSON.parse(await readFile(path.join(root, 'packages/devtools/package.json'), 'utf8'));
assert.equal(manifest.version, adapter.version, 'Extension and adapter protocol release versions');
assert.ok(entries.has(manifest.devtools_page));
for (const name of Object.values(manifest.icons)) assert.ok(entries.has(name), 'Missing icon ' + name);
assert.ok(entries.has('panel.html'));
const sha256 = createHash('sha256').update(zip).digest('hex');
await mkdir(path.join(root, 'reports'), { recursive: true });
await writeFile(
    path.join(root, 'reports/pixi-extension.json'),
    JSON.stringify({ version: manifest.version, files: entries.size, sha256 }, null, 2) + '\n',
);
console.log('Extension ZIP verified:', entries.size, 'files');
