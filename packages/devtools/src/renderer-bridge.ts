import { type Json, type Operation, type RendererTarget, type RendererSession } from './protocol.js';
import type { Registry } from './registry.js';
import type { RendererProvider, RendererProviderSession } from './renderer-provider.js';
import { fail, handle, integer, LIMITS } from './validate.js';
export type { RendererProvider, RendererProviderSession } from './renderer-provider.js';

/** Копирует только ограниченные JSON-данные без вызова getters и toJSON. */
export function rendererDto(value: unknown): Json {
    let count = 0,
        chars = 0;
    const seen = new Set<object>();
    const visit = (v: unknown, depth: number): Json => {
        if (++count > 4096 || depth > 12) fail('LIMIT_REACHED', 'Renderer DTO exceeds limits');
        if (v === null || typeof v === 'boolean') return v;
        if (typeof v === 'number' && Number.isFinite(v)) return v;
        if (typeof v === 'string') {
            chars += v.length;
            if (v.length > 8192 || chars > 100000) fail('LIMIT_REACHED', 'Renderer text exceeds limits');
            return v;
        }
        if (!v || typeof v !== 'object' || seen.has(v)) fail('INVALID_DTO', 'Invalid renderer DTO');
        const proto = Object.getPrototypeOf(v);
        if (proto !== Object.prototype && proto !== Array.prototype && proto !== null)
            fail('INVALID_DTO', 'Renderer DTO must contain plain data');
        seen.add(v);
        try {
            if (Array.isArray(v)) {
                if (v.length > 1000) fail('LIMIT_REACHED', 'Renderer array exceeds limits');
                const out: Json[] = [];
                for (let i = 0; i < v.length; i++) {
                    const d = Object.getOwnPropertyDescriptor(v, String(i));
                    if (!d || !('value' in d)) fail('INVALID_DTO', 'Invalid renderer array');
                    out.push(visit(d.value, depth + 1));
                }
                return out;
            }
            const out: Record<string, Json> = Object.create(null);
            for (const key of Reflect.ownKeys(v)) {
                if (typeof key !== 'string' || key.length > 256) fail('INVALID_DTO', 'Invalid renderer key');
                const d = Object.getOwnPropertyDescriptor(v, key);
                if (!d || !('value' in d)) fail('INVALID_DTO', 'Renderer accessors are forbidden');
                if (d.value !== undefined) out[key] = visit(d.value, depth + 1);
            }
            return out;
        } finally {
            seen.delete(v);
        }
    };
    return visit(value, 0);
}

