import { attachDevtools as attachBase, type AttachOptions, type DevtoolsConnection, type RendererProvider, type WorldDefinition, type WorldOverrides } from '@forge-ecs/devtools';
import type { World } from '@forge-ecs/core';
import type { PixiRenderContext } from '@forge-ecs/pixi';
import type { Pixi3DRenderContext } from '@forge-ecs/pixi-3d';
import { createPixi2DProvider } from './provider-2d.js';
import { createPixi3DProvider } from './provider-3d.js';

const marker = Symbol.for('forge-ecs.render-contexts.v1');
type Context = PixiRenderContext | Pixi3DRenderContext;

export interface PixiDevtoolsOptions extends WorldOverrides {
    /** Replace automatic discovery for custom renderers, including custom picking policies. */
    rendererProviders?: (world: World, worldId: string) => readonly RendererProvider[];
}
export interface PixiDevtoolsConnection extends DevtoolsConnection {
    refreshRenderers(world: World): void;
}

/** Maintains stable provider identities across explicit discovery requests. */
function createDiscovery(world: World, worldId: string): () => RendererProvider[] {
    const cache = new WeakMap<Context, RendererProvider>();
    let serial = 0;
    return () => {
        const providers: RendererProvider[] = [];
        for (const definition of world.getCatalog().resources) {
            const value: unknown = world.tryGetResource(definition);
            if (!Array.isArray(value) || !(value as unknown as Record<symbol, unknown>)[marker]) continue;
            for (const context of value as Context[]) {
                if (!context.active || (context.kind !== 'pixi-2d' && context.kind !== 'pixi-3d')) continue;
                let provider = cache.get(context);
                if (!provider) {
                    const id = 'pixi-' + ++serial;
                    provider = context.kind === 'pixi-2d'
                        ? createPixi2DProvider(world, worldId, id, context)
                        : createPixi3DProvider(world, worldId, id, context);
                    cache.set(context, provider);
                }
                providers.push(provider);
            }
        }
        return providers;
    };
}

/** Reads the current public rendering contexts on demand. */
export function discoverPixiProviders(world: World, worldId: string): RendererProvider[] {
    return createDiscovery(world, worldId)();
}
export function attachDevtools(world: World, options?: PixiDevtoolsOptions): PixiDevtoolsConnection;
export function attachDevtools(options: AttachOptions): PixiDevtoolsConnection;
export function attachDevtools(input: World | AttachOptions, options?: PixiDevtoolsOptions): PixiDevtoolsConnection {
    const config = 'enabled' in input ? input : undefined;
    const base = config ? attachBase(config) : attachBase(input as World, options);
    const registrations = new Map<World, { dispose(): void; discover: () => readonly RendererProvider[] }>();
    let disposed = false;
    const refreshRenderers = (world: World) => {
        if (disposed || config?.enabled === false || options?.enabled === false) return;
        registrations.get(world)?.dispose();
        registrations.delete(world);
        const id = base.worldId(world);
        if (!id) return;
        const discover = options?.rendererProviders
            ? () => options.rendererProviders!(world, id)
            : createDiscovery(world, id);
        const registration = base.registerRendererDiscovery(id, discover);
        registrations.set(world, { dispose: () => registration.dispose(), discover });
    };
    const register = (world: World) => {
        try { refreshRenderers(world); }
        catch (error) { base.dispose(); throw error; }
    };
    if (config?.enabled !== false && options?.enabled !== false) {
        if (config) for (const definition of config.worlds ?? []) register(definition.world);
        else register(input as World);
    }
    return {
        ...base,
        refreshRenderers,
        addWorld(definition: WorldDefinition | World) {
            const added = base.addWorld(definition);
            const world = 'world' in definition ? definition.world : definition;
            try { refreshRenderers(world); }
            catch (error) { added.dispose(); throw error; }
            return { worldId: added.worldId, dispose() {
                registrations.get(world)?.dispose(); registrations.delete(world); added.dispose();
            } };
        },
        dispose() {
            if (disposed || config?.enabled === false || options?.enabled === false) return;
            disposed = true;
            for (const registration of registrations.values()) registration.dispose();
            registrations.clear(); base.dispose();
        },
    };
}
export type { RendererProvider, RendererProviderSession } from '@forge-ecs/devtools';
