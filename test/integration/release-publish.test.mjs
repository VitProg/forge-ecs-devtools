import test from 'node:test';
import assert from 'node:assert/strict';
import {
    mkdtempSync,
    writeFileSync,
    readFileSync,
    mkdirSync,
    rmSync,
    chmodSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { prepare } from '../../scripts/release/prepare.mjs';
import { publish } from '../../scripts/release/publish.mjs';

test('failed checks resume into one version commit, tag, artifact and release using local fake services', () => {
    const base = mkdtempSync(path.join(tmpdir(), 'forge-publish-test-'));
    const root = path.join(base, 'repo');
    const remote = path.join(base, 'remote.git');
    const bin = path.join(base, 'bin');
    const previousPath = process.env.PATH;
    const previousBase = process.env.FORGE_RELEASE_TEST_BASE;
    const git = (...args) => {
        return (
            execFileSync('git', args, { cwd: root, encoding: 'utf8' })
                .trim()
        );
    };

    execFileSync('git', ['init', '-q', '--bare', remote]);
    execFileSync('git', ['init', '-q', root]);
    git('config', 'user.name', 'Release Test');
    git('config', 'user.email', 'release@example.invalid');
    git('branch', '-M', 'main');
    writeFileSync(
        path.join(root, 'package.json'),
        JSON.stringify({ name: '@forge-ecs/sample', version: '1.0.0' }),
    );
    writeFileSync(path.join(root, 'lock.json'), '{}');
    git('add', '.');
    git('commit', '-qm', 'Initial');
    git('tag', 'sample-v1.0.0');
    writeFileSync(path.join(root, 'feature.txt'), 'feature');
    git('add', '.');
    git('commit', '-qm', 'New feature');
    git('remote', 'add', 'origin', remote);
    git('push', '-q', 'origin', 'main');
    const source = git('rev-parse', 'HEAD');

    mkdirSync(bin);
    const fake = path.join(bin, 'service.cjs');

    writeFileSync(
        fake,
        `
const fs=require('fs'),p=require('path'),crypto=require('crypto');
const [service,...a]=process.argv.slice(2), base=process.env.FORGE_RELEASE_TEST_BASE;
const file=p.join(base,'services.json');const state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)): {publishes:0,releases:0};
const save=()=>fs.writeFileSync(file,JSON.stringify(state));
if(service==='npm') {
 if(a[0]==='view'){if(!state.integrity){console.error('E404');process.exit(1);} console.log(JSON.stringify({version:'1.0.1','dist.integrity':state.integrity}));}
 else if(a[0]==='pack'){const dir=a[a.indexOf('--pack-destination')+1];fs.writeFileSync(p.join(dir,'forge-ecs-sample-1.0.1.tgz'),'test artifact');}
 else if(a[0]==='publish'){state.publishes++;state.integrity='sha512-'+crypto.createHash('sha512').update(fs.readFileSync(a[1])).digest('base64');save();}
 else if(a[0]!=='install')process.exit(2);
} else if(service==='gh'){
 if(a[1]==='view'){if(!state.releases){console.error('release not found');process.exit(1);}console.log(JSON.stringify({tagName:'sample-v1.0.1',body:'notes'}));}
 else if(a[1]==='create'){state.releases++;save();} else process.exit(2);
}
`,
    );

    for (const service of ['npm', 'gh']) {
        if (process.platform === 'win32') {
            writeFileSync(
                path.join(bin, service + '.cmd'),
                '@"' + process.execPath + '" "' + fake + '" ' + service + ' %*\r\n',
            );

            // gh is an executable in production; this test shim needs a real executable launcher.
            if (service === 'gh') {
                // run() resolves shims on Windows for both npm and gh.
            }
        } else {
            const launcher = path.join(bin, service);

            writeFileSync(
                launcher,
                '#!/bin/sh\nexec "' +
                    process.execPath +
                    '" "' +
                    fake +
                    '" ' +
                    service +
                    ' "$@"\n',
            );
            chmodSync(launcher, 0o755);
        }
    }

    process.env.PATH = bin + path.delimiter + previousPath;
    process.env.FORGE_RELEASE_TEST_BASE = base;
    const failMarker = path.join(base, 'fail');

    writeFileSync(failMarker, 'fail');
    const config = {
        repository: 'sample',
        branch: 'main',
        manager: 'npm',
        lockfile: 'lock.json',
        lockArgs: ['install'],
        checks: [
            [
                process.execPath,
                '-e',
                `if(require('fs').existsSync(${JSON.stringify(failMarker)}))process.exit(1)`,
            ],
        ],
    };

    try {
        const draft = prepare(root, config, 'sample=1.0.1');
        const plan = JSON.parse(readFileSync(draft, 'utf8'));

        plan.reviewed = true;
        writeFileSync(draft, JSON.stringify(plan));

        for (const language of ['en', 'ru', 'es']) {
            writeFileSync(
                path.join(path.dirname(draft), plan.packages[0].notes[language]),
                '- Reviewed release.',
            );
        }

        assert.throws(() => {
            return publish(root, config, draft);
        }, /Command failed/u);
        assert.equal(git('rev-parse', 'HEAD'), source);
        assert.equal(
            JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version,
            '1.0.1',
        );
        rmSync(failMarker);
        publish(root, config, draft);
        const released = git('rev-parse', 'HEAD');

        assert.notEqual(released, source);
        assert.equal(git('rev-parse', 'sample-v1.0.1^{commit}'), released);
        assert.equal(
            git('ls-remote', 'origin', 'refs/heads/main')
                .split(/\s/u)[0],
            released,
        );
        assert.equal(git('status', '--porcelain'), '');
        publish(root, config, draft);
        const state = JSON.parse(readFileSync(path.join(base, 'services.json'), 'utf8'));

        assert.equal(state.publishes, 1);
        assert.equal(state.releases, 1);
    } finally {
        process.env.PATH = previousPath;

        if (previousBase === undefined) {
            delete process.env.FORGE_RELEASE_TEST_BASE;
        } else {
            process.env.FORGE_RELEASE_TEST_BASE = previousBase;
        }

        rmSync(base, { recursive: true, force: true });
    }
});
