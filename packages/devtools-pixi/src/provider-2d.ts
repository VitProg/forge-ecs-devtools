import type { Entity, World } from '@forge-ecs/core';
import type { PixiRenderContext } from '@forge-ecs/pixi';
import type { Json } from '@forge-ecs/devtools/protocol';
import type { RendererProvider } from '@forge-ecs/devtools';
import { createSceneProvider, type SceneAdapter, type SceneIndex, type SceneNode, type ScreenPoint, type ScreenRect } from './common.js';

type Node2 = {
    parent: Node2 | null; children: Node2[]; destroyed: boolean; visible: boolean; renderable: boolean;
    alpha: number; label: string; x: number; y: number; rotation: number;
    scale: { x: number; y: number };
    getBounds(): { x: number; y: number; width: number; height: number };
    getGlobalTransform(): { a: number; b: number; c: number; d: number; tx: number; ty: number };
    toLocal(p: ScreenPoint): ScreenPoint;
    containsPoint?(p: ScreenPoint): boolean;
    texture?: { width: number; height: number; source?: { width: number; height: number } };
    mask?: unknown;
};
const asNode = (node: SceneNode) => node as Node2;
const inRoot = (node: Node2, root: Node2): boolean => {
    const seen = new Set<Node2>();
    for (let n: Node2 | null = node; n && !seen.has(n); n = n.parent) {
        if (n === root) return true;
        seen.add(n);
    }
    return false;
};
const visible = (node: Node2): boolean => {
    const seen = new Set<Node2>();
    for (let n: Node2 | null = node; n && !seen.has(n); n = n.parent) {
        if (n.destroyed || !n.visible || !n.renderable || n.alpha <= 0) return false;
        seen.add(n);
    }
    return true;
};

/** Creates a 2D provider using only public scene and renderer APIs. */
export function createPixi2DProvider(world: World, worldId: string, id: string, context: PixiRenderContext): RendererProvider {
    const root = context.parent as unknown as Node2;
    const renderer = context.renderer;
    const canvas = renderer?.canvas as HTMLCanvasElement | undefined;
    const index = (): SceneIndex => {
        const owners = new Map<SceneNode, Entity>();
        context.eachView(world, (entity, value) => {
            const node = value as unknown as Node2;
            if (inRoot(node, root)) owners.set(node, entity);
        });
        return { owners, slots: new Map() };
    };
    const rawBounds = (value: SceneNode): ScreenRect | null => {
        const node = asNode(value);
        if (!visible(node) || !inRoot(node, root)) return null;
        const b = node.getBounds();
        return [b.x, b.y, b.width, b.height].every(Number.isFinite) && b.width > 0 && b.height > 0
            ? { x: b.x, y: b.y, width: b.width, height: b.height } : null;
    };
    const outside = (b: ScreenRect) => !!renderer &&
        (b.x + b.width <= 0 || b.y + b.height <= 0 || b.x >= renderer.screen.width || b.y >= renderer.screen.height);
    const screenBounds = (value: SceneNode): ScreenRect | null => {
        const bounds = rawBounds(value);
        return bounds && !outside(bounds) ? bounds : null;
    };
    const reason = (value: SceneNode): string => {
        const n = asNode(value);
        if (n.destroyed) return 'destroyed';
        if (!visible(n)) return 'hidden by self or parent';
        const m = n.getGlobalTransform();
        if (Math.abs(m.a * m.d - m.b * m.c) < 1e-12) return 'zero scale or singular transform';
        if (n.texture && (n.texture as { destroyed?: boolean }).destroyed) return 'texture destroyed';
        const b = rawBounds(n);
        if (!b) return 'empty or invalid bounds';
        if (outside(b)) return 'outside viewport';
        return 'unknown';
    };
    const adapter: SceneAdapter = {
        kind: 'pixi-2d', root, ...(canvas ? { canvas } : {}), ...(renderer ? { screenSize: renderer.screen } : {}), canFocus: !!context.focusBounds,
        ...(renderer?.events?.features ? { pointerFeatures: renderer.events.features } : {}),
        active: () => context.active && !root.destroyed && !world.isDisposed,
        children: node => asNode(node).children,
        parent: node => asNode(node).parent,
        index,
        nodesFor(entity) {
            const value = context.viewFor(entity) as unknown as Node2 | undefined;
            return value && inRoot(value, root) ? [value] : [];
        },
        valid: node => !asNode(node).destroyed && inRoot(asNode(node), root),
        label: node => asNode(node).label || 'Container',
        kindOf: node => asNode(node).texture ? 'Sprite' : 'Container',
        describe(node, entity): Json {
            const n = asNode(node), m = n.getGlobalTransform();
            const t = entity ? context.readTransform(entity) : undefined;
            return {
                local: { x: n.x, y: n.y, rotation: n.rotation, scaleX: n.scale.x, scaleY: n.scale.y },
                world: { a: m.a, b: m.b, c: m.c, d: m.d, tx: m.tx, ty: m.ty },
                visible: visible(n), alpha: n.alpha,
                logical: t ? { x: t.x, y: t.y, rotation: t.rotation ?? null } : null,
                reason: reason(n), effectiveVisible: visible(n), inViewport: renderer ? !!screenBounds(n) : null,
                texture: n.texture ? { width: n.texture.width, height: n.texture.height, ownership: 'shared or application-owned' } : null,
                hitPolicy: 'geometry, parent visibility; masks and shader effects may differ',
            };
        },
        screenBounds,
        point(x, y): ScreenPoint | null {
            if (!renderer || !canvas?.isConnected) return null;
            const rect = canvas.getBoundingClientRect();
            if (x < rect.left || y < rect.top || x >= rect.right || y >= rect.bottom) return null;
            const p = { x: 0, y: 0 };
            renderer.events.mapPositionToPoint(p, x, y);
            return p;
        },
        hit(p) {
            const stack: { node: Node2; test: boolean }[] = [{ node: root, test: false }];
            const seen = new Set<Node2>();
            while (stack.length) {
                const { node, test } = stack.pop()!;
                if (test) {
                    if (node !== root && node.containsPoint?.(node.toLocal(p))) return node;
                    continue;
                }
                if (seen.has(node) || !visible(node)) continue;
                seen.add(node);
                stack.push({ node, test: true });
                for (const child of node.children) {
                    if (stack.length + seen.size >= 50000) throw new Error('Scene exceeds picking limit');
                    stack.push({ node: child, test: false });
                }
            }
            return null;
        },
        focus(node) { const bounds = rawBounds(node); if (!bounds || !context.focusBounds) throw new Error('Focus unavailable'); context.focusBounds(bounds); },
    };
    return createSceneProvider(world, worldId, id, adapter);
}
