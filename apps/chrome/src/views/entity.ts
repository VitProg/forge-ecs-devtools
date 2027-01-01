import { PageHistory } from '../page-history';
import { descriptorPicker, descriptorChip } from '../descriptor-picker';
import type {
    EntityHandle,
    EntitySummary,
    EntityDetail,
    DescriptorInfo,
    QueryNode,
    Json,
    ValueNode,
} from '@forge-ecs/devtools/protocol';
import {
    el,
    add,
    button,
    search,
    select,
    field,
    note,
    section,
    valueTree,
    handleKey,
    handleText,
    copy,
    replaceStable,
    jsonText,
} from '../dom';
import { page, paging, provenance, split, entityLink, heading, enableListNavigation } from './shared';
import { record, asArray, errorText, type Context, type View } from '../types';

export function detailView(ctx: Context, raw: unknown): HTMLElement {
    const d = raw as EntityDetail;
    const box = el('div', 'inspector');
    if (!d?.handle) return add(box, note('Entity details unavailable', 'error'));
    add(
        box,
        el('h2', '', d.label || handleText(d.handle)),
        el('p', 'mono muted', handleText(d.handle)),
        button('Copy handle', () => copy(jsonText(d.handle))),
    );
    if (!d.alive) return add(box, note('Entity no longer exists in this scope', 'warning'));
    box.append(section(
        'Renderer views',
        add(el('div', 'section-body'),
            note('Inspect renderer objects associated with this entity in Scene.'),
            button('Inspect entity views in scene', () => ctx.openScene(d.handle))),
        true,
    ));
    const descriptors = new Map(ctx.descriptors.map((x) => [x.id, x]));
    for (const c of asArray<EntityDetail['components'][number]>(d.components)) {
        const descriptor = descriptors.get(c.descriptorId);
        const content = el('div', 'section-body');
        if (c.numeric) {
            const table = el('table');
            const head = el('tr');
            for (const s of ['Field', 'Type', 'Value']) head.append(el('th', '', s));
            table.append(head);
            for (const n of c.numeric) {
                const tr = el('tr');
                add(
                    tr,
                    el('td', '', n.field),
                    el('td', 'mono', n.type),
                    el(
                        'td',
                        'mono',
                        n.special ??
                            (n.value !== null && Number.isFinite(n.value)
                                ? Number(n.value.toPrecision(ctx.settings.precision)).toString()
                                : String(n.value)),
                    ),
                );
                table.append(tr);
            }
            add(
                content,
                table,
                button('Copy raw values', () => copy(jsonText(c.numeric))),
            );
        }
        if (c.value)
            add(
                content,
                valueTree(c.value, (h) => ctx.selectEntity(h)),
            );
        if (c.multi || c.relations) {
            const area = el('div');
            let direction: 'outgoing' | 'incoming' = 'outgoing';
            type Part = EntityDetail['components'][number];
            let history = new PageHistory<Part>(
                c,
                (p) => (p.multi ?? p.relations)?.nextCursor ?? null,
                c.revision ?? '',
            );
            let seq = 0;
            let cRevision = c.revision ?? '';
            const fetchPart = async (cursor?: string): Promise<Part> => {
                const raw = await ctx.call('inspectEntity', {
                    handle: d.handle as unknown as Json,
                    descriptorId: c.descriptorId,
                    sections: [c.multi ? 'multi' : 'relations'],
                    direction,
                    limit: ctx.settings.limit,
                    ...(cursor ? { cursor } : {}),
                });
                const detail = raw as unknown as EntityDetail;
                const part = detail.components?.[0];
                if (!detail.alive || !part) throw Error('Entity or section unavailable');
                return part;
            };
            const version = async (): Promise<string> => {
                if (c.multi) {
                    const part = await fetchPart();
                    return part.revision ?? '';
                }
                const world = record(await ctx.call('describeWorld'));
                if (typeof world.epoch === 'number' && world.epoch !== d.handle.epoch)
                    throw Error('Entity epoch changed. Reload to continue.');
                return typeof world.structuralVersion === 'number' ? String(world.structuralVersion) : '';
            };
            const checked = async (cursor: string): Promise<Part> => {
                if (!history.atStart) {
                    const part = await fetchPart(cursor);
                    if (part.revision !== cRevision) throw Error('Section changed. Reload to continue.');
                    return part;
                }
                const first = await fetchPart();
                if (first.revision !== cRevision) throw Error('Section changed. Reload to continue.');
                const fresh = (first.multi ?? first.relations)?.nextCursor;
                if (!fresh) throw Error('Section changed. Reload to continue.');
                const part = await fetchPart(fresh);
                if (part.revision !== cRevision) throw Error('Section changed. Reload to continue.');
                return part;
            };
            const render = (part: Part) => {
                area.replaceChildren();
                const p = part.multi ?? part.relations;
                if (!p) {
                    area.append(note('Section not captured'));
                    return;
                }
                area.append(
                    note(
                        (part.multi ? 'Multi' : direction + ' relation') +
                            ' · ' +
                            (p.total ?? 'Unknown') +
                            ' records',
                    ),
                );
                if (p.source === 'untracked-index')
                    area.append(note('Indices are not stable record identities.', 'warning'));
                if (p.costWarning) area.append(note(p.costWarning, 'warning'));
                if (part.multi)
                    part.multi.items.forEach((v, i) =>
                        area.append(
                            section(
                                'Record ' + i,
                                valueTree(v, (h) => ctx.selectEntity(h)),
                                ctx.settings.expand,
                            ),
                        ),
                    );
                if (part.relations) for (const h of part.relations.items) area.append(entityLink(ctx, h));
                const move = (delta: -1 | 1) => {
                    const ticket = ++seq;
                    area.replaceChildren(note('Loading section…'));
                    void history
                        .move(delta, checked, version)
                        .then((page) => {
                            if (ticket === seq) render(page);
                        })
                        .catch((error) => {
                            if (ticket === seq)
                                area.replaceChildren(
                                    note(errorText(error), 'warning'),
                                    button('Reload section', reload),
                                );
                        });
                };
                const prev = button('Previous', () => move(-1));
                prev.disabled = !history.canPrevious;
                const next = button('Next', () => move(1));
                next.disabled = !history.canNext;
                if (history.dropped)
                    area.append(note(history.dropped + ' earlier pages evicted from local history.'));
                area.append(add(el('div', 'pager'), prev, next));
            };
            const reload = () => {
                const ticket = ++seq;
                area.replaceChildren(note('Loading section…'));
                void fetchPart()
                    .then((part) => {
                        if (ticket !== seq) return;
                        cRevision = part.revision ?? '';
                        history = new PageHistory<Part>(
                            part,
                            (p) => (p.multi ?? p.relations)?.nextCursor ?? null,
                            cRevision,
                        );
                        render(part);
                    })
                    .catch((error) => {
                        if (ticket === seq)
                            area.replaceChildren(
                                note(errorText(error), 'warning'),
                                button('Reload section', reload),
                            );
                    });
            };
            if (c.relations) {
                const dir = select(
                    ['outgoing', 'incoming'].map((v) => ({ value: v, label: v })),
                    direction,
                    (v) => {
                        direction = v as typeof direction;
                        reload();
                    },
                );
                content.append(field('Direction', dir));
            }
            render(c);
            content.append(area);
            if (c.relations) {
                const graph = el('div');
                const depth = select(
                    [1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) })),
                    '1',
                    () => {},
                );
                add(
                    content,
                    field('Graph depth (outgoing)', depth),
                    button('Inspect graph', () => {
                        graph.replaceChildren(note('Loading graph…'));
                        void ctx
                            .call('inspectGraph', {
                                handle: d.handle as unknown as Json,
                                relationId: c.descriptorId,
                                maxDepth: Number(depth.value),
                                maxNodes: 40,
                                maxEdges: 80,
                            })
                            .then((raw) => {
                                const g = record(raw);
                                const nodes = asArray<EntityHandle>(g.nodes),
                                    edges = asArray<{
                                        from: EntityHandle;
                                        to: EntityHandle;
                                        relationId: string;
                                    }>(g.edges);
                                const view = el('div', 'graph');
                                for (const h of nodes) {
                                    const item = el('div', 'graph-node');
                                    add(item, entityLink(ctx, h));
                                    for (const edge of edges.filter(
                                        (e) => handleKey(e.from) === handleKey(h),
                                    ))
                                        add(item, el('span', 'muted', ' → '), entityLink(ctx, edge.to));
                                    view.append(item);
                                }
                                if (g.truncated)
                                    view.append(note('Graph limited by traversal budget', 'warning'));
                                graph.replaceChildren(view);
                            })
                            .catch((e) => graph.replaceChildren(note(errorText(e), 'error')));
                    }),
                    graph,
                );
            }
        }
        if (!c.numeric && !c.value && !c.multi && !c.relations)
            content.append(note(descriptor?.kind === 'tag' ? 'Tag present' : 'Not captured'));
        const group = section(
            (descriptor?.label ?? c.descriptorId) + ' · ' + (descriptor?.kind ?? 'component'),
            content,
            ctx.settings.expand,
        );
        group.dataset.foldKey = 'component:' + c.descriptorId;
        if (descriptor?.description) {
            group.querySelector('summary')!.title = descriptor.description;
            content.prepend(el('p', 'muted', descriptor.description));
        }
        box.append(group);
    }
    if (!d.components?.length) box.append(note('No registered components captured'));
    return box;
}

