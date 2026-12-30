import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { root, files } from './lib.mjs';
const base = path.join(root, 'dist/chrome');
const entries = await files(base);
if (!entries.some((file) => file.endsWith('manifest.json'))) throw new Error('Build the extension first');
const table = Array.from({ length: 256 }, (_, value) => {
    let crc = value;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    return crc >>> 0;
});
function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}
const locals = [],
    central = [];
let offset = 0;
for (const file of entries) {
    const name = Buffer.from(path.relative(base, file).replaceAll('\\', '/'));
    const data = await readFile(file),
        crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50);
    header.writeUInt16LE(20, 4);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50);
    record.writeUInt16LE(20, 4);
    record.writeUInt16LE(20, 6);
    record.writeUInt32LE(crc, 16);
    record.writeUInt32LE(data.length, 20);
    record.writeUInt32LE(data.length, 24);
    record.writeUInt16LE(name.length, 28);
    record.writeUInt32LE(offset, 42);
    locals.push(header, name, data);
    central.push(record, name);
    offset += header.length + name.length + data.length;
}
const directory = Buffer.concat(central),
    end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50);
end.writeUInt16LE(entries.length, 8);
end.writeUInt16LE(entries.length, 10);
end.writeUInt32LE(directory.length, 12);
end.writeUInt32LE(offset, 16);
await mkdir(path.join(root, 'dist'), { recursive: true });
await writeFile(
    path.join(root, 'dist/forge-ecs-devtools-chrome.zip'),
    Buffer.concat([...locals, directory, end]),
);
console.log(`Packaged ${entries.length} files in dist/forge-ecs-devtools-chrome.zip`);
