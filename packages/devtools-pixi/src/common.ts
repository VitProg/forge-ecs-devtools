import { acquirePointerShield, type PointerFeatures } from './input-shield.js';
import type { Entity, World } from '@forge-ecs/core';
import type { EntityHandle, Json, RendererNode, RendererPage, RendererPick, RendererProviderInfo, RendererTarget, RendererView } from '@forge-ecs/devtools/protocol';
import type { RendererProvider, RendererProviderSession } from '@forge-ecs/devtools';

export type SceneNode = object;
export interface ScreenPoint { x: number; y: number }
export interface ScreenRect extends ScreenPoint { width: number; height: number }
export interface SceneIndex {
    owners: Map<SceneNode, Entity>;
    slots: Map<SceneNode, SceneNode[]>;
}
/** Session-owned optional GPU highlight. */
export interface SceneHighlight {
    update(node: SceneNode): boolean;
    dispose(): void;
}

/** Public rendering operations used by the session. No operation runs at idle. */
export interface SceneAdapter {
    readonly kind: string;
    readonly root: SceneNode;
    readonly canvas?: HTMLCanvasElement;
    readonly canFocus: boolean;
    readonly screenSize?: { width: number; height: number };
    readonly pointerFeatures?: PointerFeatures;
    createHighlight?(): SceneHighlight;
    active(): boolean;
    children(node: SceneNode, index: SceneIndex): readonly SceneNode[];
    childCount?(node: SceneNode, index: SceneIndex): number;
    childAt?(node: SceneNode, index: SceneIndex, offset: number): SceneNode | undefined;
    parent(node: SceneNode): SceneNode | null;
    index(): SceneIndex;
    nodesFor(entity: Entity): readonly SceneNode[];
    valid(node: SceneNode): boolean;
    label(node: SceneNode): string;
    kindOf?(node: SceneNode): string;
    describe(node: SceneNode, entity?: Entity): Json;
    screenBounds(node: SceneNode): ScreenRect | null;
    axes?(node: SceneNode): { from: ScreenPoint; to: ScreenPoint; color: string }[];
    point(clientX: number, clientY: number): ScreenPoint | null;
    hit(point: ScreenPoint, index: SceneIndex): SceneNode | null;
    beginPick?(): void;
    endPick?(): void;
    frame?(): void;
    pending?(): boolean;
    focus(node: SceneNode): void;
}

const identity = (e: Entity) => [e.epoch, e.id, e.generation].join(':');
const handle = (worldId: string, e: Entity): EntityHandle => ({ worldId, epoch: e.epoch, id: e.id, generation: e.generation });