interface Lease {
    info: RendererSession;
    worldId: string;
    epoch: number | undefined;
    owner: string;
    session: RendererProviderSession;
    timer: ReturnType<typeof setTimeout>;
}
/** Управляет ограниченными по времени сессиями независимо от транспорта панели. */
export class RendererRegistry {
    private providers = new Map<string, Map<string, RendererProvider>>();
    private leases = new Map<string, Lease>();
    private discoveries = new Map<
        string,
        {
            read: () => readonly RendererProvider[];
            entries: Map<string, { provider: RendererProvider; dispose(): void }>;
        }
    >();
    registerDiscovery(world: string, read: () => readonly RendererProvider[]): { dispose(): void } {
        if (this.discoveries.has(world)) fail('BUSY', 'Renderer discovery already registered');
        const discovery = {
            read,
            entries: new Map<string, { provider: RendererProvider; dispose(): void }>(),
        };
        this.discoveries.set(world, discovery);
        return {
            dispose: () => {
                if (this.discoveries.get(world) !== discovery) return;
                this.discoveries.delete(world);
                for (const entry of discovery.entries.values()) entry.dispose();
            },
        };
    }
    private refresh(world: string): void {
        const discovery = this.discoveries.get(world);
        if (!discovery) return;
        const values = discovery.read();
        const next = new Map<string, RendererProvider>();
        for (const provider of values) {
            const id = provider.describe().id;
            if (!id || id.length > 128 || next.has(id)) fail('BUSY', 'Invalid or duplicate renderer ID');
            next.set(id, provider);
        }
        for (const [id, entry] of discovery.entries) {
            if (next.get(id) === entry.provider) continue;
            entry.dispose();
            discovery.entries.delete(id);
        }
        for (const [id, provider] of next) {
            if (discovery.entries.has(id)) continue;
            const registration = this.register(world, [provider]);
            discovery.entries.set(id, { provider, dispose: () => registration.dispose() });
        }
    }
    constructor(
        private unique: () => string,
        private clock: () => number,
    ) {}
    register(world: string, values: readonly RendererProvider[]): { dispose(): void } {
        const map = this.providers.get(world) ?? new Map<string, RendererProvider>();
        const entries = values.map((p) => [p.describe().id, p] as const);
        const ids = new Set<string>();
        for (const [id] of entries) {
            if (!id || id.length > 128 || map.has(id) || ids.has(id))
                fail('BUSY', 'Invalid or duplicate renderer ID');
            ids.add(id);
        }
        for (const [id, p] of entries) map.set(id, p);
        this.providers.set(world, map);
        let disposed = false;
        return {
            dispose: () => {
                if (disposed) return;
                disposed = true;
                for (const [id, p] of entries) {
                    if (map.get(id) !== p) continue;
                    for (const [key, lease] of this.leases)
                        if (lease.worldId === world && lease.info.providerId === id) this.close(key);
                    map.delete(id);
                }
                if (!map.size && this.providers.get(world) === map) this.providers.delete(world);
            },
        };
    }
    remove(world: string): void {
        const discovery = this.discoveries.get(world);
        this.discoveries.delete(world);
        if (discovery) for (const entry of discovery.entries.values()) entry.dispose();
        for (const [key, lease] of this.leases) if (lease.worldId === world) this.close(key);
        this.providers.delete(world);
    }
    private close(id: string): void {
        const l = this.leases.get(id);
        if (!l) return;
        this.leases.delete(id);
        clearTimeout(l.timer);
        try {
            l.session.dispose();
        } catch {
            /* Cleanup must not retain the lease. */
        }
    }
    private renew(l: Lease): void {
        clearTimeout(l.timer);
        l.info.expiresAt = this.clock() + LIMITS.leaseMs;
        l.timer = setTimeout(() => this.close(l.info.id), LIMITS.leaseMs);
        (l.timer as unknown as { unref?: () => void }).unref?.();
    }
    dispatch(r: Registry, op: Operation, a: Record<string, Json>, limit: number, cursor?: string): unknown {
        const text = (v: unknown, name: string, max = 256): string => {
            if (typeof v !== 'string' || !v.length || v.length > max)
                fail('INVALID_REQUEST', 'Invalid ' + name);
            return v;
        };
        if (op === 'renderer.discover' || op === 'renderer.session.open') this.refresh(r.id);
        const providers = this.providers.get(r.id);
        if (op === 'renderer.discover') return [...(providers?.values() ?? [])].map((p) => p.describe());
        const owner = text(a.owner, 'owner', 128);
        if (op === 'renderer.session.open') {
            const id = text(a.providerId, 'provider');
            const p = providers?.get(id);
            if (!p) fail('UNSUPPORTED_CAPABILITY', 'Renderer unavailable');
            for (const l of this.leases.values())
                if (l.worldId === r.id && l.info.providerId === id) {
                    if (l.owner !== owner) fail('BUSY', 'Renderer is in use');
                    this.close(l.info.id);
                }
            const session = p.beginSession(owner);
            const info = { id: this.unique(), providerId: id, expiresAt: 0 };
            const l: Lease = { info, worldId: r.id, epoch: r.epoch, owner, session, timer: undefined! };
            this.leases.set(info.id, l);
            this.renew(l);
            return { ...info };
        }
        const id = text(a.sessionId, 'session');
        const l = this.leases.get(id);
        if (
            !l ||
            l.worldId !== r.id ||
            l.owner !== owner ||
            l.epoch !== r.epoch ||
            l.info.expiresAt <= this.clock()
        ) {
            if (l && l.worldId === r.id && l.owner === owner) this.close(id);
            fail('SESSION_CHANGED', 'Renderer session expired or belongs to another scope');
        }
        if (op === 'renderer.session.close') {
            this.close(id);
            return null;
        }
        this.renew(l);
        const target = (): RendererTarget => {
            const t = a.target as unknown as RendererTarget;
            if (
                !t ||
                t.providerId !== l.info.providerId ||
                !integer(t.generation, 0, Number.MAX_SAFE_INTEGER) ||
                typeof t.nodeId !== 'string' ||
                !t.nodeId.length ||
                t.nodeId.length > 256
            )
                fail('INVALID_REQUEST', 'Invalid renderer target');
            if (t.entity && (!handle(t.entity) || !r.resolve(t.entity)))
                fail('STALE_TARGET', 'Entity is no longer live');
            const current = l.session.resolve(t.nodeId);
            if (
                !current ||
                current.target.generation !== t.generation ||
                current.target.providerId !== t.providerId ||
                JSON.stringify(current.target.entity) !== JSON.stringify(t.entity)
            )
                fail('STALE_TARGET', 'Renderer target changed');
            return t;
        };
        switch (op) {
            case 'renderer.session.touch':
                return { ...l.info };
            case 'renderer.views': {
                if (!handle(a.entity) || !r.resolve(a.entity))
                    fail('STALE_TARGET', 'Entity is no longer live');
                return l.session.inspectViews(a.entity).slice(0, LIMITS.page);
            }
            case 'renderer.children':
                return l.session.children(
                    a.nodeId === undefined ? undefined : text(a.nodeId, 'node'),
                    cursor,
                    limit,
                );
            case 'renderer.search':
                return l.session.search(text(a.query, 'query', 128), cursor, limit);
            case 'renderer.resolve': {
                const t = target();
                return l.session.resolve(t.nodeId);
            }
            case 'renderer.pick.start':
                l.session.startPick();
                return null;
            case 'renderer.pick.poll':
                return l.session.pollPick();
            case 'renderer.pick.stop':
                l.session.stopPick();
                return null;
            case 'renderer.highlight':
                l.session.highlight(target());
                return null;
            case 'renderer.clear':
                l.session.clearHighlight();
                return null;
            case 'renderer.focus':
                l.session.focus(target());
                return null;
            default:
                return fail('INVALID_REQUEST', 'Unknown renderer operation');
        }
    }
}
