import type {
    EntityHandle,
    RendererNode,
    RendererPage,
    RendererPick,
    RendererProviderInfo,
    RendererSession,
    RendererTarget,
    RendererView,
    Json,
    Operation,
} from '@forge-ecs/devtools/protocol';
import { add, button, el, field, handleText, jsonText, note, search, select, section, copy, replaceStable } from '../dom';
import { inspectorFields } from '../inspector-fields';
import { errorText, type Context, type View } from '../types';

const wire = (v: unknown) => v as Json;
/** Scene inspection owns a short-lived renderer lease for the selected world. */
export class SceneView implements View {
    element = el('div', 'view');
    private providers: RendererProviderInfo[] = [];
    private provider?: RendererProviderInfo;
    private lease?: RendererSession;
    private disposed = false;
    private revision = 0;
    private treeRevision = 0;
    private searchTicket = 0;
    private picking = false;
    private pickTimer?: ReturnType<typeof setTimeout>;
    private heartbeat?: ReturnType<typeof setInterval>;
    private refreshing = false;
    private discovering = false;
    private discoveryAttempted = false;
    private selected?: RendererTarget;
    private pinned?: RendererTarget;
    private history: RendererTarget[] = [];
    private body = el('div', 'scene-split');
    private tree = el('div', 'scene-tree');
    private treeContent = el('div');
    private inspector = el('div', 'inspector');
    private status = el('div');
    private controls = el('div', 'toolbar scene-toolbar');
    private entityViews = el('div', 'section-body');
    private pickerButton?: HTMLButtonElement;
    private rows = new Map<string, HTMLElement[]>();
    private query = '';
    private onHide = () => {
        if (document.hidden) {
            ++this.revision;
            ++this.treeRevision;
            this.discoveryAttempted = false;
            void this.release();
            this.status.replaceChildren(note('Scene tools paused while panel is hidden.'));
        } else if (!this.disposed) void this.refresh();
    };
    private onPageHide = () => this.dispose();
    constructor(
        private ctx: Context,
        private entity?: EntityHandle,
        private initial?: RendererTarget,
    ) {
        add(
            this.element,
            el('h1', '', 'Scene'),
            this.controls,
            this.status,
            add(this.body, add(this.tree, this.entityViews, this.treeContent), this.inspector),
        );
        document.addEventListener('visibilitychange', this.onHide);
        window.addEventListener('pagehide', this.onPageHide);
    }
    private call(op: Operation, args: Record<string, Json> = {}) {
        return this.ctx.call(op, {
            owner: this.ctx.clientId,
            ...(this.lease ? { sessionId: this.lease.id } : {}),
            ...args,
        });
    }
    private async release() {
        const old = this.lease;
        this.lease = undefined;
        if (this.pickTimer) clearTimeout(this.pickTimer);
        if (this.heartbeat) clearInterval(this.heartbeat);
        this.heartbeat = undefined;
        this.picking = false;
        this.pickerButton?.setAttribute('aria-pressed', 'false');
        if (old)
            try {
                await this.ctx.call('renderer.session.close', {
                    owner: this.ctx.clientId,
                    sessionId: old.id,
                });
            } catch {
                /* Scope may already be gone. */
            }
    }
    async refresh() {
        if (this.disposed || document.hidden || this.refreshing) return;
        if (this.lease) {
            this.refreshing = true;
            const current = this.lease.id;
            try {
                await this.call('renderer.session.touch');
                const target = this.selected;
                if (target) {
                    const view = (await this.call('renderer.resolve', {
                        target: wire(target),
                    })) as unknown as RendererView | null;
                    if (view && this.lease?.id === current && this.selected === target && !this.disposed)
                        this.renderInspector(view);
                }
            } catch (e) {
                if (this.lease?.id === current) {
                    await this.release();
                    if (!this.disposed) {
                        this.lease = undefined;
                        this.status.replaceChildren(
                            note(errorText(e), 'warning'),
                            button('Reconnect scene', () => {
                                this.discoveryAttempted = false;
                                this.run(() => this.refresh());
                            }),
                        );
                    }
                }
            } finally {
                this.refreshing = false;
            }
            return;
        }
        if (this.discovering || this.discoveryAttempted) return;
        this.discovering = true;
        this.discoveryAttempted = true;
        const discoveryRevision = this.revision;
        try {
            const list = await this.call('renderer.discover');
            if (this.disposed || document.hidden || discoveryRevision !== this.revision) return;
            this.providers = Array.isArray(list) ? (list as unknown as RendererProviderInfo[]) : [];
            if (!this.providers.length) {
                this.status.replaceChildren(
                    note('No renderer providers registered for this world.'),
                    button('Retry discovery', () => {
                        this.discoveryAttempted = false;
                        this.run(() => this.refresh());
                    }),
                );
                return;
            }
            let preferred = this.providers.find((p) => p.id === this.initial?.providerId);
            if (!preferred && this.entity) {
                for (const p of this.providers) {
                    if (this.disposed || document.hidden || discoveryRevision !== this.revision) return;
                    const lease = (await this.ctx.call('renderer.session.open', {
                        owner: this.ctx.clientId,
                        providerId: p.id,
                    })) as unknown as RendererSession;
                    try {
                        const views = await this.ctx.call('renderer.views', {
                            owner: this.ctx.clientId,
                            sessionId: lease.id,
                            entity: wire(this.entity),
                        });
                        if (Array.isArray(views) && views.length) preferred = p;
                    } finally {
                        try {
                            await this.ctx.call('renderer.session.close', {
                                owner: this.ctx.clientId,
                                sessionId: lease.id,
                            });
                        } catch { /* Scope may already be gone. */ }
                    }
                    if (preferred) break;
                }
            }
            if (this.disposed || document.hidden || discoveryRevision !== this.revision) return;
            await this.open(preferred ?? this.providers[0]!);
        } catch (e) {
            if (!this.disposed)
                this.status.replaceChildren(
                    note(errorText(e), 'error'),
                    button('Retry discovery', () => {
                        this.discoveryAttempted = false;
                        this.run(() => this.refresh());
                    }),
                );
        } finally {
            this.discovering = false;
            if (!this.disposed && !document.hidden && !this.discoveryAttempted) void this.refresh();
        }
    }
    private async open(p: RendererProviderInfo) {
        const rev = ++this.revision;
        await this.release();
        if (this.disposed || rev !== this.revision) return;
        this.provider = p;
        this.selected = undefined;
        this.rows.clear();
        this.pinned = undefined;
        this.history = [];
        this.query = '';
        this.entityViews.replaceChildren();
        this.status.replaceChildren(note('Opening renderer session…'));
        const lease = (await this.call('renderer.session.open', {
            providerId: p.id,
        })) as unknown as RendererSession;
        if (this.disposed || rev !== this.revision) {
            try {
                await this.ctx.call('renderer.session.close', {
                    owner: this.ctx.clientId,
                    sessionId: lease.id,
                });
            } catch {}
            return;
        }
        this.lease = lease;
        this.heartbeat = setInterval(() => {
            if (!document.hidden) void this.refresh();
        }, 10000);
        this.status.replaceChildren();
        const picker = select(
            this.providers.map((x) => ({ value: x.id, label: x.label })),
            p.id,
            (id) => {
                const next = this.providers.find((x) => x.id === id);
                if (next) this.run(() => this.open(next));
            },
        );
        this.controls.replaceChildren(field('Renderer', picker));
        this.pickerButton = undefined;
        if (p.capabilities.pick) this.controls.append(this.pickerButton = this.pickButton());
        this.controls.append(
            search('Search entire scene', (q) => {
                this.query = q;
                const ticket = ++this.searchTicket;
                setTimeout(() => {
                    if (!this.disposed && ticket === this.searchTicket) this.run(() => this.loadTree());
                }, 180);
            }),
        );
        await this.loadTree();
        if (this.entity) {
            const views = await this.call('renderer.views', { entity: wire(this.entity) });
            if (this.disposed) return;
            const box = this.entityViews;
            box.replaceChildren();
            box.append(el('h3', '', 'Renderer views for this entity'));
            const items = (Array.isArray(views) ? views : []) as unknown as RendererView[];
            for (const v of items) {
                const row = this.sceneRow(v.target, v.label, v.kind === v.label ? '' : v.kind);
                const b = row.querySelector('button')!;
                b.dataset.nodeId = v.target.nodeId;
                box.append(row);
            }
            if (!Array.isArray(views) || !views.length) box.append(note('No views in this renderer.'));
            if (!this.initial && items.length) {
                const first = items.find((v) => v.visible) ?? items[0]!;
                await this.choose(first.target);
            }
        }
        if (this.initial?.providerId === p.id) {
            const t = this.initial;
            this.initial = undefined;
            await this.choose(t);
        }
    }
    private run(fn: () => Promise<void>) {
        void fn().catch((e) => {
            if (!this.disposed) this.status.replaceChildren(note(errorText(e), 'error'));
        });
    }
    private async loadTree() {
        const rev = ++this.treeRevision;
        for (const [id, rows] of this.rows) {
            const retained = rows.filter((row) => this.entityViews.contains(row));
            if (retained.length) this.rows.set(id, retained);
            else this.rows.delete(id);
        }
        const area = el('div');
        this.treeContent.replaceChildren(el('h2', '', this.query ? 'Search results' : 'Scene tree'), area);
        await this.loadPage(area, undefined, undefined, rev);
    }
    private async loadPage(area: HTMLElement, nodeId?: string, cursor?: string, rev = this.treeRevision) {
        const args: Record<string, Json> = { limit: this.ctx.settings.limit };
        if (cursor) args.cursor = cursor;
        let op: Operation = 'renderer.children';
        if (this.query) {
            op = 'renderer.search';
            args.query = this.query;
        } else if (nodeId) args.nodeId = nodeId;
        const page = (await this.call(op, args)) as unknown as RendererPage;
        if (this.disposed || rev !== this.treeRevision || !area.isConnected) return;
        for (const n of page.items) {
            const row = this.sceneRow(
                n.target, n.label,
                [n.kind !== n.label ? n.kind : '', n.target.entity ? handleText(n.target.entity) : '', n.owned ? '' : 'unowned']
                    .filter(Boolean).join(' · '),
            );
            const children = el('div', 'scene-children');
            if (n.hasChildren && !this.query) {
                let loaded = false;
                const expand = button('+', () => {
                    children.hidden = !children.hidden;
                    expand.textContent = children.hidden ? '+' : '−';
                    expand.setAttribute('aria-expanded', String(!children.hidden));
                    if (!loaded) {
                        loaded = true;
                        this.run(() => this.loadPage(children, n.target.nodeId, undefined, rev));
                    }
                }, 'icon-button scene-expand');
                expand.setAttribute('aria-expanded', 'false');
                expand.setAttribute('aria-label', 'Expand ' + n.label);
                children.hidden = true;
                row.prepend(expand);
            }
            if (n.target.entity) {
                const actions = el('div', 'master-row-actions');
                const link = button('↗', () => this.ctx.selectEntity(n.target.entity!), 'icon-button');
                link.title = 'Open entity ' + handleText(n.target.entity);
                link.setAttribute('aria-label', link.title);
                actions.append(link);
                row.append(actions);
            }
            add(area, row, children);
        }
        if (page.costWarning) area.append(note(page.costWarning, 'warning'));
        if (!page.items.length && !cursor) area.append(note('No objects found.'));
        if (page.nextCursor) {
            const more = button('Load more', () => {
                more.remove();
                this.run(() => this.loadPage(area, nodeId, page.nextCursor!, rev));
            });
            area.append(more);
        }
    }
    private sceneRow(t: RendererTarget, label: string, meta: string) {
        const row = el('div', 'master-row scene-row');
        const main = button('', () => this.run(() => this.choose(t)), 'master-row-title');
        add(main, el('span', 'master-row-title-text', label), el('span', 'master-row-meta', meta));
        row.append(main);
        const list = this.rows.get(t.nodeId) ?? [];
        list.push(row);
        this.rows.set(t.nodeId, list);
        this.markRow(row, this.selected?.nodeId === t.nodeId);
        return row;
    }
    private markRow(row: HTMLElement, selected: boolean) {
        row.classList.toggle('selected', selected);
        row.querySelector('.master-row-title')?.setAttribute('aria-pressed', String(selected));
    }
    private async choose(t: RendererTarget, remember = true) {
        const rev = ++this.revision;
        const v = (await this.call('renderer.resolve', {
            target: wire(t),
        })) as unknown as RendererView | null;
        if (!v || this.disposed || rev !== this.revision) return;
        if (remember && this.selected) this.history.push(this.selected);
        if (this.history.length > 50) this.history.shift();
        this.selected = t;
        for (const [id, rows] of this.rows)
            for (const row of rows) this.markRow(row, id === t.nodeId);
        this.rows.get(t.nodeId)?.find((row) => this.tree.contains(row))?.scrollIntoView?.({ block: 'nearest' });
        if (this.provider?.capabilities.highlight) await this.call('renderer.highlight', { target: wire(t) });
        if (this.disposed || rev !== this.revision) return;
        this.renderInspector(v);
    }
    private tool(label: string, icon: string, action: () => void) {
        const b = button('', action, 'icon-text-button');
        b.title = label;
        b.setAttribute('aria-label', label);
        const mark = el('span', 'scene-icon', icon);
        mark.setAttribute('aria-hidden', 'true');
        add(b, mark, el('span', '', label));
        return b;
    }
    private pickButton() {
        const label = 'Pick object on canvas';
        const b = button('', () => this.run(() => this.togglePick()), 'icon-button');
        b.title = label + ' (Esc to cancel)';
        b.setAttribute('aria-label', label);
        b.setAttribute('aria-pressed', 'false');
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 16 16');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '1.4');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M6 2H2v4m8-4h4v4M2 10v4h4m4-1-2-9 7 6-4 0-1 3z');
        svg.append(path);
        b.append(svg);
        return b;
    }
    private renderInspector(v: RendererView) {
        const t = v.target;
        const actions = el('div', 'toolbar');
        if (t.entity)
            actions.append(
                this.tool('Open entity ' + handleText(t.entity), '↗', () =>
                    this.ctx.selectEntity(t.entity!),
                ),
            );
        if (this.provider?.capabilities.focus)
            actions.append(
                this.tool('Frame in camera', '⌖', () =>
                    this.run(async () => {
                        await this.call('renderer.focus', { target: wire(t) });
                    }),
                ),
            );
        actions.append(
            this.tool(this.pinned ? 'Unpin' : 'Pin', '◇', () => {
                this.pinned = this.pinned ? undefined : t;
                this.renderInspector(v);
            }),
        );
        if (this.pinned)
            actions.append(this.tool('Return to pin', '↶', () => this.run(() => this.choose(this.pinned!))));
        if (this.history.length)
            actions.append(
                this.tool('Previous view', '↩', () =>
                    this.run(() => this.choose(this.history.pop()!, false)),
                ),
            );
        actions.append(
            this.tool('Clear highlight', '×', () =>
                this.run(async () => {
                    await this.call('renderer.clear');
                }),
            ),
        );
        const content = el('div', 'scene-details');
        const details =
            v.details && typeof v.details === 'object' && !Array.isArray(v.details)
                ? (v.details as Record<string, Json>)
                : {};
        const groups: [string, string[]][] = [
            [
                'Transforms',
                [
                    'logical',
                    'previous',
                    'alpha',
                    'mapping',
                    'mapped',
                    'previousMapped',
                    'local',
                    'world',
                    'renderedWorldMatrix',
                    'sceneWorldMatrix',
                    'capturedAt',
                ],
            ],
            ['Visibility and diagnostics', ['visible', 'reason', 'bounds', 'hitPolicy']],
            ['Textures', ['texture', 'textures']],
            ['Materials', ['material', 'materials']],
            ['Geometry', ['geometry', 'geometries']],
            ['Batch slot', ['slot', 'batch']],
        ];
        const used = new Set<string>();
        const rows = (keys: string[]) => {
            const present = keys.filter(key => key in details);
            for (const key of present) used.add(key);
            return inspectorFields(details, present);
        };
        for (const [label, keys] of groups) {
            if (!keys.some((k) => k in details)) continue;
            const group = section(label, rows(keys), true);
            group.dataset.foldKey = 'renderer:' + label;
            content.append(group);
        }
        const rest = Object.keys(details).filter((k) => !used.has(k));
        if (rest.length) content.append(section('Other details', rows(rest), false));
        const raw = el('div');
        add(
            raw,
            button('Copy JSON', () => copy(jsonText(v.details))),
            el('pre', 'mono', jsonText(v.details)),
        );
        content.append(section('Raw data', raw, false));
        const panel = el('div', 'scene-inspector-content');
        panel.dataset.foldScope = JSON.stringify([t.providerId, t.generation, t.nodeId, t.entity]);
        add(panel,
            el('h2', '', v.label),
            note(v.kind + ' · ' + (v.visible ? 'visible' : 'hidden')),
            actions,
            content,
        );
        replaceStable(this.inspector, panel);
    }
    private async togglePick() {
        if (this.picking) {
            await this.stopPick();
            return;
        }
        await this.call('renderer.pick.start');
        if (this.disposed) return;
        this.picking = true;
        this.pickerButton?.setAttribute('aria-pressed', 'true');
        this.status.replaceChildren(
            note('Picking on canvas. Press Escape to cancel.'),
            button('Cancel pick', () => this.run(() => this.stopPick())),
        );
        const poll = async () => {
            if (!this.picking || this.disposed) return;
            let pick: RendererPick;
            try {
                pick = (await this.call('renderer.pick.poll')) as unknown as RendererPick;
            } catch (e) {
                try {
                    await this.stopPick();
                } finally {
                    throw e;
                }
            }
            if (!this.picking || this.disposed) return;
            if (pick.state === 'hover' && pick.label)
                this.status.replaceChildren(
                    note('Hover: ' + pick.label),
                    button('Cancel pick', () => this.run(() => this.stopPick())),
                );
            if (pick.state === 'selected' || pick.state === 'cancelled') {
                await this.stopPick();
                if (pick.state === 'selected' && pick.target) await this.choose(pick.target);
                return;
            }
            this.pickTimer = setTimeout(() => this.run(poll), 100);
        };
        this.run(poll);
    }
    private async stopPick() {
        this.picking = false;
        this.pickerButton?.setAttribute('aria-pressed', 'false');
        if (this.pickTimer) clearTimeout(this.pickTimer);
        await this.call('renderer.pick.stop');
        if (!this.disposed) this.status.replaceChildren();
    }
    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        ++this.revision;
        document.removeEventListener('visibilitychange', this.onHide);
        window.removeEventListener('pagehide', this.onPageHide);
        void this.release();
    }
}