/** Creates an independently disposable provider for one world and one canvas context. */
export function createSceneProvider(world: World, worldId: string, id: string, adapter: SceneAdapter): RendererProvider {
    const info: RendererProviderInfo = {
        id, kind: adapter.kind, label: adapter.kind,
        capabilities: { pick: !!adapter.canvas, highlight: !!adapter.canvas, focus: adapter.canFocus, batch: adapter.kind === 'pixi-3d' },
    };
    return {
        describe: () => info,
        beginSession: () => {
            let disposed = false, revision = 0, serial = 0, epoch: number | undefined;
            let pick: RendererPick = { revision, state: 'waiting' };
            let picking = false, overlay: HTMLCanvasElement | undefined;
            let highlighted: SceneNode | null = null;
            let highlight: SceneHighlight | undefined;
            let highlightTarget: RendererTarget | null = null;
            const records = new Map<string, { node: SceneNode; owner?: string; generation: number }>();
            let ids = new WeakMap<SceneNode, string>();
            const assertLive = () => {
                if (disposed || !adapter.active() || world.isDisposed) throw new Error('Renderer session is no longer live');
                const current = world.entityEpoch;
                if (epoch !== current) {
                    stop();
                    epoch = current;
                    records.clear();
                    ids = new WeakMap();
                    highlighted = null;
                }
            };
            const ownerOf = (node: SceneNode, index: SceneIndex): Entity | undefined => {
                const seen = new Set<SceneNode>();
                let current: SceneNode | null = node;
                while (current && !seen.has(current)) {
                    seen.add(current);
                    const owner = index.owners.get(current);
                    if (owner?.isAlive) return owner;
                    if (current === adapter.root) break;
                    current = adapter.parent(current);
                }
                return undefined;
            };
            const target = (node: SceneNode, index: SceneIndex): RendererTarget => {
                const owner = ownerOf(node, index);
                const key = owner ? identity(owner) : undefined;
                let nodeId = ids.get(node);
                if (!nodeId || records.get(nodeId)?.owner !== key) {
                    if (records.size >= 50000) throw new Error('Renderer node limit reached');
                    nodeId = 'n' + ++serial;
                    ids.set(node, nodeId);
                    records.set(nodeId, { node, ...(key ? { owner: key } : {}), generation: serial });
                }
                const record = records.get(nodeId)!;
                return { providerId: id, nodeId, generation: record.generation, ...(owner ? { entity: handle(worldId, owner) } : {}) };
            };
            const childCount = (node: SceneNode, index: SceneIndex) => adapter.childCount?.(node, index) ?? adapter.children(node, index).length;
            const childAt = (node: SceneNode, index: SceneIndex, offset: number) => adapter.childAt
                ? adapter.childAt(node, index, offset) : adapter.children(node, index)[offset];
            const nodeInfo =(node: SceneNode, index: SceneIndex): RendererNode => ({
                target: target(node, index), label: adapter.label(node).slice(0, 512),
                kind: (adapter.kindOf?.(node) ?? adapter.kind).slice(0, 128), hasChildren: childCount(node, index) > 0,
                owned: !!ownerOf(node, index),
            });
            const resolve = (nodeId: string, index: SceneIndex): SceneNode | null => {
                const record = records.get(nodeId);
                if (!record || !adapter.valid(record.node)) return null;
                const owner = ownerOf(record.node, index);
                return (owner ? identity(owner) : undefined) === record.owner ? record.node : null;
            };
            const checked = (t: RendererTarget, index: SceneIndex): SceneNode => {
                if (t.providerId !== id || records.get(t.nodeId)?.generation !== t.generation) throw new Error('Stale renderer target');
                const node = resolve(t.nodeId, index);
                if (!node) throw new Error('Stale renderer target');
                const actual = target(node, index);
                if (JSON.stringify(actual.entity) !== JSON.stringify(t.entity)) throw new Error('Stale renderer owner');
                return node;
            };
            const draw = (node: SceneNode | null) => {
                const canvas = adapter.canvas;
                if (!node) {
                    highlight?.dispose(); highlight = undefined;
                    overlay?.remove(); overlay = undefined; return;
                }
                if (!canvas || typeof document === 'undefined') return;
                const rect = adapter.screenBounds(node);
                if (!rect) {
                    highlight?.dispose(); highlight = undefined;
                    overlay?.remove(); overlay = undefined; return;
                }
                if (!highlight && adapter.createHighlight) highlight = adapter.createHighlight();
                const outlined = highlight?.update(node) ?? false;
                if (!overlay) {
                    overlay = document.createElement('canvas');
                    Object.assign(overlay.style, { position: 'fixed', pointerEvents: 'none', zIndex: '2147483647' });
                    document.body.appendChild(overlay);
                }
                const box = canvas.getBoundingClientRect();
                const width = adapter.screenSize?.width || canvas.clientWidth || box.width, height = adapter.screenSize?.height || canvas.clientHeight || box.height;
                overlay.width = Math.max(1, Math.round(box.width));
                overlay.height = Math.max(1, Math.round(box.height));
                Object.assign(overlay.style, { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' });
                const ctx = overlay.getContext('2d');
                if (!ctx || !width || !height) return;
                const sx = box.width / width, sy = box.height / height;
                ctx.strokeStyle = '#42d8ff'; ctx.lineWidth = 2;
                if (!outlined) ctx.strokeRect(rect.x * sx, rect.y * sy, rect.width * sx, rect.height * sy);
                for (const axis of adapter.axes?.(node) ?? []) {
                    ctx.strokeStyle = axis.color;
                    ctx.beginPath(); ctx.moveTo(axis.from.x * sx, axis.from.y * sy);
                    ctx.lineTo(axis.to.x * sx, axis.to.y * sy); ctx.stroke();
                }
                ctx.font = '12px sans-serif'; ctx.fillStyle = '#42d8ff';
                ctx.fillText(adapter.label(node).slice(0, 80), Math.max(2, rect.x * sx), Math.max(14, rect.y * sy - 4));
            };
            let frameId = 0, releaseTimer: ReturnType<typeof setTimeout> | undefined;
            let position: { x: number; y: number; commit: boolean } | undefined;
            let consuming = false;
            let releaseShield: (() => void) | undefined;
            let cancelAfterGesture = false;
            const swallow = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); };
            const stop = () => {
                if (typeof window !== 'undefined') {
                    const c = adapter.canvas;
                    window.removeEventListener('pointermove', move, true);
                    window.removeEventListener('pointerdown', down, true);
                    window.removeEventListener('contextmenu', localSwallow, true);
                    window.removeEventListener('pointerup', up, true);
                    window.removeEventListener('pointercancel', cancel, true);
                    window.removeEventListener('click', click, true);
                    window.removeEventListener('dblclick', localSwallow, true);
                    window.removeEventListener('auxclick', localSwallow, true);
                    window.removeEventListener('keydown', key, true);
                    window.removeEventListener('blur', cancel, true);
                    if (frameId) window.cancelAnimationFrame(frameId);
                }
                if (releaseTimer) clearTimeout(releaseTimer);
                frameId = 0; releaseTimer = undefined; position = undefined; consuming = false; cancelAfterGesture = false;
                releaseShield?.(); releaseShield = undefined;
                if (picking) adapter.endPick?.();
                picking = false; highlighted = null; highlightTarget = null; draw(null);
            };
            const tick = () => {
                frameId = 0;
                if (disposed || !adapter.active() || world.isDisposed || world.entityEpoch !== epoch || !adapter.canvas?.isConnected) {
                    cancel(); records.clear(); ids = new WeakMap(); return;
                }
                try {
                    adapter.frame?.();
                    if (picking && position) {
                        const p = adapter.point(position.x, position.y);
                        const index = adapter.index();
                        const node = p ? adapter.hit(p, index) : null;
                        if (!adapter.pending?.()) {
                            const t = node ? target(node, index) : undefined;
                            const state = position.commit && !consuming ? 'selected' : 'hover';
                            const label = node ? adapter.label(node).slice(0, 512) : undefined;
                            if (pick.state !== state || pick.target?.nodeId !== t?.nodeId || pick.label !== label)
                                pick = { revision: ++revision, state, ...(t ? { target: t, label: label! } : {}) };
                            highlighted = node; highlightTarget = t ?? null;
                            if (state === 'selected') { stop(); return; }
                        }
                    }
                    if (highlightTarget) { try { checked(highlightTarget, adapter.index()); } catch { highlighted = null; highlightTarget = null; } }
                    draw(highlighted);
                } catch (error) {
                    cancel();
                    if (error instanceof Error) pick.label = error.message.slice(0, 256);
                    return;
                }
                schedule();
            };
            const schedule = () => {
                if (!frameId && typeof window !== 'undefined' && (picking || highlighted))
                    frameId = window.requestAnimationFrame(tick);
            };
            const onCanvas = (e: Event) => !!adapter.canvas && (e.target === adapter.canvas || e.composedPath().includes(adapter.canvas));
            const localSwallow = (e: Event) => { if (consuming || onCanvas(e)) swallow(e); };
            const move = (e: PointerEvent) => {
                if (!consuming && !onCanvas(e)) return;
                swallow(e);
                if (!consuming && !position?.commit) position = { x: e.clientX, y: e.clientY, commit: false };
                schedule();
            };
            const down = (e: PointerEvent) => {
                if (!onCanvas(e)) return;
                swallow(e);
                if (e.button !== 0) return;
                consuming = true;
                position = { x: e.clientX, y: e.clientY, commit: true };

                schedule();
            };
            const up = (e: PointerEvent) => {
                if (!consuming && !onCanvas(e)) return;
                swallow(e);
                if (consuming) {
                    if (releaseTimer) clearTimeout(releaseTimer);
                    releaseTimer = setTimeout(finishGesture, 500);
                }
            };
            const finishGesture = () => {
                if (releaseTimer) clearTimeout(releaseTimer);
                releaseTimer = undefined; consuming = false;
                if (cancelAfterGesture) { stop(); return; }
                schedule();
            };
            const click = (e: MouseEvent) => { if (consuming) { swallow(e); finishGesture(); } };
            const cancel = () => { stop(); pick = { revision: ++revision, state: 'cancelled' }; };
            const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { swallow(e); cancel(); } };
            const page = (count: number, at: (offset: number) => SceneNode | undefined, scope: string, cursor?: string, limit = 100): RendererPage => {
                if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200) throw new Error('Invalid page limit');
                const prefix = encodeURIComponent(scope) + ':';
                if (cursor !== undefined && (!cursor.startsWith(prefix) || !/^[0-9]+$/.test(cursor.slice(prefix.length)))) throw new Error('Invalid cursor scope');
                const offset = cursor === undefined ? 0 : Number(cursor.slice(prefix.length));
                if (!Number.isSafeInteger(offset) || offset < 0 || offset > count) throw new Error('Invalid cursor');
                const index = adapter.index();
                const items: RendererNode[] = [];
                for (let i = offset; i < Math.min(count, offset + limit); i++) {
                    const node = at(i);
                    if (node && adapter.valid(node)) items.push(nodeInfo(node, index));
                }
                const next = offset + limit;
                return { items, nextCursor: next < count ? prefix + String(next) : null, hasMore: next < count, total: count };
            };
            const view = (node: SceneNode, index: SceneIndex): RendererView => ({
                target: target(node, index), label: adapter.label(node).slice(0, 512),
                kind: adapter.kindOf?.(node) ?? adapter.kind, visible: adapter.screenBounds(node) !== null,
                details: adapter.describe(node, ownerOf(node, index)),
            });
            const session: RendererProviderSession = {
                inspectViews(entity) {
                    assertLive();
                    if (entity.worldId !== worldId) throw new Error('Wrong world');
                    const e = world.resolve(world.makeGid(entity.id, entity.generation, entity.epoch));
                    if (!e) return [];
                    const index = adapter.index();
                    return adapter.nodesFor(e).filter(n => adapter.valid(n)).map(n => view(n, index));
                },
                children(nodeId, cursor, limit) {
                    assertLive();
                    const index = adapter.index();
                    const node = nodeId ? resolve(nodeId, index) : adapter.root;
                    if (!node) throw new Error('Stale renderer node');
                    return page(childCount(node, index), i => childAt(node, index, i), 'children:' + (nodeId ?? 'root') + ':' + epoch, cursor, limit);
                },
                search(query, cursor, limit) {
                    assertLive();
                    if (query.length > 256) throw new Error('Invalid search');
                    const index = adapter.index(), matches: SceneNode[] = [], stack = [adapter.root], seen = new Set<SceneNode>();
                    const needle = query.toLowerCase();
                    let truncated = false;
                    while (stack.length && seen.size < 50000) {
                        const node = stack.pop()!;
                        if (seen.has(node) || !adapter.valid(node)) continue;
                        seen.add(node);
                        if (adapter.label(node).toLowerCase().includes(needle)) matches.push(node);
                        for (let i = 0, count = childCount(node, index); i < count; i++) {
                            if (stack.length + seen.size >= 50000) { truncated = true; break; }
                            const child = childAt(node, index, i); if (child) stack.push(child);
                        }
                    }
                    const result = page(matches.length, i => matches[i], 'search:' + query + ':' + epoch, cursor, limit);
                    if (stack.length || truncated) { result.costWarning = 'Search limited to 50000 nodes'; delete result.total; }
                    return result;
                },
                resolve(nodeId) { assertLive(); const index = adapter.index(), node = resolve(nodeId, index); return node ? view(node, index) : null; },
                startPick() {
                    assertLive(); stop();
                    const c = adapter.canvas;
                    if (!c || typeof window === 'undefined' || !c.isConnected) throw new Error('Canvas unavailable');
                    releaseShield = acquirePointerShield(c, adapter.pointerFeatures);
                    picking = true;
                    try { adapter.beginPick?.(); } catch (error) { stop(); throw error; }
                    pick = { revision: ++revision, state: 'waiting' };
                    window.addEventListener('pointermove', move, true); window.addEventListener('pointerdown', down, true);
                    window.addEventListener('contextmenu', localSwallow, true);
                    window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', cancel, true);
                    window.addEventListener('click', click, true); window.addEventListener('dblclick', localSwallow, true);
                    window.addEventListener('auxclick', localSwallow, true);
                    window.addEventListener('keydown', key, true); window.addEventListener('blur', cancel, true);
                    schedule();
                },
                pollPick() { assertLive(); return pick; },
                stopPick() {
                    if (consuming) { cancelAfterGesture = true; position = undefined; pick = { revision: ++revision, state: 'cancelled' }; }
                    else stop();
                },
                highlight(t) { assertLive(); highlighted = checked(t, adapter.index()); highlightTarget = t; draw(highlighted); schedule(); },
                clearHighlight() { highlighted = null; highlightTarget = null; draw(null); },
                focus(t) { assertLive(); if (!adapter.canFocus) throw new Error('Focus unavailable'); adapter.focus(checked(t, adapter.index())); },
                dispose() { if (disposed) return; stop(); disposed = true; records.clear(); ids = new WeakMap(); },
            };
            return session;
        },
    };
}
