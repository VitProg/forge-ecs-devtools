import type {
    World,
    Entity,
    EntityTypeDef,
    ComponentDef,
    MultiDef,
    RelationDef,
    ResourceDef,
    EventDef,
    StateDef,
    DescriptorBase,
} from '@forge-ecs/core';
import { fail } from './validate.js';
import type { DescriptorInfo, EntityHandle, Json, ResourceInfo, StateInfo, SystemInfo } from './protocol.js';

/** Ограничивает необязательные метаданные, поступившие из JavaScript. */
export function clipText(value: unknown, limit: number): string | undefined {
    return typeof value === 'string' ? value.slice(0, limit) : undefined;
}

export interface Definition<D extends DescriptorBase = DescriptorBase> {
    id: string;
    definition: D;
    label?: string;
    description?: string;
    key?: string;
    project?: (value: any) => unknown;
    /** Возвращает ревизию Multi, если приложение отслеживает изменения. */
    revision?: (entity: Entity) => string | number;
}
export interface StateDefinition {
    id: string;
    definition: StateDef<any, any, any, any>;
    label?: string;
    description?: string;
    project?: (data: any) => unknown;
}
export interface ResourceDefinition {
    id: string;
    definition: ResourceDef<any>;
    label?: string;
    description?: string;
    project?: (value: any) => unknown;
    stateId?: string;
    /** Нужен для различения отсутствия и зарегистрированного undefined. */
    present?: () => boolean;
}
export interface EventDefinition {
    id: string;
    definition: EventDef<any>;
    label?: string;
    description?: string;
    project?: (value: any) => unknown;
}
export interface SystemDefinition {
    id: string;
    label?: string;
    phase?: string;
    group?: string;
    order?: number;
    sequence?: number;
    description?: string;
}
export interface WorldDefinition {
    world: World;
    label: string;
    description?: string;
    descriptors?: readonly Definition<EntityTypeDef>[];
    states?: readonly StateDefinition[];
    resources?: readonly ResourceDefinition[];
    events?: readonly EventDefinition[];
    systems?: readonly SystemDefinition[];
    /** Дополнительный публичный источник с явно указанной стоимостью. */
    source?: EntitySource;
    observeCore?: boolean;
}
export interface EntitySource {
    readonly name: string;
    readonly costWarning?: string;
    scan(
        cursor: Json | undefined,
        maxVisited: number,
    ): { entities: readonly Entity[]; nextCursor: Json | null; visited: number; revision: string };
}
export function entityHandle(worldId: string, e: Pick<Entity, 'id' | 'generation' | 'epoch'>): EntityHandle {
    return { worldId, epoch: e.epoch, id: e.id, generation: e.generation };
}
export class Registry {
    readonly descriptors = new Map<string, Definition<EntityTypeDef>>();
    readonly states = new Map<string, StateDefinition>();
    readonly resources = new Map<string, ResourceDefinition>();
    readonly events = new Map<string, EventDefinition>();
    readonly systems = new Map<string, SystemInfo>();
    /** Системы, для которых приложение использует явную инструментированную обёртку. */
    readonly manuallyInstrumented = new Set<string>();
    readonly byDescriptor = new Map<symbol, string>();
    readonly byEvent = new Map<symbol, EventDefinition>();
    readonly byState = new Map<symbol, StateDefinition>();
    detachObservers: () => void = () => {};
    private readonly samples = new Map<string, number[]>();
    private sampleCount = 0;
    readonly observed = new WeakMap<object, import('./protocol.js').ValueNode>();
    constructor(
        readonly id: string,
        readonly config: WorldDefinition,
    ) {
        this.merge(config);
    }
    /** Adds newly discovered public definitions without losing observations. */
    merge(config: WorldDefinition): void {
        const insert = <T extends { id: string }>(map: Map<string, T>, value: T) => {
            if (!value.id || value.id.length > 128 || map.has(value.id))
                throw new Error('Duplicate or invalid debug ID: ' + value.id);
            map.set(value.id, value);
        };
        for (const d of config.descriptors ?? []) {
            if (this.byDescriptor.get(d.definition.key) === d.id) continue;
            if (this.byDescriptor.has(d.definition.key)) throw new Error('Duplicate descriptor');
            insert(this.descriptors, d);
            this.byDescriptor.set(d.definition.key, d.id);
        }
        for (const d of config.states ?? []) {
            if (this.byState.get(d.definition.key)?.id === d.id) continue;
            insert(this.states, d);
            this.byState.set(d.definition.key, d);
        }
        for (const d of config.resources ?? []) {
            const previous = this.resources.get(d.id);
            if (previous?.definition.key === d.definition.key) {
                if (d.stateId) previous.stateId = d.stateId;
                continue;
            }
            insert(this.resources, { ...d });
        }
        for (const d of config.events ?? []) {
            if (this.byEvent.get(d.definition.key)?.id === d.id) continue;
            insert(this.events, d);
            this.byEvent.set(d.definition.key, d);
        }
        for (const d of config.systems ?? []) {
            if (this.systems.has(d.id)) continue;
            insert(this.systems, {
                id: d.id,
                label: clipText(d.label, 512) ?? d.id,
                ...(d.phase ? { phase: clipText(d.phase, 128) } : {}),
                ...(d.group ? { group: clipText(d.group, 128) } : {}),
                ...(Number.isSafeInteger(d.order) ? { order: d.order! } : {}),
                ...(Number.isSafeInteger(d.sequence) ? { sequence: d.sequence! } : {}),
                ...(clipText(d.description, 2048) ? { description: clipText(d.description, 2048)! } : {}),
                calls: 0,
            });
        }
    }
    sample(id: string, ms: number): void {
        let values = this.samples.get(id);
        if (!values) {
            values = [];
            this.samples.set(id, values);
        }
        if (values.length >= 120) {
            values.shift();
            this.sampleCount--;
        }
        if (this.sampleCount >= 10000) {
            for (const list of this.samples.values())
                if (list.length) {
                    list.shift();
                    this.sampleCount--;
                    break;
                }
        }
        values.push(ms);
        this.sampleCount++;
    }
    systemInfo(id: string): SystemInfo {
        const info = this.systems.get(id)!;
        const values = this.samples.get(id);
        if (!values?.length) return { ...info };
        const sorted = [...values].sort((a, b) => a - b);
        return { ...info, samples: values.length, p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1]! };
    }
    get world(): World {
        return this.config.world;
    }
    descriptor(id: string): Definition<EntityTypeDef> {
        const d = this.descriptors.get(id);
        if (!d) fail('UNKNOWN_DESCRIPTOR', 'Unknown descriptor');
        return d;
    }
    info(d: Definition<EntityTypeDef>): DescriptorInfo {
        const def = d.definition;
        const numeric = def.kind === 'component' ? (def as ComponentDef<any>).numeric : undefined;
        return {
            id: d.id,
            label: clipText(d.label, 512) ?? clipText(def.name, 512) ?? 'Unnamed ' + def.kind + ' #' + d.id,
            kind: numeric ? 'numeric' : def.kind,
            ...(clipText(d.description ?? ('description' in def ? def.description : undefined), 2048)
                ? { description: clipText(d.description ?? ('description' in def ? def.description : undefined), 2048)! } : {}),
            ...(d.key ? { key: d.key } : {}),
            ...(typeof def.stableId === 'string' ? { stableId: def.stableId.slice(0, 512) } : {}),
            ...(def.kind === 'relation'
                ? {
                      relation: {
                          many: !!(def as RelationDef).many,
                          ...((def as RelationDef).onTargetDelete
                              ? { onTargetDelete: (def as RelationDef).onTargetDelete! }
                              : {}),
                      },
                  }
                : {}),
            ...(numeric
                ? { schema: Object.fromEntries(Object.entries(numeric).map(([k, v]) => [k, v.kind])) }
                : {}),
        };
    }
    get disposed(): boolean {
        return typeof this.world.isDisposed === 'boolean'
            ? this.world.isDisposed
            : this.world.events.isDisposed;
    }
    get epoch(): number | undefined {
        return typeof this.world.entityEpoch === 'number' ? this.world.entityEpoch : undefined;
    }
    resolve(h: EntityHandle): Entity | undefined {
        if (h.worldId !== this.id || this.disposed || (this.epoch !== undefined && h.epoch !== this.epoch))
            return undefined;
        return this.world.resolve(this.world.makeGid(h.id, h.generation, h.epoch));
    }
    /** Resolves optional component-owned display metadata; formatting cannot interrupt inspection. */
    labelEntity(entity: Entity): string | undefined {
        for (const { definition } of this.descriptors.values()) {
            if (definition.kind !== 'component' || !entity.has(definition)) continue;
            if (!Object.hasOwn(definition, 'toString')) continue;
            try {
                const format = (definition as unknown as { toString?: (value: unknown) => unknown }).toString;
                if (typeof format !== 'function') continue;
                const label = clipText(format(entity.read(definition as ComponentDef<any>)), 512);
                if (label) return label;
            } catch {
                // Formatter failures must not block inspection.
            }
        }
        return undefined;
    }
    resourceInfo(d: ResourceDefinition): ResourceInfo {
        const present = d.present?.() ?? this.world.tryGetResource(d.definition) !== undefined;
        return {
            id: d.id,
            label: clipText(d.label, 512) ?? clipText(d.definition.name, 512) ?? d.id,
            present,
            ...(clipText(d.description ?? ('description' in d.definition ? d.definition.description : undefined), 2048)
                ? { description: clipText(d.description ?? ('description' in d.definition ? d.definition.description : undefined), 2048)! } : {}),
            ...(d.stateId ? { stateId: d.stateId } : {}),
        };
    }
    stateInfo(d: StateDefinition): StateInfo {
        const h = this.world.state.tryGet(d.definition);
        const sections = d.definition.options.sections as Record<string, number> | undefined;
        return {
            id: d.id,
            label: clipText(d.label, 512) ?? clipText(d.definition.name, 512) ?? d.id,
            present: !!h,
            ...(clipText(d.description ?? ('description' in d.definition ? d.definition.description : undefined), 2048)
                ? { description: clipText(d.description ?? ('description' in d.definition ? d.definition.description : undefined), 2048)! } : {}),

            ...(h ? { version: h.debugVersion, dirty: h.debugDirtyMask >>> 0 } : {}),
            sections: sections
                ? Object.entries(sections).map(([name, mask]) => ({ name, mask: mask >>> 0 }))
                : [{ name: 'all', mask: 1 }],
        };
    }
}
export type { World, Entity, EntityTypeDef, ComponentDef, MultiDef, RelationDef };
