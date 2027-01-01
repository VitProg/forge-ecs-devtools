import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { read, write, run, bump, accepts, packages, localDirectory } from './lib.mjs';

export function prepare(root, config, selection, from) {
    if (run('git', ['status', '--porcelain'], { cwd: root })) {
        throw Error('Commit or preserve local changes before preparing a release');
    }

    const source = run('git', ['rev-parse', 'HEAD'], { cwd: root });
    const catalog = packages(root);
    const selected = new Map();

    for (const spec of selection.split(',')) {
        const [alias, requested] = spec.split('=');
        const item = catalog.find(({ manifest }) => {
            return (
                manifest.name === alias ||
                manifest.name.split('/')
                    .pop() === alias
            );
        });

        if (!item) {
            throw Error('Unknown package: ' + alias);
        }

        const version = requested || bump(item.manifest.version);

        if (
            !/^\d+\.\d+\.\d+$/u.test(version) ||
            version.split('.')
                .reduce((n, part, index) => {
                    return (
                        n ||
                        Math.sign(
                            Number(part) -
                                Number(item.manifest.version.split('.')[index]),
                        )
                    );
                }, 0) <= 0
        ) {
            throw Error('Choose a new stable version');
        }

        selected.set(item.manifest.name, { ...item, version });
    }

    // Include dependents whose published ranges would reject the requested versions.
    let changed = true;

    while (changed) {
        changed = false;

        for (const item of catalog) {
            for (const section of [
                'dependencies',
                'peerDependencies',
                'optionalDependencies',
            ]) {
                for (const [name, range] of Object.entries(
                    item.manifest[section] || {},
                )) {
                    const dependency = selected.get(name);

                    if (
                        dependency &&
                        !accepts(range, dependency.version) &&
                        !selected.has(item.manifest.name)
                    ) {
                        selected.set(item.manifest.name, {
                            ...item,
                            version: bump(item.manifest.version),
                        });
                        changed = true;
                    }
                }
            }
        }
    }

    const destination = path.join(
        localDirectory(root, config.repository),
        source.slice(0, 12),
    );

    mkdirSync(destination, { recursive: true });
    const planFile = path.join(destination, 'release.json');

    if (existsSync(planFile)) {
        throw Error('Draft already exists; edit it instead: ' + planFile);
    }

    const items = [];

    for (const item of selected.values()) {
        const name = item.manifest.name;
        const alias = name.split('/')
            .pop();
        const tagPrefix = config.tags?.[alias] || alias + '-v';
        const tag = tagPrefix + item.manifest.version;
        let baseline = from;

        if (!baseline) {
            try {
                baseline = run('git', ['rev-parse', '--verify', tag + '^{commit}'], {
                    cwd: root,
                });
            } catch {
                const metadata = JSON.parse(
                    run(
                        'npm',
                        ['view', name + '@' + item.manifest.version, 'gitHead', '--json'],
                        { cwd: root, timeout: 30000 },
                    ) || 'null',
                );

                if (typeof metadata !== 'string') {
                    throw Error(
                        'No baseline for ' + name + '; supply --from=<commit/tag>',
                    );
                }

                baseline = metadata;
            }
        }

        run('git', ['merge-base', '--is-ancestor', baseline, source], { cwd: root });
        const commits = run(
            'git',
            ['log', '--format=- %s (%h)', baseline + '..' + source, '--', item.dir],
            { cwd: root },
        );
        const noteFiles = {};

        for (const language of ['en', 'ru', 'es']) {
            const filename = alias + '.' + language + '.md';

            // Deliberately pending: raw commits are evidence, not an edited or translated changelog.
            writeFileSync(
                path.join(destination, filename),
                '# EDIT BEFORE RELEASE\n\n' +
                    (commits ||
                        '- No commits found for this path; explain the dependency-only release.') +
                    '\n',
            );
            noteFiles[language] = filename;
        }

        items.push({
            name,
            dir: item.dir,
            previous: item.manifest.version,
            version: item.version,
            tag: tagPrefix + item.version,
            baseline,
            notes: noteFiles,
        });
    }

    write(planFile, {
        schema: 1,
        repository: config.repository,
        source,
        branch: run('git', ['branch', '--show-current'], { cwd: root }),
        reviewed: false,
        packages: items,
    });

    return planFile;
}

export function loadPlan(file, root, config) {
    const plan = read(file);

    if (plan.schema !== 1 || plan.repository !== config.repository || !plan.reviewed) {
        throw Error('An edited, reviewed release draft is required');
    }

    if (!Array.isArray(plan.packages) || !plan.packages.length) {
        throw Error('No packages selected');
    }

    const catalog = packages(root);

    for (const item of plan.packages) {
        const actual = catalog.find((entry) => {
            return entry.manifest.name === item.name && entry.dir === item.dir;
        });

        if (!actual || !/^\d+\.\d+\.\d+$/u.test(item.version)) {
            throw Error('Invalid release entry');
        }

        if (
            item.tag !==
            (config.tags?.[
                item.name.split('/')
                    .pop()
            ] ||
                item.name.split('/')
                    .pop() + '-v') +
                item.version
        ) {
            throw Error('Tag does not match package version');
        }

        item.manifest = actual.manifest;
        item.text = {};

        for (const language of ['en', 'ru', 'es']) {
            const filename = path.resolve(path.dirname(file), item.notes[language]);

            if (path.dirname(filename) !== path.dirname(path.resolve(file))) {
                throw Error('Notes must stay beside the local draft');
            }

            const content = readFileSync(filename, 'utf8')
                .trim();

            if (!content || content.includes('EDIT BEFORE RELEASE')) {
                throw Error('Edit every language before release');
            }

            item.text[language] = content;
        }
    }

    return plan;
}
