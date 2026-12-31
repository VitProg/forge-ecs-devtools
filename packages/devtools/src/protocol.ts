export const BRIDGE_KEY = '__FORGE_ECS_DEVTOOLS__' as const;
export const PROTOCOL_VERSION = 1 as const;
export const OPERATIONS = [
    'handshake',
    'listWorlds',
    'describeWorld',
    'listDescriptors',
    'listEntities',
    'inspectEntity',
    'query',
    'countQuery',
    'listEvents',
    'listResources',
    'inspectResource',
    'listState',
    'inspectState',
    'listSystems',
    'inspectSystem',
    'describeCapture',
    'setCapture',
    'readEvents',
    'readStateChanges',
    'inspectGraph',
] as const;
export type Operation = (typeof OPERATIONS)[number];
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export interface EntityHandle {
    worldId: string;
    epoch: number;
    id: number;
    generation: number;
}
export interface Request {
    v: 1;
    id: string;
    op: Operation;
    worldId?: string;
    args?: Record<string, Json>;
}
export interface Response {
    v: 1;
    id: string;
    sessionId: string;
    ok: boolean;
    data?: Json;
    error?: { code: string; message: string };
    capturedAt: number;
}
export interface Page<T> {
    items: T[];
    nextCursor: string | null;
    hasMore: boolean;
    total?: number;
    source?: string;
    costWarning?: string;
}
export interface DescriptorInfo {
    id: string;
    label: string;
    description?: string;
    kind: 'component' | 'tag' | 'numeric' | 'multi' | 'relation';
    key?: string;
    stableId?: string;
    schema?: Json;
    relation?: { many: boolean; onTargetDelete?: string };
}
export interface WorldInfo {
    id: string;
    label: string;
    epoch?: number;
    alive: boolean;
    entityCount?: number;
}
export interface EntitySummary {
    handle: EntityHandle;
    label?: string;
    descriptorIds: string[];
}
export type QueryNode =
    | { op: 'all' | 'none' | 'any'; ids: string[] }
    | { op: 'and' | 'or'; nodes: QueryNode[] }
    | { op: 'not'; node: QueryNode }
    | { op: 'relatedTo' | 'relatedFrom'; relationId: string; target: EntityHandle }
    | { op: 'withTarget' | 'withSource'; relationId: string; node: QueryNode }
    | {
          op: 'reachableTo' | 'reachableFrom';
          relationId: string;
          target: EntityHandle;
          maxDepth: number;
          includeStart?: boolean;
      };
export interface Bridge {
    request(request: unknown): Response;
}
export type ValueNode =
    | { kind: 'scalar'; value: null | boolean | number | string }
    | { kind: 'tag'; type: string; value: string }
    | { kind: 'object'; id: number; entries: { key: string; value: ValueNode }[] }
    | { kind: 'array' | 'typed-array'; id: number; items: ValueNode[]; length: number }
    | { kind: 'reference'; id: number }
    | { kind: 'truncated' | 'unsupported' | 'error'; reason: string }
    | { kind: 'entity-link'; handle: EntityHandle };
export interface EntityDetail {
    handle: EntityHandle;
    alive: boolean;
    label?: string;
    capturedAt: number;
    components: {
        descriptorId: string;
        value?: ValueNode;
        numeric?: { field: string; type: string; value: number | null; special?: string }[];
        multi?: Page<ValueNode>;
        relations?: Page<EntityHandle>;
        total?: number;
        revision?: string;
    }[];
}
export interface ResourceInfo {
    id: string;
    label: string;
    description?: string;
    present: boolean;
    revision?: string;
    stateId?: string;
}
export interface EventInfo {
    id: string;
    label: string;
    description?: string;
}
export interface StateInfo {
    id: string;
    label: string;
    description?: string;
    present: boolean;
    version?: number;
    dirty?: number;
    sections?: { name: string; mask: number }[];
    resourceId?: string;
}
export interface SystemInfo {
    id: string;
    label: string;
    description?: string;
    phase?: string;
    group?: string;
    order?: number;
    sequence?: number;
    lifecycle?: 'initialized' | 'destroyed' | 'error';
    lastErrorPhase?: 'init' | 'update' | 'destroy';
    calls?: number;
    lastMs?: number;
    meanMs?: number;
    maxMs?: number;
    samples?: number;
    p95Ms?: number;
}
export interface CaptureInfo {
    stream: 'events' | 'state' | 'systems';
    enabled: boolean;
    owner?: string;
    expiresAt?: number;
    oldest?: number;
    newest: number;
    dropped: number;
    count: number;
    bytes: number;
}
export interface StreamRecord {
    sequence: number;
    kind: string;
    id: string;
    capturedAt: number;
    value?: ValueNode;
    metadata?: Json;
}
export interface StreamPage {
    records: StreamRecord[];
    nextSequence: number;
    oldestAvailable: number;
    newest: number;
    gap: boolean;
    capture: CaptureInfo;
}
export interface GraphResult {
    nodes: EntityHandle[];
    edges: { from: EntityHandle; to: EntityHandle; relationId: string }[];
    truncated: boolean;
    costWarning?: string;
}
export interface Handshake {
    protocol: { major: number; minor: number };
    sessionId: string;
    capabilities: string[];
    limits: Record<string, number>;
}