export class Entities implements View {
    element = el('div', 'view');
    private panes = split();
    private cursor: string | null = null;
    private cursors: (string | null)[] = [];
    private current?: EntityHandle;
    private pinned?: EntityHandle;
    private history: EntityHandle[] = [];
    private histIndex = -1;
    private filters: { all: string[]; none: string[]; any: string[] } = { all: [], none: [], any: [] };
    private filterMode: 'all' | 'none' | 'any' = 'all';
    private columns = new Set<string>();
    private showData = false;
    private previewRevision = 0;
    private numericPaths = new Map<string, string>();
    private requestId = 0;
    private last = '';
    private lastDetail = '';
    private results = el('div');
    private controls = el('div', 'toolbar');
    private filterBox = el('div', 'filter-box');
    private columnBox = el('div', 'filter-box');
    private query?: QueryNode;
    private queryMode = false;
    constructor(
        private ctx: Context,
        query?: QueryNode,
    ) {
        this.query = query;
        this.queryMode = !!query;
        add(
            this.element,
            heading(
                this.queryMode ? 'Query results' : 'Entities',
                this.queryMode ? 'Results of the last executed query' : 'Registered composition · read-only',
            ),
            this.controls,
            this.filterBox,
            this.columnBox,
            this.panes.root,
        );
        if (!this.queryMode) this.buildControls();
        this.panes.list.append(this.results);
        this.current = ctx.selected;
    }
    setFilter(id: string) {
        this.filters.all = [id];
        this.reset();
    }
    private reset() {
        this.cursor = null;
        this.cursors = [];
        this.last = '';
        this.buildControls();
        void this.refresh();
    }
    private buildControls() {
        this.controls.replaceChildren();
        this.filterBox.replaceChildren();
        this.columnBox.replaceChildren();
        add(
            this.controls,
            button('Filters', () => {
                this.filterBox.hidden = !this.filterBox.hidden;
            }),
            button('Columns', () => {
                this.columnBox.hidden = !this.columnBox.hidden;
            }),
        );
        this.filterBox.hidden = true;
        this.columnBox.hidden = true;
        const mode = select(
            ['all', 'none', 'any'].map((v) => ({ value: v, label: v.toUpperCase() })),
            this.filterMode,
            (value) => {
                this.filterMode = value as typeof this.filterMode;
                this.buildControls();
                this.filterBox.hidden = false;
            },
        );
        const picker = descriptorPicker({
            descriptors: this.ctx.descriptors,
            selected: () => this.filters[this.filterMode],
            onAdd: (id) => {
                if (!this.filters[this.filterMode].includes(id)) this.filters[this.filterMode].push(id);
                this.reset();
                this.filterBox.hidden = false;
            },
        });
        add(this.filterBox, field('Match', mode), picker);
        for (const m of ['all', 'none', 'any'] as const)
            for (const id of this.filters[m])
                this.filterBox.append(
                    descriptorChip(
                        this.ctx.descriptors,
                        id,
                        () => {
                            this.filters[m] = this.filters[m].filter((x) => x !== id);
                            this.reset();
                            this.filterBox.hidden = false;
                        },
                        m,
                    ),
                );
        add(
            this.filterBox,
            button('Clear filters', () => {
                this.filters = { all: [], none: [], any: [] };
                this.reset();
            }),
        );
        const cp = el('div', 'picker-options');
        let cq = '';
        const cols = () => {
            cp.replaceChildren();
            for (const d of this.ctx.descriptors.filter((d) =>
                d.label.toLowerCase().includes(cq.toLowerCase()),
            )) {
                const chk = el('input');
                chk.type = 'checkbox';
                chk.checked = this.columns.has(d.id);
                chk.onchange = () => {
                    if (chk.checked) this.columns.add(d.id);
                    else this.columns.delete(d.id);
                    this.reset();
                    this.columnBox.hidden = false;
                };
                cp.append(add(el('label', 'check'), chk, d.label + ' · ' + d.kind));
            }
        };
        const show = el('input');
        show.type = 'checkbox';
        show.checked = this.showData;
        show.onchange = () => {
            this.showData = show.checked;
            this.last = '';
            void this.refresh();
        };
        const presets = add(
            el('div', 'toolbar'),
            button('Compact', () => {
                this.columns.clear();
                this.showData = false;
                this.reset();
                this.columnBox.hidden = false;
            }),
            button('Composition', () => {
                this.columns = new Set(this.ctx.descriptors.slice(0, 8).map((d) => d.id));
                this.reset();
                this.columnBox.hidden = false;
            }),
            button('Numeric', () => {
                this.columns = new Set(
                    this.ctx.descriptors.filter((d) => d.kind === 'numeric').map((d) => d.id),
                );
                this.showData = true;
                this.reset();
                this.columnBox.hidden = false;
            }),
        );
        const order = el('div', 'toolbar');
        for (const id of this.columns) {
            const ids = [...this.columns],
                index = ids.indexOf(id);
            const up = button(
                'Move ' + (this.ctx.descriptors.find((d) => d.id === id)?.label ?? id) + ' left',
                () => {
                    if (index > 0) {
                        [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]];
                        this.columns = new Set(ids);
                        this.reset();
                        this.columnBox.hidden = false;
                    }
                },
            );
            up.disabled = index === 0;
            order.append(up);
        }
        const paths = el('div', 'toolbar');
        for (const id of this.columns) {
            const d = this.ctx.descriptors.find((x) => x.id === id);
            if (
                !d ||
                d.kind !== 'numeric' ||
                !d.schema ||
                typeof d.schema !== 'object' ||
                Array.isArray(d.schema)
            )
                continue;
            const opts = [
                { value: '', label: 'All fields' },
                ...Object.keys(d.schema).map((k) => ({ value: k, label: k })),
            ];
            paths.append(
                field(
                    d.label + ' field',
                    select(opts, this.numericPaths.get(id) ?? '', (v) => {
                        this.numericPaths.set(id, v);
                        this.last = '';
                        void this.refresh();
                    }),
                ),
            );
        }
        add(
            this.columnBox,
            presets,
            order,
            paths,
            search('Find column', (v) => {
                cq = v;
                cols();
            }),
            add(el('label', 'check'), show, 'Show data'),
            cp,
        );
        cols();
    }
    private choose(h: EntityHandle) {
        if (this.pinned) return;
        this.current = h;
        this.history = this.history.slice(0, this.histIndex + 1);
        this.history.push(h);
        if (this.history.length > 50) this.history.shift();
        this.histIndex = this.history.length - 1;
        this.last = '';
        this.lastDetail = '';
        void this.refresh();
    }
    private historyMove(delta: number) {
        const i = this.histIndex + delta;
        if (i < 0 || i >= this.history.length) return;
        this.pinned = undefined;
        this.histIndex = i;
        this.current = this.history[i];
        this.lastDetail = '';
        this.last = '';
        void this.refresh();
    }
    private renderDetail(raw: unknown) {
        const wrap = el('div');
        const back = button('←', () => this.historyMove(-1));
        back.title = 'Previous selection';
        back.setAttribute('aria-label', 'Previous selection');
        back.disabled = this.histIndex <= 0;
        const forward = button('→', () => this.historyMove(1));
        forward.title = 'Next selection';
        forward.setAttribute('aria-label', 'Next selection');
        forward.disabled = this.histIndex >= this.history.length - 1;
        add(
            wrap,
            add(
                el('div', 'toolbar'),
                back,
                forward,
                button(this.pinned ? 'Unpin' : 'Pin', () => {
                    this.pinned = this.pinned ? undefined : this.current;
                    this.lastDetail = '';
                    void this.refresh();
                }),
                button('Copy selection', () => copy(jsonText(this.current))),
            ),
        );
        if (this.current) {
            wrap.dataset.foldScope = JSON.stringify([this.ctx.session, handleKey(this.current)]);
            wrap.append(detailView(this.ctx, raw));
            this.panes.showDetail(wrap);
        } else {
            wrap.append(note('Select an entity to inspect'));
            replaceStable(this.panes.detail, wrap);
        }
    }
    async refresh() {
        if (!this.ctx.world) {
            this.panes.list.replaceChildren(note('Select a world'));
            return;
        }
        const token = ++this.requestId;
        try {
            const filter: QueryNode = {
                op: 'and',
                nodes: (['all', 'none', 'any'] as const)
                    .filter((k) => this.filters[k].length)
                    .map((k) => ({ op: k, ids: this.filters[k] })),
            };
            const args: Record<string, Json> = {
                limit: this.ctx.settings.limit,
                filter: (this.query ?? filter) as unknown as Json,
                ...(this.cursor ? { cursor: this.cursor } : {}),
            };
            const p = page<EntitySummary>(
                await this.ctx.call(this.queryMode ? 'query' : 'listEntities', args),
            );
            if (token !== this.requestId) return;
            const signature = JSON.stringify([
                p,
                this.current,
                this.pinned,
                [...this.columns],
                [...this.numericPaths],
                this.showData,
            ]);
            if (signature !== this.last) {
                this.last = signature;
                const previewRevision = ++this.previewRevision;
                const wrap = el('div');
                wrap.append(provenance(p));
                const table = el('div', 'master-list');
                table.setAttribute('role', 'group');
                table.setAttribute('aria-label', this.queryMode ? 'Query results' : 'Entities');
                enableListNavigation(table);
                for (const item of p.items) {
                    const h = item.handle;
                    const row = button('', () => this.choose(h), 'entity-row master-row');
                    row.dataset.focus = handleKey(h);
                    row.setAttribute(
                        'aria-pressed',
                        String(!!this.current && handleKey(h) === handleKey(this.current)),
                    );
                    const title = el('span', 'master-row-title', item.label ? item.label + ' · #' + h.id : handleText(h));
                    title.title = (item.label ? item.label + ' - ' : '') + handleText(h);
                    row.title = title.title;
                    const names = item.descriptorIds
                        .map((id) => this.ctx.descriptors.find((d) => d.id === id)?.label ?? id)
                        .join(', ');
                    const meta = el('span', 'master-row-meta', names || 'No components');
                    meta.title = (names || 'No components') + ' · ' + item.descriptorIds.length + ' components';
                    add(row, title, meta);
                    if (this.columns.size) {
                        const values = el('span', 'master-row-values');
                        for (const id of this.columns) {
                            const cell = el('span', 'master-row-value');
                            cell.dataset.column = id;
                            const value = item.descriptorIds.includes(id)
                                ? this.showData ? 'Not captured' : 'Present'
                                : 'Absent';
                            cell.textContent = (this.ctx.descriptors.find((d) => d.id === id)?.label ?? id) + ': ' + value;
                            cell.title = cell.textContent ?? '';
                            values.append(cell);
                        }
                        row.append(values);
                    }
                    table.append(row);
                }
                if (!p.items.length) table.append(note('No matching entities'));
                wrap.append(table);
                if (this.showData && this.columns.size) {
                    wrap.append(note('Data previews · first 25 visible entities'));
                    const rows = Array.from(table.querySelectorAll<HTMLButtonElement>('button.master-row'));
                    void (async () => {
                        for (let i = 0; i < Math.min(25, p.items.length); i++) {
                            if (previewRevision !== this.previewRevision) return;
                            try {
                                const detail = (await this.ctx.call('inspectEntity', {
                                    handle: p.items[i].handle as unknown as Json,
                                    limit: 1,
                                    sections: ['components', 'numeric'],
                                })) as unknown as EntityDetail;
                                if (previewRevision !== this.previewRevision) return;
                                for (const id of this.columns) {
                                    const cell = Array.from(rows[i]?.querySelectorAll<HTMLElement>('[data-column]') ?? [])
                                        .find((element) => element.dataset.column === id);
                                    const part = detail.components?.find((c) => c.descriptorId === id);
                                    if (!cell || !part) continue;
                                    const label = this.ctx.descriptors.find((d) => d.id === id)?.label ?? id;
                                    if (part.numeric) {
                                        const path = this.numericPaths.get(id);
                                        const fields = path
                                            ? part.numeric.filter((n) => n.field === path)
                                            : part.numeric;
                                        cell.textContent = label + ': ' + (
                                            fields
                                                .map((n) => n.field + '=' + String(n.special ?? n.value))
                                                .join(', ') || 'Path unavailable');
                                    } else if (part.value?.kind === 'scalar')
                                        cell.textContent = label + ': ' + String(part.value.value);
                                    else cell.textContent = label + ': Present · inspect for data';
                                    cell.title = cell.textContent ?? '';
                                }
                            } catch {
                                const row = rows[i];
                                if (row)
                                    for (const cell of row.querySelectorAll('[data-column]'))
                                        cell.textContent = 'Unavailable';
                            }
                        }
                    })();
                }
                wrap.append(
                    paging(
                        p,
                        () => {
                            this.cursor = this.cursors.pop() ?? null;
                            this.last = '';
                            void this.refresh();
                        },
                        () => {
                            this.cursors.push(this.cursor);
                            this.cursor = p.nextCursor;
                            this.last = '';
                            void this.refresh();
                        },
                        !!this.cursors.length,
                    ),
                );
                replaceStable(this.results, wrap);
            }
            if (this.current) {
                const h = this.current;
                const raw = await this.ctx.call('inspectEntity', { handle: h as unknown as Json });
                if (token !== this.requestId) return;
                const detail = raw as unknown as EntityDetail;
                const components = detail.components?.map((part) => ({
                    ...part,
                    ...(part.multi ? { multi: { ...part.multi, nextCursor: null } } : {}),
                    ...(part.relations ? { relations: { ...part.relations, nextCursor: null } } : {}),
                }));
                const sig = JSON.stringify([h, detail.alive, detail.label, components]);
                if (sig !== this.lastDetail) {
                    this.lastDetail = sig;
                    this.renderDetail(raw);
                }
            } else this.renderDetail(undefined);
        } catch (e) {
            if (token === this.requestId) this.panes.list.replaceChildren(note(errorText(e), 'error'));
        }
    }
    dispose() {
        this.requestId++;
    }
}
