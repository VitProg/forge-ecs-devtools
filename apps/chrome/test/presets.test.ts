import test from 'node:test';
import assert from 'node:assert/strict';
import { makePreset, remapPreset } from '../src/presets';
import type { DescriptorInfo, QueryNode } from '@forge-ecs/devtools/protocol';
const old: DescriptorInfo[] = [
    { id: 'a', label: 'Position', kind: 'numeric', key: 'position' },
    { id: 'r', label: 'Route', kind: 'relation', key: 'route' },
];
test('presets remap only unique stable keys across sessions', () => {
    const node: QueryNode = {
        op: 'and',
        nodes: [
            { op: 'all', ids: ['a'] },
            { op: 'withTarget', relationId: 'r', node: { op: 'none', ids: [] } },
        ],
    };
    const p = makePreset('Movement', node, old, 's1', 'w', 1);
    const next = old.map((d) => ({ ...d, id: d.id + '2' }));
    assert.deepEqual(remapPreset(p, next, 's2', 'w', 1), {
        op: 'and',
        nodes: [
            { op: 'all', ids: ['a2'] },
            { op: 'withTarget', relationId: 'r2', node: { op: 'none', ids: [] } },
        ],
    });
    assert.throws(() => remapPreset(p, [...next, next[0]], 's2', 'w', 1), /Unresolved/);
});
test('entity targets cannot migrate across sessions', () => {
    const node: QueryNode = {
        op: 'relatedTo',
        relationId: 'r',
        target: { worldId: 'w', epoch: 1, id: 2, generation: 0 },
    };
    const p = makePreset('Target', node, old, 's1', 'w', 1);
    assert.deepEqual(remapPreset(p, old, 's1', 'w', 1), node);
    assert.throws(() => remapPreset(p, old, 's2', 'w', 1), /another session/);
});
