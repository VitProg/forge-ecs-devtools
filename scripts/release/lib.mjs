import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';

export const read = (file) => {
    return JSON.parse(readFileSync(file, 'utf8'));
};
export const write = (file, value) => {
    return writeFileSync(file, JSON.stringify(value, null, 4) + '\n');
};
export function run(command, args = [], options = {}) {
    // Windows command shims require cmd; reject metacharacters rather than interpolating them.
    if (
        process.platform === 'win32' &&
        ['npm', 'npx', 'pnpm', 'corepack', 'gh'].includes(command)
    ) {
        let resolved;

        try {
            resolved = execute('where.exe', [command + '.cmd'], {
                ...options,
                stdio: 'pipe',
            })
                .split(/\r?\n/u)[0];
        } catch (error) {
            if (command === 'gh') {
                return execute(command, args, options);
            }

            throw error;
        }

        const parts = [resolved, ...args];

        if (
            parts.some((part) => {
                return /["%!\r\n&|<>^]/u.test(part);
            })
        ) {
            throw Error('Unsupported shell metacharacter');
        }

        return execute(
            parts
                .map((part) => {
                    return '"' + part + '"';
                })
                .join(' '),
            [],
            { ...options, shell: true },
        );
    }

    return execute(command, args, options);
}
function execute(command, args, options) {
    const result = spawnSync(command, args, {
        encoding: 'utf8',
        timeout: 1200000,
        ...options,
    });

    if (result.error || result.status !== 0) {
        const error = Error(
            result.stderr || result.error?.message || 'Command failed: ' + command,
        );

        error.output = (result.stdout || '') + (result.stderr || '');

        throw error;
    }

    return (result.stdout || '').trim();
}
export function bump(version) {
    if (!/^\d+\.\d+\.\d+$/u.test(version)) {
        throw Error('Only stable versions are supported');
    }

    const parts = version.split('.')
        .map(Number);

    parts[2]++;

    return parts.join('.');
}
export function accepts(range, version) {
    const normalized = range.replace(/^workspace:/u, '');

    if (['*', '^', '~'].includes(normalized)) {
        return true;
    }

    if (normalized === version) {
        return true;
    }

    const match = /^([~^])(\d+)\.(\d+)\.(\d+)$/u.exec(normalized);

    if (!match) {
        return false;
    }

    const old = match.slice(2)
        .map(Number);
    const next = version.split('.')
        .map(Number);
    const greater =
        next[0] > old[0] ||
        (next[0] === old[0] &&
            (next[1] > old[1] || (next[1] === old[1] && next[2] >= old[2])));

    return (
        greater &&
        next[0] === old[0] &&
        (match[1] === '~' || old[0] === 0 ? next[1] === old[1] : true) &&
        (match[1] !== '^' || old[0] !== 0 || old[1] !== 0 || next[2] === old[2])
    );
}
export function packages(root) {
    const dirs = [
        '.',
        ...(existsSync(path.join(root, 'packages'))
            ? readdirSync(path.join(root, 'packages'))
                  .map((name) => {
                      return 'packages/' + name;
                  })
            : []),
        'examples',
    ];

    return (
        dirs
            .filter((dir) => {
                return existsSync(path.join(root, dir, 'package.json'));
            })
            .map((dir) => {
                return { dir, manifest: read(path.join(root, dir, 'package.json')) };
            })
            .filter((item) => {
                return !item.manifest.private;
            })
    );
}
export function order(items) {
    const result = [];
    const pending = [...items];
    const names = new Set(
        items.map((item) => {
            return item.name;
        }),
    );

    while (pending.length) {
        const index = pending.findIndex((item) => {
            return (
                Object.keys({
                    ...item.manifest.dependencies,
                    ...item.manifest.peerDependencies,
                })
                    .every((name) => {
                        return (
                            !names.has(name) ||
                            result.some((done) => {
                                return done.name === name;
                            })
                        );
                    })
            );
        });

        if (index < 0) {
            throw Error('Release dependency cycle');
        }

        result.push(...pending.splice(index, 1));
    }

    return result;
}
export function localDirectory(root, repository) {
    const directory = path.resolve(root, '..', '__local', repository, 'releases');

    mkdirSync(directory, { recursive: true });

    return directory;
}
