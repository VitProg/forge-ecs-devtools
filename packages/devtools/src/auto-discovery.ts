import type { World, EntityTypeDef, ResourceDef, EventDef, StateDef } from '@forge-ecs/core';
import { fail } from './validate.js';
import type { Definition, EventDefinition, ResourceDefinition, StateDefinition, SystemDefinition, WorldDefinition } from './registry.js';

/** Постепенно назначает идентификаторы публичным токенам одного мира. */
export class AutoDiscovery {
    private readonly ids = new Map<string | symbol | number, string>();
    private readonly used = new Set<string>();
    constructor(private readonly overrides: WorldDefinition) {
        for (const list of [overrides.descriptors, overrides.resources, overrides.states, overrides.events, overrides.systems])
            for (const item of list ?? []) this.used.add(item.id);
    }
    private id(key: symbol | number, kind: string, stable?: string, runtime?: number): string {
        const existing = this.ids.get(key);
        if (existing) return existing;
        let hash = 2166136261;
        if (typeof stable === 'string') for (let i = 0; i < stable.length; i++) hash = Math.imul(hash ^ stable.charCodeAt(i), 16777619);
        const base = kind + ':' + (typeof stable === 'string' && stable ? (hash >>> 0).toString(36) : String(runtime ?? this.ids.size + 1));
        let id = base, suffix = 1;
        while (this.used.has(id)) id = base + '~' + ++suffix;
        this.used.add(id);
        this.ids.set(key, id);
        return id;
    }
    /** Объединяет открытый каталог с явными настройками приложения. */
    read(world: World): WorldDefinition {
        const capability = world as World & { getCatalog?: () => {
            descriptors: readonly EntityTypeDef[];
            resources: readonly ResourceDef<any>[];
            states: readonly StateDef<any, any, any, any>[];
            events: readonly EventDef<any>[];
            systems: readonly { id: number; phase: string; order: number; sequence: number; name?: string; description?: string }[];
        } };
        if (typeof capability.getCatalog !== 'function')
            fail('UNSUPPORTED_CAPABILITY', 'World catalog unavailable. Upgrade @forge-ecs/core or use explicit AttachOptions with world definitions.');
        const catalog = capability.getCatalog();
        const descriptors: Definition<EntityTypeDef>[] = [...this.overrides.descriptors ?? []];
        const resources: ResourceDefinition[] = [...this.overrides.resources ?? []];
        const states: StateDefinition[] = [...this.overrides.states ?? []];
        const events: EventDefinition[] = [...this.overrides.events ?? []];
        const systems: SystemDefinition[] = [...this.overrides.systems ?? []];
        const indexes = new Map<object[], Map<symbol, { id: string; definition: any }>>();
        const add = <D extends { key: symbol; name?: string; description?: string; stableId?: string; runtimeId?: number }>(
            list: { id: string; definition: D; label?: string; description?: string }[], def: D, kind: string,
        ) => {
            let index = indexes.get(list);
            if (!index) {
                index = new Map(list.map((item) => [item.definition.key, item]));
                indexes.set(list, index);
            }
            const found = index.get(def.key);
            if (found) return found;
            const item = { id: this.id(def.key, kind, def.stableId, def.runtimeId), definition: def, label: def.name, description: def.description };
            list.push(item);
            index.set(def.key, item);
            return item;
        };
        for (const d of catalog.descriptors) add(descriptors, d, d.kind);
        for (const d of catalog.resources) add(resources, d, 'resource');
        for (const d of catalog.events) add(events, d, 'event');
        for (const d of catalog.states) {
            const s = add(states, d, 'state');
            const r = add(resources, d.resource, 'resource');
            const index = resources.indexOf(r as ResourceDefinition);
            resources[index] = { ...resources[index]!, stateId: s.id };
        }
        for (const s of catalog.systems) {
            const id = this.id(s.id, 'system');
            if (!systems.some((x) => x.sequence === s.sequence) &&
                !systems.some((x) => x.id === id))
                systems.push({ id, label: s.name, phase: s.phase, order: s.order, sequence: s.sequence, description: s.description });
        }
        return { ...this.overrides, descriptors, resources, states, events, systems };
    }
}
