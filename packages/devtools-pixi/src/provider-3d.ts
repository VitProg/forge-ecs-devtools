import type { Entity, World } from '@forge-ecs/core';
import type { Pixi3DRenderContext, Pixi3DBatchSlotLease, Pixi3DInspectionHighlight } from '@forge-ecs/pixi-3d';
import type { Container3D, Geometry3D, Matrix4, Ray } from '@pixi/3d';
import type { Json } from '@forge-ecs/devtools/protocol';
import type { RendererProvider } from '@forge-ecs/devtools';
import { createSceneProvider, type SceneAdapter, type SceneIndex, type SceneNode, type ScreenPoint, type ScreenRect } from './common.js';
import { ExactPicker, type HitCandidate } from './exact-pick.js';

type Vec = { x: number; y: number; z: number };
type Bounds = { min: Vec; max: Vec };
type Node3 = {
    parent: Node3 | null; children: Node3[]; destroyed: boolean; visible: boolean; label: string | null;
    position: Vec; rotation: Vec; quaternion: Vec & { w: number }; scale: Vec; geometry?: Geometry3D; material?: { name?: string; label?: string; alphaMode?: string; textures?: Record<string, { width?: number; height?: number; label?: string } | null> };
    skeleton?: unknown; weights?: ArrayLike<number>; billboardMode?: string;
    getGlobalTransform(): Matrix4;
    getLocalBounds(): Bounds;
};
type Node = Node3 | Pixi3DBatchSlotLease;
const asNode = (node: SceneNode) => node as Node;
const isSlot = (node: Node): node is Pixi3DBatchSlotLease => 'readSnapshot' in node;
const parent = (node: Node): Node3 | null => isSlot(node) ? node.batch as unknown as Node3 : node.parent;
const inRoot = (node: Node, root: Node3): boolean => {
    const seen = new Set<Node>();
    for (let n: Node | null = node; n && !seen.has(n); n = parent(n)) {
        if (n === root) return true;
        seen.add(n);
    }
    return false;
};
const visible = (node: Node): boolean => {
    const seen = new Set<Node>();
    for (let n: Node | null = node; n && !seen.has(n); n = parent(n)) {
        if (!isSlot(n) && (n.destroyed || !n.visible)) return false;
        seen.add(n);
    }
    return true;
};
const transform = (p: Vec, m: Matrix4): Vec => {
    const e = m.elements;
    return { x: e[0]! * p.x + e[4]! * p.y + e[8]! * p.z + e[12]!,
        y: e[1]! * p.x + e[5]! * p.y + e[9]! * p.z + e[13]!,
        z: e[2]! * p.x + e[6]! * p.y + e[10]! * p.z + e[14]! };
};
const corners = (b: Bounds): Vec[] => {
    const points: Vec[] = [];
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y])
        for (const z of [b.min.z, b.max.z]) points.push({ x, y, z });
    return points;
};
const boundsOf = (points: Vec[]): Bounds | null => {
    if (!points.length || points.some(p => ![p.x, p.y, p.z].every(Number.isFinite))) return null;
    return { min: { x: Math.min(...points.map(p => p.x)), y: Math.min(...points.map(p => p.y)), z: Math.min(...points.map(p => p.z)) },
        max: { x: Math.max(...points.map(p => p.x)), y: Math.max(...points.map(p => p.y)), z: Math.max(...points.map(p => p.z)) } };
};

