import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, relation } from '@forge-ecs/core';
import { attachDevtools, type EntityDetail } from '../../../packages/devtools/src/index';
import { PageHistory } from '../src/page-history';

test('native relation pages can be revisited without replaying single-use cursors', async () => {
    const Link = relation({ name: 'Link', many: true });
    const world = createWorld();
    world.types.relation(Link);
    world.initialize();
    const root = world.newEntity();
    const leaves = Array.from({ length: 7 }, () => world.newEntity());
    for (const leaf of leaves) root.link(Link, leaf);
    const bridge = attachDevtools({
        enabled: true,
        worlds: [{ world, label: 'test', descriptors: [{ id: 'link', definition: Link }] }],
    });
    const worldId = bridge.worldId(world)!;
    const handle = { worldId, epoch: root.epoch, id: root.id, generation: root.generation };
    let reads = 0;
    const read = async (cursor?: string) => {
        const response = bridge.request({
            v: 1,
            id: 'test',
            op: 'inspectEntity',
            worldId,
            args: { handle, descriptorId: 'link', limit: 2, ...(cursor ? { cursor } : {}) },
        });
        assert.equal(response.ok, true, JSON.stringify(response.error));
        if (cursor) reads++;
        return (response.data as unknown as EntityDetail).components[0]!;
    };
    const version = async () => {
        const r = bridge.request({ v: 1, id: 'v', op: 'describeWorld', worldId });
        assert.equal(r.ok, true);
        return JSON.stringify((r.data as { structuralVersion: number }).structuralVersion);
    };
    try {
        const first = await read();
        const history = new PageHistory(first, (p) => p.relations?.nextCursor ?? null, first.revision!);
        const second = await history.move(1, read, version);
        const third = await history.move(1, read, version);
        const fourth = await history.move(1, read, version);
        assert.equal(fourth.relations?.items.length, 1);
        assert.equal(reads, 3);
        assert.equal(await history.move(-1, read, version), third);
        assert.equal(await history.move(-1, read, version), second);
        assert.equal(await history.move(-1, read, version), first);
        assert.equal(await history.move(1, read, version), second);
        assert.equal(await history.move(1, read, version), third);
        assert.equal(await history.move(1, read, version), fourth);
        assert.equal(reads, 3, 'cached pages must not consume any cursor twice');
        const fresh = await read();
        const beforeFirst = new PageHistory(fresh, (p) => p.relations?.nextCursor ?? null, fresh.revision!);
        root.link(Link, world.newEntity());
        await assert.rejects(beforeFirst.move(1, read, version), /Section changed/);
        await assert.rejects(history.move(-1, read, version), /Section changed/);
    } finally {
        bridge.dispose();
        world.dispose();
    }
});

test('rolling history continues beyond its capacity without replaying tokens', async () => {
    const used = new Set<string>();
    const read = async (token: string) => {
        assert.ok(!used.has(token));
        used.add(token);
        const n = Number(token);
        return { n, next: n < 30 ? String(n + 1) : null };
    };
    const version = async () => 'v1';
    const history = new PageHistory({ n: 0, next: '1' }, (p) => p.next, 'v1', 3);
    for (let i = 1; i <= 25; i++) assert.equal((await history.move(1, read, version)).n, i);
    assert.equal(history.dropped, 23);
    assert.equal((await history.move(-1, read, version)).n, 24);
    assert.equal((await history.move(-1, read, version)).n, 23);
    assert.equal(history.canPrevious, false);
    assert.equal((await history.move(1, read, version)).n, 24);
    assert.equal((await history.move(1, read, version)).n, 25);
    assert.equal(used.size, 25);
});
