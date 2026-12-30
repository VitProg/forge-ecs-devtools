import type { EntityHandle, ValueNode } from './protocol.js';

const links = new WeakMap<object, EntityHandle>();
/** Создаёт явную ссылку для projector без распознавания произвольных объектов как GID. */
export function entityLink(handle: EntityHandle): object {
    const link = Object.freeze({});
    links.set(link, {
        worldId: handle.worldId,
        epoch: handle.epoch,
        id: handle.id,
        generation: handle.generation,
    });
    return link;
}
export const VALUE_LIMITS = { depth: 6, nodes: 500, bytes: 16384, entries: 100, string: 4096 } as const;
export const utf8Bytes = (s: string): number => new TextEncoder().encode(s).byteLength;
export type ValueLimits = { [K in keyof typeof VALUE_LIMITS]: number };

/** Снимает ограниченное дерево собственных данных без вызова аксессоров и сериализаторов. */
export function snapshot(value: unknown, limits: Partial<ValueLimits> = {}): ValueNode {
    const cap = { ...VALUE_LIMITS, ...limits };
    for (const key of Object.keys(cap) as (keyof ValueLimits)[])
        cap[key] = Math.max(
            0,
            Math.min(VALUE_LIMITS[key], Number.isFinite(cap[key]) ? Math.floor(cap[key]) : 0),
        );
    const seen = new WeakMap<object, number>();
    let nodes = 0,
        bytes = 0,
        next = 0;
    function visit(v: unknown, depth: number): ValueNode {
        if (++nodes > cap.nodes || bytes >= cap.bytes) return { kind: 'truncated', reason: 'budget' };
        if (depth > cap.depth) return { kind: 'truncated', reason: 'depth' };
        if (v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)))
            return { kind: 'scalar', value: v };
        if (typeof v === 'string') {
            const s = v.slice(0, Math.min(cap.string, Math.max(0, cap.bytes - bytes)));
            bytes += s.length * 2;
            return s.length === v.length
                ? { kind: 'scalar', value: s }
                : { kind: 'tag', type: 'truncated-string', value: s };
        }
        if (
            typeof v === 'number' ||
            typeof v === 'bigint' ||
            typeof v === 'undefined' ||
            typeof v === 'symbol'
        )
            return { kind: 'tag', type: typeof v, value: String(v).slice(0, cap.string) };
        if (typeof v === 'function') return { kind: 'unsupported', reason: 'function' };
        if (typeof v !== 'object') return { kind: 'unsupported', reason: 'unknown' };
        const link = links.get(v);
        if (link) return { kind: 'entity-link', handle: { ...link } };
        const old = seen.get(v);
        if (old !== undefined) return { kind: 'reference', id: old };
        const id = ++next;
        seen.set(v, id);
        try {
            if (ArrayBuffer.isView(v) && !(v instanceof DataView)) {
                const lengthGetter = Object.getOwnPropertyDescriptor(
                    Object.getPrototypeOf(Uint8Array.prototype),
                    'length',
                )!.get!;
                const length = lengthGetter.call(v) as number;
                const items: ValueNode[] = [];
                for (let i = 0; i < Math.min(length, cap.entries) && nodes < cap.nodes; i++) {
                    const d = Object.getOwnPropertyDescriptor(v, String(i));
                    items.push(
                        d && 'value' in d
                            ? visit(d.value, depth + 1)
                            : { kind: 'unsupported', reason: 'unavailable' },
                    );
                }
                return { kind: 'typed-array', id, items, length };
            }
            if (Array.isArray(v)) {
                const length = Object.getOwnPropertyDescriptor(v, 'length')?.value as number;
                const items: ValueNode[] = [];
                for (let i = 0; i < Math.min(length, cap.entries) && nodes < cap.nodes; i++) {
                    const d = Object.getOwnPropertyDescriptor(v, String(i));
                    items.push(
                        !d
                            ? { kind: 'tag', type: 'hole', value: '' }
                            : 'value' in d
                              ? visit(d.value, depth + 1)
                              : { kind: 'unsupported', reason: 'accessor' },
                    );
                }
                return { kind: 'array', id, items, length };
            }
            const keys = Reflect.ownKeys(v);
            const entries: { key: string; value: ValueNode }[] = [];
            for (const k of keys) {
                if (typeof k !== 'string') continue;
                if (entries.length >= cap.entries || nodes >= cap.nodes || bytes >= cap.bytes) {
                    entries.push({ key: '…', value: { kind: 'truncated', reason: 'budget' } });
                    break;
                }
                const d = Object.getOwnPropertyDescriptor(v, k);
                if (!d?.enumerable) continue;
                const key = k.slice(0, cap.string);
                bytes += key.length * 2;
                entries.push({
                    key,
                    value:
                        'value' in d
                            ? visit(d.value, depth + 1)
                            : { kind: 'unsupported', reason: 'accessor' },
                });
            }
            return { kind: 'object', id, entries };
        } catch {
            return { kind: 'error', reason: 'property inspection failed' };
        }
    }
    const result = visit(value, 0);
    return utf8Bytes(JSON.stringify(result)) <= cap.bytes
        ? result
        : { kind: 'truncated', reason: 'byte budget' };
}
