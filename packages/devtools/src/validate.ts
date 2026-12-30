import { utf8Bytes } from './value.js';
import { OPERATIONS, type Request, type QueryNode, type EntityHandle } from './protocol.js';

export const LIMITS = Object.freeze({
    page: 100,
    scan: 2000,
    responseBytes: 131072,
    depth: 8,
    queryNodes: 128,
    graphDepth: 4,
    graphNodes: 100,
    graphEdges: 200,
    streamRecords: 1000,
    streamBytes: 1048576,
    leaseMs: 30000,
});
export class DevtoolsError extends Error {
    constructor(
        readonly code: string,
        message: string,
    ) {
        super(message);
    }
}
export function fail(code: string, message: string): never {
    throw new DevtoolsError(code, message);
}
export function integer(value: unknown, min: number, max: number): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}
export function handle(value: unknown): value is EntityHandle {
    if (!value || typeof value !== 'object') return false;
    const h = value as EntityHandle;
    return (
        typeof h.worldId === 'string' &&
        h.worldId.length > 0 &&
        h.worldId.length <= 128 &&
        integer(h.epoch, 0, Number.MAX_SAFE_INTEGER) &&
        integer(h.id, 0, Number.MAX_SAFE_INTEGER) &&
        integer(h.generation, 0, Number.MAX_SAFE_INTEGER)
    );
}
/** Проверяет JSON до чтения аргументов и ограничивает размер входа. */
export function request(value: unknown): Request {
    let count = 0,
        size = 0;
    function json(v: unknown, depth: number): void {
        if (++count > 4096 || depth > 16 || size > 65536) fail('LIMIT_REACHED', 'Request exceeds limits');
        if (v === null || typeof v === 'boolean') return;
        if (typeof v === 'number' && Number.isFinite(v)) return;
        if (typeof v === 'string') {
            size += utf8Bytes(v);
            if (size > 65536) fail('LIMIT_REACHED', 'Request exceeds limits');
            return;
        }
        if (!v || typeof v !== 'object') fail('INVALID_REQUEST', 'Expected JSON');
        const proto = Object.getPrototypeOf(v);
        if (proto !== Object.prototype && proto !== Array.prototype && proto !== null)
            fail('INVALID_REQUEST', 'Expected plain JSON');
        for (const key of Reflect.ownKeys(v)) {
            if (Array.isArray(v) && key === 'length') continue;
            if (typeof key !== 'string') fail('INVALID_REQUEST', 'Invalid key');
            size += utf8Bytes(key);
            const d = Object.getOwnPropertyDescriptor(v, key);
            if (!d || !('value' in d)) fail('INVALID_REQUEST', 'Accessors are not allowed');
            json(d.value, depth + 1);
        }
    }
    json(value, 0);
    if (!value || typeof value !== 'object') fail('INVALID_REQUEST', 'Expected request');
    const r = value as Request;
    if (r.v !== 1) fail('PROTOCOL_MISMATCH', 'Protocol version 1 required');
    if (
        typeof r.id !== 'string' ||
        !r.id.length ||
        r.id.length > 128 ||
        !OPERATIONS.includes(r.op) ||
        (r.worldId !== undefined && (typeof r.worldId !== 'string' || r.worldId.length > 128)) ||
        (r.args !== undefined && (!r.args || typeof r.args !== 'object' || Array.isArray(r.args)))
    )
        fail('INVALID_REQUEST', 'Invalid request envelope');
    return r;
}
export function validateQuery(input: unknown): QueryNode {
    let nodes = 0;
    function visit(v: unknown, depth: number): void {
        if (++nodes > LIMITS.queryNodes || depth > LIMITS.depth)
            fail('INVALID_FILTER', 'Query exceeds limits');
        if (!v || typeof v !== 'object') fail('INVALID_FILTER', 'Invalid query node');
        const n = v as QueryNode;
        switch (n.op) {
            case 'all':
            case 'none':
            case 'any':
                if (
                    !Array.isArray(n.ids) ||
                    n.ids.length > 128 ||
                    !n.ids.every((id) => typeof id === 'string' && id.length <= 128)
                )
                    fail('INVALID_FILTER', 'Invalid descriptors');
                return;
            case 'and':
            case 'or':
                if (!Array.isArray(n.nodes)) fail('INVALID_FILTER', 'Invalid children');
                n.nodes.forEach((x) => visit(x, depth + 1));
                return;
            case 'not':
                visit(n.node, depth + 1);
                return;
            case 'relatedTo':
            case 'relatedFrom':
            case 'reachableTo':
            case 'reachableFrom':
                if (typeof n.relationId !== 'string' || !handle(n.target))
                    fail('INVALID_FILTER', 'Invalid relation target');
                if ('maxDepth' in n && !integer(n.maxDepth, 1, 4)) fail('INVALID_FILTER', 'Invalid depth');
                return;
            case 'withTarget':
            case 'withSource':
                if (typeof n.relationId !== 'string') fail('INVALID_FILTER', 'Invalid relation');
                visit(n.node, depth + 1);
                return;
            default:
                fail('INVALID_FILTER', 'Unknown query operation');
        }
    }
    visit(input, 0);
    return input as QueryNode;
}
