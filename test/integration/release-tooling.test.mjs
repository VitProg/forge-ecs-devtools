import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { bump, accepts, order } from '../../scripts/release/lib.mjs';
import { prepare, loadPlan } from '../../scripts/release/prepare.mjs';
import { publish } from '../../scripts/release/publish.mjs';

test('release ranges and dependency order respect zero-major compatibility', () => {
    assert.equal(bump('0.5.3'), '0.5.4');
    assert.equal(accepts('^0.5.0', '0.5.4'), true);
    assert.equal(accepts('^0.5.0', '0.6.0'), false);
    assert.equal(accepts('^0.0.1', '0.0.2'), false);
    assert.equal(accepts('~1.2.0', '1.3.0'), false);
    assert.equal(accepts('workspace:^', '2.0.0'), true);
    assert.equal(accepts('^1.2.0', '1.8.0'), true);
    const a = { name: 'a', manifest: { dependencies: { b: '^1.0.0' } } };
    const b = { name: 'b', manifest: {} };

    assert.deepEqual(
        order([a, b])
            .map((item) => {
                return item.name;
            }),
        ['b', 'a'],
    );
    assert.throws(() => {
        return order([a, { ...b, manifest: { dependencies: { a: '^1.0.0' } } }]);
    }, /cycle/u);
});

test('drafts stay local, require all translations, and dry-run cannot publish or change versions', () => {
    const base = mkdtempSync(path.join(tmpdir(), 'forge-release-test-'));
    const root = path.join(base, 'repo');
    const git = (...args) => {
        return (
            execFileSync('git', args, { cwd: root, encoding: 'utf8' })
                .trim()
        );
    };

    execFileSync('git', ['init', '-q', root]);
    const file = path.join(root, 'package.json');

    writeFileSync(file, JSON.stringify({ name: '@forge-ecs/sample', version: '1.0.0' }));
    git('add', '.');
    git(
        '-c',
        'user.name=Release Test',
        '-c',
        'user.email=release@example.invalid',
        'commit',
        '-qm',
        'Initial',
    );
    git('tag', 'sample-v1.0.0');
    writeFileSync(path.join(root, 'feature.txt'), 'new feature');
    git('add', '.');
    git(
        '-c',
        'user.name=Release Test',
        '-c',
        'user.email=release@example.invalid',
        'commit',
        '-qm',
        'Feature: example',
    );
    const head = git('rev-parse', 'HEAD');
    const config = { repository: 'sample', branch: 'main', checks: [] };

    try {
        const draft = prepare(root, config, 'sample=1.0.1');

        assert.ok(draft.startsWith(path.join(base, '__local')));
        assert.equal(git('status', '--porcelain'), '');
        assert.throws(() => {
            return prepare(root, config, 'sample=1.0.1');
        }, /already exists/u);
        assert.throws(() => {
            return loadPlan(draft, root, config);
        }, /reviewed/u);
        const plan = JSON.parse(readFileSync(draft, 'utf8'));

        plan.reviewed = true;
        writeFileSync(draft, JSON.stringify(plan));
        assert.throws(() => {
            return loadPlan(draft, root, config);
        }, /Edit every language/u);

        for (const language of ['en', 'ru', 'es']) {
            writeFileSync(
                path.join(path.dirname(draft), plan.packages[0].notes[language]),
                '- Edited release notes.',
            );
        }

        const result = JSON.parse(publish(root, config, draft, true));

        assert.equal(result.packages[0].version, '1.0.1');
        assert.equal(JSON.parse(readFileSync(file, 'utf8')).version, '1.0.0');
        assert.equal(git('rev-parse', 'HEAD'), head);
        assert.equal(git('status', '--porcelain'), '');
        plan.packages[0].notes.en = '../outside.md';
        writeFileSync(draft, JSON.stringify(plan));
        assert.throws(() => {
            return loadPlan(draft, root, config);
        }, /beside/u);
    } finally {
        rmSync(base, { recursive: true, force: true });
    }
});
