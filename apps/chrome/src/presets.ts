import type { DescriptorInfo, QueryNode } from '@forge-ecs/devtools/protocol';
export interface Preset {
    name: string;
    node: QueryNode;
    keys: Record<string, string>;
    session: string;
    worldId: string;
    epoch: number;
}
function descriptorKey(d: DescriptorInfo): string | undefined {
    return d.key ? 'key:' + d.key : d.stableId ? 'stable:' + d.stableId : undefined;
}
function walk(n: QueryNode, visit: (id: string) => string): QueryNode {
    if ('ids' in n) return { ...n, ids: n.ids.map(visit) };
    if ('nodes' in n) return { ...n, nodes: n.nodes.map((x) => walk(x, visit)) };
    if ('node' in n)
        return 'relationId' in n
            ? { ...n, relationId: visit(n.relationId), node: walk(n.node, visit) }
            : { ...n, node: walk(n.node, visit) };
    return { ...n, relationId: visit(n.relationId) };
}
export function makePreset(
    name: string,
    node: QueryNode,
    descriptors: DescriptorInfo[],
    session: string,
    worldId: string,
    epoch: number,
): Preset {
    const keys: Record<string, string> = Object.create(null);
    walk(node, (id) => {
        const d = descriptors.find((x) => x.id === id);
        const key = d && descriptorKey(d);
        if (key) keys[id] = key;
        return id;
    });
    return { name: name.slice(0, 100), node: structuredClone(node), keys, session, worldId, epoch };
}
export function remapPreset(
    p: Preset,
    descriptors: DescriptorInfo[],
    session: string,
    worldId: string,
    epoch: number,
): QueryNode {
    const same = p.session === session && p.worldId === worldId && p.epoch === epoch;
    const node = walk(p.node, (id) => {
        if (same && descriptors.some((d) => d.id === id)) return id;
        const key = Object.hasOwn(p.keys ?? {}, id) ? p.keys[id] : undefined;
        const matches = key ? descriptors.filter((d) => descriptorKey(d) === key) : [];
        if (matches.length !== 1) throw Error('Unresolved descriptor: ' + id);
        return matches[0].id;
    });
    const check = (n: QueryNode): void => {
        if ('target' in n && !same) throw Error('Entity target belongs to another session or world');
        if ('nodes' in n) n.nodes.forEach(check);
        else if ('node' in n) check(n.node);
    };
    check(node);
    return node;
}
