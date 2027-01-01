import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { read, write, run, accepts, packages, order } from './lib.mjs';
import { loadPlan } from './prepare.mjs';

export function publish(root, config, file, dryRun = false) {
    const plan = loadPlan(file, root, config);
    const fingerprint = createHash('sha256')
        .update(
            JSON.stringify({
                ...plan,
                packages: plan.packages.map(({ manifest, ...item }) => {
                    return item;
                }),
            }),
        )
        .digest('hex');
    const stateFile = path.join(path.dirname(file), 'publish-state.json');
    const state = existsSync(stateFile)
        ? read(stateFile)
        : { fingerprint, phase: 'new', published: [], releases: [] };

    if (state.fingerprint !== fingerprint) {
        throw Error('Draft changed after publication started; use the original draft');
    }

    const ordered = order(plan.packages);

    if (dryRun) {
        return JSON.stringify(
            {
                source: plan.source,
                branch: config.branch,
                packages: ordered.map(({ name, version, tag }) => {
                    return { name, version, tag };
                }),
                checks: config.checks,
            },
            null,
            2,
        );
    }

    const save = () => {
        return write(stateFile, state);
    };
    const git = (...args) => {
        return run('git', args, { cwd: root });
    };

    if (state.phase === 'new') {
        if (git('status', '--porcelain')) {
            throw Error('Working tree must be clean');
        }

        if (git('rev-parse', 'HEAD') !== plan.source) {
            throw Error('Branch changed since draft preparation; regenerate the draft');
        }

        git('fetch', 'origin', config.branch);
        git('merge-base', '--is-ancestor', 'origin/' + config.branch, plan.source);

        for (const item of plan.packages) {
            if (item.manifest.version !== item.previous) {
                throw Error('Manifest changed since preparation');
            }

            // Fail before edits if a version is already present or registry access is unavailable.
            if (registryVersion(item.name, item.version, root)) {
                throw Error(
                    'Version already published: ' + item.name + '@' + item.version,
                );
            }

            try {
                git('rev-parse', '--verify', 'refs/tags/' + item.tag);

                throw Error('Tag already exists: ' + item.tag);
            } catch (error) {
                if (error.message.startsWith('Tag already exists')) {
                    throw error;
                }
            }
        }

        state.phase = 'apply';
        save();
    }

    if (state.phase === 'apply') {
        if (git('rev-parse', 'HEAD') !== plan.source) {
            throw Error('HEAD changed before release commit');
        }

        const changedFiles = new Set([config.lockfile]);
        const versions = new Map(
            plan.packages.map((item) => {
                return [item.name, item.version];
            }),
        );

        for (const entry of packages(root)) {
            const manifestFile = entry.dir + '/package.json';
            const next = entry.manifest;
            const target = versions.get(next.name);
            let modified = false;

            if (target) {
                next.version = target;
                modified = true;
            }

            for (const section of [
                'dependencies',
                'peerDependencies',
                'optionalDependencies',
                'devDependencies',
            ]) {
                for (const [name, range] of Object.entries(next[section] || {})) {
                    const version = versions.get(name);

                    if (version && !accepts(range, version)) {
                        next[section][name] =
                            (range.startsWith('workspace:') ? 'workspace:' : '') +
                            '^' +
                            version;
                        modified = true;
                    }
                }
            }

            if (modified) {
                write(path.join(root, manifestFile), next);
                changedFiles.add(manifestFile);
            }
        }

        for (const item of plan.packages) {
            for (const mirror of config.mirrors?.[
                item.name.split('/')
                    .pop()
            ] || []) {
                const target = path.join(root, mirror);
                const value = read(target);

                value.version = item.version;
                write(target, value);
                changedFiles.add(mirror);
            }

            for (const language of ['en', 'ru', 'es']) {
                const relative = path.posix.join(
                    item.dir,
                    language === 'en' ? 'CHANGELOG.md' : 'CHANGELOG.' + language + '.md',
                );
                const target = path.join(root, relative);
                const old = existsSync(target)
                    ? readFileSync(target, 'utf8')
                    : '# Changelog\n';

                if (
                    !old.includes('## ' + item.version + ' ') &&
                    !old.includes('## ' + item.version + '\n')
                ) {
                    writeFileSync(
                        target,
                        '# Changelog\n\n## ' +
                            item.version +
                            ' — ' +
                            new Date()
                                .toISOString()
                                .slice(0, 10) +
                            '\n\n' +
                            item.text[language] +
                            '\n\n' +
                            old.replace(/^# [^\n]*\n\s*/u, ''),
                    );
                }

                const content = readFileSync(target, 'utf8');

                writeFileSync(target, content.trimEnd() + '\n');
                changedFiles.add(relative);
            }
        }

        run(config.manager, config.lockArgs, { cwd: root, stdio: 'inherit' });

        if (config.format) {
            run(
                config.format[0],
                [...config.format.slice(1), ...changedFiles].map(String),
                { cwd: root, stdio: 'inherit' },
            );
        }

        for (const [command, ...args] of config.checks) {
            run(command, args, { cwd: root, stdio: 'inherit' });
        }

        // Checks may regenerate tracked reports. Only explicitly named generated files are restored.
        if (config.generated?.length) {
            git('restore', '--', ...config.generated);
        }

        const unexpected = git('diff', '--name-only')
            .split('\n')
            .filter((name) => {
                return name && !changedFiles.has(name) && !changedFiles.has('./' + name);
            });

        if (unexpected.length) {
            throw Error(
                'Checks modified unexpected source files: ' + unexpected.join(', '),
            );
        }

        git('add', '--', ...changedFiles);
        git('diff', '--cached', '--check');
        git(
            'commit',
            '-m',
            'Release: ' +
                plan.packages
                    .map((item) => {
                        return item.name + '@' + item.version;
                    })
                    .join(', '),
        );
        state.commit = git('rev-parse', 'HEAD');
        state.phase = 'publish';
        save();
    }

    if (git('rev-parse', 'HEAD') !== state.commit || git('status', '--porcelain')) {
        throw Error('Release commit or working tree changed');
    }

    git('push', 'origin', state.commit + ':refs/heads/' + config.branch);

    for (const item of ordered) {
        try {
            const existing = git(
                'rev-parse',
                '--verify',
                'refs/tags/' + item.tag + '^{commit}',
            );

            if (existing !== state.commit) {
                throw Error('Tag points to another commit');
            }
        } catch (error) {
            if (error.message === 'Tag points to another commit') {
                throw error;
            }

            git(
                'tag',
                '-a',
                item.tag,
                '-m',
                item.name + '@' + item.version,
                state.commit,
            );
        }

        git('push', 'origin', 'refs/tags/' + item.tag);
        const tarName =
            item.name.replace('@', '')
                .replace('/', '-') +
            '-' +
            item.version +
            '.tgz';
        const tarball = path.join(path.dirname(file), tarName);

        if (config.manager === 'corepack') {
            run('corepack', ['pnpm', '--dir', item.dir, 'pack', '--out', tarball], {
                cwd: root,
                stdio: 'inherit',
            });
        } else {
            run(
                'npm',
                [
                    'pack',
                    './' + item.dir,
                    '--ignore-scripts',
                    '--pack-destination',
                    path.dirname(file),
                ],
                { cwd: root, stdio: 'inherit' },
            );
        }

        if (!state.published.includes(item.name)) {
            const existing = registryVersion(item.name, item.version, root);

            if (
                existing &&
                existing.gitHead !== state.commit &&
                (existing['dist.integrity'] || existing.dist?.integrity) !==
                    'sha512-' +
                        createHash('sha512')
                            .update(readFileSync(tarball))
                            .digest('base64')
            ) {
                throw Error('Published version belongs to a different artifact');
            }

            if (!existing) {
                run(
                    'npm',
                    [
                        'publish',
                        tarball,
                        '--access',
                        'public',
                        ...(process.env.GITHUB_ACTIONS
                            ? ['--provenance']
                            : ['--provenance=false']),
                    ],
                    { cwd: root, stdio: 'inherit' },
                );
            }

            state.published.push(item.name);
            save();
        }

        if (!state.releases.includes(item.name)) {
            let release;

            try {
                release = JSON.parse(
                    run('gh', ['release', 'view', item.tag, '--json', 'tagName,body'], {
                        cwd: root,
                    }),
                );
            } catch (error) {
                if (!/not found|HTTP 404/iu.test(error.message)) {
                    throw error;
                }
            }

            if (!release) {
                run(
                    'gh',
                    [
                        'release',
                        'create',
                        item.tag,
                        '--verify-tag',
                        '--title',
                        item.name + '@' + item.version,
                        '--notes-file',
                        path.join(path.dirname(file), item.notes.en),
                    ],
                    { cwd: root, stdio: 'inherit' },
                );
            }

            state.releases.push(item.name);
            save();
        }
    }

    state.phase = 'complete';
    save();

    return 'Release complete: ' + state.commit;
}
function registryVersion(name, version, root) {
    try {
        return JSON.parse(
            run(
                'npm',
                [
                    'view',
                    name + '@' + version,
                    'version',
                    'gitHead',
                    'dist.integrity',
                    '--json',
                ],
                { cwd: root, timeout: 30000 },
            ),
        );
    } catch (error) {
        if (/E404/u.test(error.output || error.message)) {
            return undefined;
        }

        throw error;
    }
}