/** Creates a direct and batch 3D provider for one view. */
export function createPixi3DProvider(world: World, worldId: string, id: string, context: Pixi3DRenderContext): RendererProvider {
    const root = context.parent as unknown as Node3;
    const canvas = context.renderer?.canvas as HTMLCanvasElement | undefined;
    const picker = new ExactPicker();

    const highlights = new Set<Pixi3DInspectionHighlight>();
    const childrenOf = (node: Node3): Node3[] => !highlights.size ? node.children :
        node.children.filter(child => {
            for (const highlight of highlights)
                if (highlight.owns(child as unknown as Container3D)) return false;
            return true;
        });
    const index = (): SceneIndex => {
        const owners = new Map<SceneNode, Entity>(), slots = new Map<SceneNode, SceneNode[]>();
        context.eachView(world, (entity, value) => {
            const node = value as unknown as Node3;
            if (inRoot(node, root)) owners.set(node, entity);
        });
        context.eachSlot(world, (entity, lease) => {
            if (!inRoot(lease, root)) return;

            owners.set(lease, entity);
            const list = slots.get(lease.batch) ?? [];
            list.push(lease);
            slots.set(lease.batch, list);
        });
        return { owners, slots };
    };
    const slotSnapshot = (slot: Pixi3DBatchSlotLease) => {
        return slot.readSnapshot();
    };
    const effectiveVisible = (node: Node) => visible(node) && (!isSlot(node) || !!slotSnapshot(node)?.visible);
    const worldMatrix = (node: Node): Matrix4 | null => {
        if (!isSlot(node)) return node.getGlobalTransform();
        const snapshot = slotSnapshot(node);
        return snapshot ? (node.batch as unknown as Node3).getGlobalTransform().append(snapshot.matrix) : null;
    };
    const worldBounds = (node: Node): Bounds | null => {
        const matrix = worldMatrix(node);
        const b = isSlot(node) ? slotSnapshot(node)?.geometry?.bounds3D : node.getLocalBounds();
        return matrix && b ? boundsOf(corners(b).map(p => transform(p, matrix))) : null;
    };
    const projectedBounds = (value: SceneNode): ScreenRect | null => {
        const node = asNode(value);
        if (!context.view || !effectiveVisible(node)) return null;
        const b = worldBounds(node);
        if (!b) return null;
        const projected = corners(b).map(p => context.view!.worldToScreen(p));
        if (projected.some(p => !p)) return null;
        const xs = projected.map(p => p!.x), ys = projected.map(p => p!.y);
        const x = Math.min(...xs), y = Math.min(...ys), width = Math.max(...xs) - x, height = Math.max(...ys) - y;
        return [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0 ? { x, y, width, height } : null;
    };
    const outside = (b: ScreenRect) => !!context.renderer &&
        (b.x + b.width <= 0 || b.y + b.height <= 0 ||
            b.x >= context.renderer.screen.width || b.y >= context.renderer.screen.height);
    const screenBounds = (value: SceneNode): ScreenRect | null => {
        const bounds = projectedBounds(value);
        return bounds && !outside(bounds) ? bounds : null;
    };
    const reason = (n: Node): string => {
        if (!isSlot(n) && n.destroyed) return 'destroyed';
        if (isSlot(n) && !slotSnapshot(n)) return 'stale slot';
        if (!effectiveVisible(n)) return 'hidden by self, slot or parent';
        if (isSlot(n) && !slotSnapshot(n)?.geometry) return 'slot geometry not registered';
        if (!context.view) return 'view unavailable';
        const b = worldBounds(n);
        if (!b) return 'empty or invalid bounds';
        const projected = projectedBounds(n);
        if (!projected) return 'projection unavailable or behind camera';
        if (outside(projected)) return 'outside viewport';
        return 'unknown';
    };
    const adapter: SceneAdapter = {
        kind: 'pixi-3d', root, ...(canvas ? { canvas } : {}), ...(context.renderer ? { screenSize: context.renderer.screen } : {}), canFocus: !!context.focusBounds,
        ...(context.renderer?.events?.features ? { pointerFeatures: context.renderer.events.features } : {}),
        active: () => context.active && !root.destroyed && !world.isDisposed,
        ...(context.createInspectionHighlight ? {
            createHighlight() {
                let controller: Pixi3DInspectionHighlight | undefined;
                let disposed = false, loading = false;
                return {
                    update(value: SceneNode) {
                        if (disposed || !context.active) return false;
                        if (!controller && !loading) {
                            loading = true;
                            void context.createInspectionHighlight!().then(created => {
                                if (disposed || !context.active) { created.dispose(); return; }
                                controller = created;
                                highlights.add(created);
                            }).catch(() => { /* Keep the screen-space fallback. */ });
                        }
                        if (!controller) return false;
                        const node = asNode(value);
                        return controller.update(isSlot(node)
                            ? { kind: 'slot', lease: node }
                            : { kind: 'node', node: node as unknown as Container3D });
                    },
                    dispose() {
                        disposed = true;
                        if (controller) {
                            highlights.delete(controller);
                            controller.dispose();
                            controller = undefined;
                        }
                    },
                };
            },
        } : {}),
        children(value, idx) {
            const n = asNode(value);
            return isSlot(n) ? [] : childrenOf(n);
        },
        childCount(value, idx) {
            const n = asNode(value);
            return isSlot(n) ? 0 : childrenOf(n).length + (idx.slots.get(n)?.length ?? 0);
        },
        childAt(value, idx, offset) {
            const n = asNode(value);
            if (isSlot(n)) return undefined;
            const children = childrenOf(n);
            return offset < children.length ? children[offset] : idx.slots.get(n)?.[offset - children.length];
        },
        parent: value => parent(asNode(value)),
        index,
        nodesFor(entity) {
            const result: SceneNode[] = [];
            const view = context.viewFor(entity) as unknown as Node3 | undefined;
            if (view && inRoot(view, root)) result.push(view);
            context.eachSlot(world, (owner, slot) => {
                if (owner === entity && inRoot(slot, root)) result.push(slot);
            });
            return result;
        },
        valid(value) {
            const n = asNode(value);
            return inRoot(n, root) && (isSlot(n) ? !!slotSnapshot(n) : !n.destroyed);
        },
        kindOf(value) { const n = asNode(value); return isSlot(n) ? 'Instance' : n.geometry ? 'Mesh3D' : 'Container3D'; },
        label(value) {
            const n = asNode(value);
            return isSlot(n) ? 'Instance ' + n.index : n.label || 'Container3D';
        },
        describe(value, entity): Json {
            const n = asNode(value), matrix = worldMatrix(n), b = worldBounds(n);
            const pose = entity ? context.readPose(entity) : undefined;
            const previous = entity ? context.readPreviousPose?.(entity) : undefined;
            const vec = (v: Vec): Json => ({ x: v.x, y: v.y, z: v.z });
            const poseDto = (v: typeof pose): Json => {
                if (!v) return null;
                return {
                    x: v.x, y: v.y, height: v.height ?? null, yaw: v.yaw ?? null,
                    pitch: v.pitch ?? null, roll: v.roll ?? null,
                    scale: typeof v.scale === 'number' ? v.scale : v.scale ? vec(v.scale) : null,
                    quaternion: v.quaternion ? { x: v.quaternion.x, y: v.quaternion.y, z: v.quaternion.z, w: v.quaternion.w } : null,
                };
            };
            const geometry = isSlot(n) ? slotSnapshot(n)?.geometry : n.geometry;
            return {
                visible: effectiveVisible(n), reason: reason(n), inViewport: context.renderer ? !!screenBounds(n) : null,
                logical: poseDto(pose), previous: poseDto(previous), alpha: context.getAlpha(),
                mapped: pose ? vec(context.mapPose(pose)) : null, previousMapped: previous ? vec(context.mapPose(previous)) : null, capturedAt: Date.now(),
                mapping: 'mapped position is evaluated from the configured reader',
                sceneWorldMatrix: matrix ? Array.from(matrix.elements) : null,
                local: isSlot(n) ? null : { position: vec(n.position), rotation: vec(n.rotation), quaternion: { x: n.quaternion.x, y: n.quaternion.y, z: n.quaternion.z, w: n.quaternion.w }, scale: vec(n.scale) },
                bounds: b ? { min: vec(b.min), max: vec(b.max) } : null, slot: isSlot(n) ? { index: n.index, current: !!slotSnapshot(n) } : null,
                geometry: geometry ? { positionValues: geometry.positions.length, ownership: 'not owned by DevTools' } : null,
                material: isSlot(n) ? { ownership: 'unknown', reason: 'no public batch material getter' }
                    : n.material ? {
                        label: n.material.label ?? n.material.name ?? '', ownership: 'not owned by DevTools',
                        alphaMode: n.material.alphaMode ?? null,
                        textures: Object.entries(n.material.textures ?? {}).slice(0, 16).map(([name, texture]) => ({
                            name, width: texture?.width ?? null, height: texture?.height ?? null,
                            label: texture?.label ?? null,
                        })),
                    } : null,
                hitPolicy: 'static triangles; billboard, skin, morph and custom shader deformation require a custom provider',
            };
        },
        screenBounds,
        axes(value) {
            const matrix = worldMatrix(asNode(value)), view = context.view;
            if (!matrix || !view) return [];
            const from = view.worldToScreen(transform({ x: 0, y: 0, z: 0 }, matrix));
            if (!from) return [];
            const result: { from: ScreenPoint; to: ScreenPoint; color: string }[] = [];
            for (const [point, color] of [
                [{ x: 1, y: 0, z: 0 }, '#ff5252'],
                [{ x: 0, y: 1, z: 0 }, '#65df70'],
                [{ x: 0, y: 0, z: 1 }, '#559cff'],
            ] as const) {
                const to = view.worldToScreen(transform(point, matrix));
                if (to) result.push({ from, to, color });
            }
            return result;
        },
        point(x, y): ScreenPoint | null {
            if (!context.renderer || !canvas?.isConnected || !context.view) return null;
            const rect = canvas.getBoundingClientRect();
            if (x < rect.left || y < rect.top || x >= rect.right || y >= rect.bottom) return null;
            const p = { x: 0, y: 0 };
            context.renderer.events.mapPositionToPoint(p, x, y);
            const viewBounds = context.view.getBounds();
            return p.x >= viewBounds.x && p.y >= viewBounds.y && p.x < viewBounds.x + viewBounds.width &&
                p.y < viewBounds.y + viewBounds.height ? p : null;
        },
        beginPick: () => picker.begin(),
        endPick: () => picker.end(),
        frame: () => picker.frame(),
        pending: () => picker.pending,
        hit(p, idx) {
            if (!context.view) return null;
            const ray: Ray = context.view.screenToRay(p);
            function* candidates(): Generator<HitCandidate> {
                const stack: Node[] = [root], seen = new Set<Node>();
                while (stack.length) {
                    const n = stack.pop()!;
                    if (seen.has(n) || !visible(n)) continue;
                    seen.add(n);
                    if (isSlot(n)) {
                        const snap = slotSnapshot(n), matrix = worldMatrix(n);
                        const slot = n.batch.items[n.index];
                        if (snap?.visible && snap.geometry && matrix && (!slot || slot.billboardMode === 'none'))
                            yield { node: n, geometry: snap.geometry, world: matrix };
                    } else {
                        if (n.geometry && !n.skeleton && !n.weights && (!n.billboardMode || n.billboardMode === 'none'))
                            yield { node: n, geometry: n.geometry, world: n.getGlobalTransform() };
                        const push = (child: Node) => {
                            if (stack.length + seen.size >= 50000) throw new Error('Scene exceeds picking limit');
                            stack.push(child);
                        };
                        for (const child of childrenOf(n)) push(child);
                        for (const child of idx.slots.get(n) ?? []) push(child as Node);
                    }
                }
            }
            return picker.hit(ray, candidates());
        },
        focus(value) {
            const b = worldBounds(asNode(value));
            if (!b || !context.focusBounds) throw new Error('Focus unavailable');
            context.focusBounds(b);
        },
    };
    return createSceneProvider(world, worldId, id, adapter);
}
