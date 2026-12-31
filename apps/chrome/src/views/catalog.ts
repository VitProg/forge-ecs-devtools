export { Channels } from './channels';
import type {
    Json,
    ValueNode,
    ResourceInfo,
    StateInfo,
    SystemInfo,
    DescriptorInfo,
    CaptureInfo,
    StreamPage,
    StreamRecord,
} from '@forge-ecs/devtools/protocol';
import {
    el,
    add,
    button,
    iconButton,
    actionButton,
    search,
    select,
    field,
    note,
    section,
    valueTree,
    copy,
    jsonText,
    replaceStable,
} from '../dom';
import { page, paging, provenance, split, rows, heading, fail } from './shared';
import { inspectorMetadata } from '../inspector-fields';
import { record, asArray, type Context, type View } from '../types';

type CountResult = { count: number; exact: boolean; source: string };
export class Worlds implements View {
    element = el('div', 'view');
    private content = el('div');
    private q = '';
    private kind = 'all';
    private last = '';
    private version: unknown;
    private counts = new Map<string, CountResult>();
    private running = new Set<string>();
    private generation = 0;
    constructor(private ctx: Context) {
        const bar = el('div', 'toolbar');
        add(
            bar,
            search('Search registered types', (v) => {
                this.q = v;
                this.last = '';
                void this.refresh();
            }),
            select(
                ['all', 'component', 'tag', 'numeric', 'multi', 'relation'].map((v) => ({
                    value: v,
                    label: v,
                })),
                this.kind,
                (v) => {
                    this.kind = v;
                    this.last = '';
                    void this.refresh();
                },
            ),
            button('Refresh stats', () => {
                this.last = '';
                void this.refresh();
            }),
        );
        add(
            this.element,
            heading('Worlds / Stats', 'World identity and registered descriptor coverage'),
            bar,
            this.content,
        );
    }
    private calculate(id: string) {
        if (this.running.has(id)) return;
        this.running.add(id);
        const generation = this.generation;
        const filter = { op: 'all', ids: id ? [id] : [] };
        const progress = el('span', 'muted', 'Counting…');
        this.content.querySelectorAll<HTMLElement>('[data-count]').forEach((n) => {
            if (n.dataset.count === id) n.replaceChildren(progress);
        });
        void (async () => {
            let cursor: string | undefined,
                count = 0,
                source = 'Source unspecified',
                exact = false;
            for (let i = 0; i < 100; i++) {
                const r = record(
                    await this.ctx.call('countQuery', { filter, ...(cursor ? { cursor } : {}) }),
                );
                if (generation !== this.generation) return;
                if (typeof r.count === 'number') count = r.count;
                if (typeof r.source === 'string') source = r.source;
                exact = r.exact === true;
                this.counts.set(id, { count, exact, source });
                const message = (exact ? 'Exact' : 'Partial') + ' · ' + count + ' entities · ' + source;
                progress.textContent = message;
                this.content.querySelectorAll<HTMLElement>('[data-count]').forEach((n) => {
                    if (n.dataset.count === id) n.textContent = message;
                });
                if (exact || typeof r.nextCursor !== 'string') break;
                cursor = r.nextCursor;
            }
        })()
            .catch((e) => {
                if (generation === this.generation) progress.textContent = String(e);
            })
            .finally(() => {
                if (generation === this.generation) {
                    this.running.delete(id);
                    this.last = '';
                    void this.refresh();
                }
            });
    }
    private countControl(id: string): HTMLElement {
        const box = el('div', 'count-control');
        box.dataset.count = id;
        const result = this.counts.get(id);
        if (this.running.has(id)) box.append(el('span', 'muted', 'Counting…'));
        else {
            box.append(
                el(
                    'span',
                    'muted',
                    result
                        ? (result.exact ? 'Exact' : 'Partial') +
                              ' · ' +
                              result.count +
                              ' entities · ' +
                              result.source
                        : 'Not calculated',
                ),
            );
            box.append(iconButton('Calculate count', () => this.calculate(id), 'refresh'));
        }
        return box;
    }
    async refresh() {
        if (!this.ctx.world) {
            this.content.replaceChildren(note('Select a world to see statistics'));
            return;
        }
        try {
            const raw = await this.ctx.call('describeWorld');
            const w = record(raw);
            const version = jsonText([
                this.ctx.session,
                this.ctx.world.id,
                this.ctx.world.epoch,
                w.structuralVersion,
            ]);
            if (version !== this.version) {
                this.version = version;
                this.generation++;
                this.counts.clear();
                this.running.clear();
                this.last = '';
            }
            const sig = jsonText([
                w,
                this.ctx.world,
                this.ctx.descriptors,
                this.q,
                this.kind,
                [...this.counts],
                [...this.running],
            ]);
            if (sig === this.last) return;
            this.last = sig;
            const body = el('div');
            body.dataset.foldScope = JSON.stringify([this.ctx.session, this.ctx.world.id, this.ctx.world.epoch, 'world']);
            const cards = el('div', 'cards');
            const world = this.ctx.world;
            for (const [label, value] of [
                ['World', world.label],
                ['Debug ID', world.id],
                ['Epoch', world.epoch],
                ['Entities', world.entityCount ?? w.entityCount ?? this.counts.get('')?.count ?? 'Unknown'],
                ['Status', world.alive ? 'Alive' : 'Disposed'],
            ])
                add(
                    cards,
                    add(
                        el('div', 'card'),
                        el('span', 'muted', String(label)),
                        el('strong', 'mono', String(value)),
                    ),
                );
            add(
                body,
                cards,
                this.countControl(''),
                el('h2', '', 'Registered descriptors'),
                note('Counts describe entities with the selected registered type.'),
            );
            const table = el('table');
            add(
                table,
                add(
                    el('tr'),
                    el('th', '', 'Type'),
                    el('th', '', 'Kind'),
                    el('th', '', 'Count'),
                    el('th', '', 'Actions'),
                ),
            );
            const ds = this.ctx.descriptors.filter(
                (d) =>
                    (this.kind === 'all' || d.kind === this.kind) &&
                    (d.label + ' ' + d.id).toLowerCase().includes(this.q.toLowerCase()),
            );
            for (const d of ds)
                add(
                    table,
                    add(
                        el('tr'),
                        el('td', '', d.label),
                        el('td', 'mono', d.kind),
                        add(el('td'), this.countControl(d.id)),
                        add(
                            el('td'),
                            iconButton(
                                'Find entities',
                                () => {
                                    this.ctx.setFilter(d.id);
                                },
                                'search',
                            ),
                            iconButton('Copy name', () => copy(d.label), 'copy'),
                        ),
                    ),
                );
            add(body, table, !ds.length ? note('No matching registered descriptors') : null);
            if (Object.keys(w).length)
                body.append(section('World metadata', inspectorMetadata(w as Json, 'world'), false));
            replaceStable(this.content, body);
        } catch (e) {
            fail(this.content, e);
        }
    }
    dispose() {
        this.generation++;
    }
}

// Compare only captured scalar paths. Missing or truncated branches remain unknown.
function capturedLeaves(node: ValueNode | undefined): Map<string, string> {
    const result = new Map<string, string>();
    let budget = 500;
    function visit(n: ValueNode | undefined, path: string, depth: number) {
        if (!n || depth > 12 || --budget < 0) return;
        if (n.kind === 'scalar' || n.kind === 'tag') result.set(path, jsonText(n));
        else if (n.kind === 'object')
            for (const e of n.entries)
                visit(e.value, path + '/' + e.key.replace(/~/g, '~0').replace(/\//g, '~1'), depth + 1);
        else if (n.kind === 'array' || n.kind === 'typed-array')
            n.items.forEach((v, i) => visit(v, path + '/' + i, depth + 1));
    }
    visit(node, '', 0);
    return result;
}
type CatalogKind = 'resources' | 'state' | 'systems';
type Item = ResourceInfo | StateInfo | SystemInfo;
export class Catalog implements View {
    element = el('div', 'view');
    private panes = split();
    private list = el('div');
    private q = '';
    private selected = '';
    private cursor: string | null = null;
    private trail: (string | null)[] = [];
    private seq = 0;
    private last = '';
    private detailSig = '';
    private filter = 'all';
    private sort = 'order';
    constructor(
        private ctx: Context,
        private kind: CatalogKind,
        private log?: (id: string) => void,
        initial = '',
    ) {
        this.selected = initial;
        const bar = el('div', 'toolbar');
        add(
            bar,
            search('Search ' + kind, (v) => {
                this.q = v;
                this.last = '';
                void this.refresh();
            }),
        );
        if (kind === 'state')
            bar.append(
                select(
                    ['all', 'dirty', 'pinned'].map((v) => ({ value: v, label: v })),
                    this.filter,
                    (v) => {
                        this.filter = v;
                        this.last = '';
                        void this.refresh();
                    },
                ),
            );
        if (kind === 'systems')
            bar.append(
                select(
                    ['order', 'lastMs', 'meanMs', 'maxMs'].map((v) => ({
                        value: v,
                        label: v === 'order' ? 'Declared registration order' : v,
                    })),
                    this.sort,
                    (v) => {
                        this.sort = v;
                        this.last = '';
                        void this.refresh();
                    },
                ),
            );
        add(
            this.element,
            heading(
                kind === 'state' ? 'State Explorer' : kind === 'systems' ? 'Systems' : 'Resources',
                kind === 'systems'
                    ? 'Registered order and measured synchronous invocation time'
                    : 'Registered ' + kind + ' · read-only',
            ),
            bar,
            this.panes.root,
        );
        this.panes.list.append(this.list);
        this.panes.detail.append(note('Select an item to inspect'));
    }
    private pinned = new Set<string>();
    private observations = new Map<string, Map<string, string>>();
    private changes = new Map<string, string[]>();
    async refresh() {
        if (!this.ctx.world) {
            this.list.replaceChildren(note('Select a world'));
            return;
        }
        const token = ++this.seq;
        try {
            const op =
                this.kind === 'resources'
                    ? 'listResources'
                    : this.kind === 'state'
                      ? 'listState'
                      : 'listSystems';
            const p = page<Item>(
                await this.ctx.call(op, {
                    limit: this.ctx.settings.limit,
                    ...(this.cursor ? { cursor: this.cursor } : {}),
                }),
            );
            if (token !== this.seq) return;
            let items = p.items.filter((i) =>
                (i.label + ' ' + i.id).toLowerCase().includes(this.q.toLowerCase()),
            );
            if (this.kind === 'state')
                items = items.filter(
                    (i) =>
                        this.filter === 'all' ||
                        (this.filter === 'dirty' && !!(i as StateInfo).dirty) ||
                        (this.filter === 'pinned' && this.pinned.has(i.id)),
                );
            if (this.kind === 'systems' && this.sort === 'order') {
                items = items.slice().sort((a, b) => {
                    const x = a as SystemInfo,
                        y = b as SystemInfo;
                    return (
                        (x.order ?? Infinity) - (y.order ?? Infinity) ||
                        (x.sequence ?? Infinity) - (y.sequence ?? Infinity) ||
                        0
                    );
                });
            }
            if (this.kind === 'systems' && this.sort !== 'order') {
                const k = this.sort as 'lastMs' | 'meanMs' | 'maxMs';
                items = items
                    .slice()
                    .sort((a, b) => ((b as SystemInfo)[k] ?? -1) - ((a as SystemInfo)[k] ?? -1));
            }
            const sig = jsonText([items, p.nextCursor, this.selected]);
            if (sig !== this.last) {
                this.last = sig;
                const wrap = el('div');
                add(wrap, provenance(p), note('Search and sorting apply to the loaded page.'));
                wrap.append(
                    rows(
                        items,
                        (i) => i.id,
                        (i) => i.label,
                        (i) =>
                            this.kind === 'state'
                                ? (i as StateInfo).dirty
                                    ? 'Dirty'
                                    : 'Clean'
                                : this.kind === 'resources'
                                  ? (i as ResourceInfo).present
                                      ? 'Present'
                                      : 'Absent'
                                  : (i as SystemInfo).lastMs === undefined
                                    ? 'Not instrumented'
                                    : (i as SystemInfo).lastMs + ' ms',
                        this.selected,
                        (i) => {
                            this.selected = i.id;
                            this.detailSig = '';
                            void this.refresh();
                        },
                        (i) => i.description ?? i.label,
                    ),
                );
                wrap.append(
                    paging(
                        p,
                        () => {
                            this.cursor = this.trail.pop() ?? null;
                            this.last = '';
                            void this.refresh();
                        },
                        () => {
                            this.trail.push(this.cursor);
                            this.cursor = p.nextCursor;
                            this.last = '';
                            void this.refresh();
                        },
                        !!this.trail.length,
                    ),
                );
                this.list.replaceChildren(wrap);
            }
            if (!this.selected) return;
            const op2 =
                this.kind === 'resources'
                    ? 'inspectResource'
                    : this.kind === 'state'
                      ? 'inspectState'
                      : 'inspectSystem';
            const args: Record<string, Json> =
                this.kind === 'resources'
                    ? { resourceId: this.selected }
                    : this.kind === 'state'
                      ? { stateId: this.selected }
                      : { systemId: this.selected };
            const raw = await this.ctx.call(op2, args);
            if (token !== this.seq) return;
            const sig2 = jsonText([this.selected, raw, this.pinned.has(this.selected)]);
            if (sig2 === this.detailSig) return;
            this.detailSig = sig2;
            const r = record(raw);
            const info = record(r.info ?? raw);
            const box = el('div', 'inspector');
            box.dataset.foldScope = JSON.stringify([
                this.kind,
                this.ctx.session,
                this.ctx.world?.id,
                this.ctx.world?.epoch,
                this.selected,
            ]);
            const actions = el('div', 'inspector-actions');
            add(box, el('h2', '', String(info.label ?? this.selected)), actions);
            if (typeof info.description === 'string') box.append(el('p', 'muted', info.description));
            actions.append(actionButton('Copy metadata', () => copy(jsonText(info)), 'copy'));
            if (this.kind === 'state') {
                add(
                    actions,
                    actionButton(
                        this.pinned.has(this.selected) ? 'Unpin' : 'Pin',
                        () => {
                            if (this.pinned.has(this.selected)) this.pinned.delete(this.selected);
                            else this.pinned.add(this.selected);
                            this.detailSig = '';
                            this.last = '';
                            void this.refresh();
                        },
                        'pin',
                    ),
                    actionButton('Change log', () => this.log?.(this.selected), 'log'),
                );
                if (typeof info.dirty === 'number')
                    box.append(
                        note(
                            (info.dirty ? 'Dirty' : 'Clean') + ' · mask 0x' + (info.dirty >>> 0).toString(16),
                        ),
                    );
            }
            if (this.kind === 'systems') {
                box.append(note('Timing covers synchronous instrumented calls only.'));
                for (const [label, key, unit] of [
                    ['Phase', 'phase', ''],
                    ['Group', 'group', ''],
                    ['Declared order', 'order', ''],
                    ['Registration sequence', 'sequence', ''],
                    ['Lifecycle', 'lifecycle', ''],
                    ['Last error phase', 'lastErrorPhase', ''],
                    ['Calls', 'calls', ''],
                    ['Last', 'lastMs', ' ms'],
                    ['Mean', 'meanMs', ' ms'],
                    ['Max', 'maxMs', ' ms'],
                    ['P95', 'p95Ms', ' ms'],
                    ['Samples', 'samples', ''],
                ] as const) {
                    const v = info[key];
                    const value =
                        v === undefined
                            ? unit
                                ? 'Not instrumented or not captured'
                                : 'Not provided'
                            : String(v) + unit;
                    box.append(add(el('div', 'metric'), el('span', 'muted', label), el('code', '', value)));
                }
            } else {
                if (this.kind === 'resources' && typeof info.stateId === 'string')
                    box.append(button('Open state', () => this.ctx.openState(info.stateId as string)));
                if (this.kind === 'state' && this.ctx.settings.diff && r.value) {
                    const next = capturedLeaves(r.value as ValueNode),
                        old = this.observations.get(this.selected);
                    if (old) {
                        const diff: string[] = [];
                        for (const [path, value] of next)
                            if (old.has(path) && old.get(path) !== value)
                                diff.push((path || '/') + ' · ' + old.get(path) + ' → ' + value);
                        if (diff.length) this.changes.set(this.selected, diff.slice(0, 50));
                    }
                    this.observations.set(this.selected, next);
                    if (this.observations.size > 50) {
                        const key = this.observations.keys().next().value;
                        if (key) {
                            this.observations.delete(key);
                            this.changes.delete(key);
                        }
                    }
                    const changes = this.changes.get(this.selected);
                    if (changes?.length)
                        box.append(
                            section(
                                'Observed differences · last comparable snapshots',
                                el('pre', '', changes.join('\n')),
                            ),
                        );
                    box.append(
                        note('Observed by polling. Intermediate writes and uncaptured paths are unknown.'),
                    );
                }
                if (r.value)
                    box.append(
                        section(
                            'Captured value',
                            valueTree(r.value as ValueNode, (h) => this.ctx.selectEntity(h)),
                        ),
                    );
                else box.append(note('Value not captured or unavailable'));
            }
            box.append(section('Metadata', inspectorMetadata(info as Json, this.kind + '/metadata')));
            this.panes.showDetail(box);
        } catch (e) {
            if (token === this.seq) fail(this.list, e);
        }
    }
    dispose() {
        this.seq++;
    }
}

export class Stream implements View {
    element = el('div', 'view');
    private panes = split();
    private controls = el('div', 'toolbar');
    private seq = 0;
    private selected?: number;
    private filter = '';
    private paused = false;
    private min = 0;
    private records: StreamRecord[] = [];
    private info = el('div');
    private list = el('div');
    private detail = el('div');
    private sig = '';
    private after = 0;
    private gap = false;
    private sessionRecords: StreamRecord[] = [];
    constructor(
        private ctx: Context,
        private stream: 'events' | 'state',
        private initialId = '',
    ) {
        this.filter = initialId;
        const title = stream === 'events' ? 'Event history' : 'State Change Log';
        add(
            this.element,
            heading(title, 'Bounded diagnostic records · recording is opt-in'),
            this.controls,
            this.info,
            this.panes.root,
        );
        add(this.panes.list, this.list);
        add(this.panes.detail, this.detail);
        add(
            this.controls,
            button('Start recording', () => this.capture(true)),
            button('Stop recording', () => this.capture(false)),
            button('Pause view', () => {}),
        );
        const pause = this.controls.lastElementChild as HTMLButtonElement;
        pause.onclick = () => {
            this.paused = !this.paused;
            pause.textContent = this.paused ? 'Resume view' : 'Pause view';
            if (!this.paused) void this.refresh();
        };
        add(
            this.controls,
            button('Clear view', () => {
                this.min = this.after;
                this.records = [];
                this.selected = undefined;
                this.sig = '';
                this.render();
            }),
            search('Filter by ID or kind', (v) => {
                this.filter = v;
                this.sig = '';
                this.render();
            }),
        );
    }
    setFilter(id: string) {
        this.filter = id;
        this.sig = '';
        const input = this.controls.querySelector('input');
        if (input) input.value = id;
        this.render();
    }
    private capture(enabled: boolean) {
        void this.ctx
            .call('setCapture', { stream: this.stream, enabled, owner: this.ctx.clientId })
            .then(() => this.refresh())
            .catch((e) => fail(this.info, e));
    }
    private render() {
        const q = this.filter.toLowerCase();
        const rs = this.records.filter((r) => (r.id + ' ' + r.kind).toLowerCase().includes(q));
        const sig = jsonText([rs, this.selected]);
        if (sig === this.sig) return;
        this.sig = sig;
        const wrap = el('div');
        wrap.append(
            rows(
                rs,
                (r) => String(r.sequence),
                (r) => r.kind + ' · ' + r.id,
                (r) => '#' + r.sequence + ' · ' + new Date(r.capturedAt).toLocaleTimeString(),
                this.selected === undefined ? undefined : String(this.selected),
                (r) => {
                    this.selected = r.sequence;
                    this.sig = '';
                    this.render();
                },
            ),
        );
        this.list.replaceChildren(wrap);
        const r = rs.find((r) => r.sequence === this.selected);
        if (!r) {
            this.detail.replaceChildren(note('Select a record'));
            return;
        }
        const d = el('div', 'inspector');
            d.dataset.foldScope = JSON.stringify([this.ctx.session, this.ctx.world?.id, this.ctx.world?.epoch, this.stream, r.sequence]);
        add(
            d,
            el('h2', '', r.kind + ' · ' + r.id),
            el('p', 'mono muted', 'Sequence ' + r.sequence + ' · ' + new Date(r.capturedAt).toLocaleString()),
            button('Copy record', () => copy(jsonText(r))),
            section('Metadata', inspectorMetadata(r.metadata ?? null, 'record/metadata')),
            valueTree(r.value, (h) => this.ctx.selectEntity(h)),
        );
        replaceStable(this.detail, d);
        this.panes.showDetail(this.detail);
    }
    async refresh() {
        if (this.paused || !this.ctx.world) return;
        const token = ++this.seq;
        try {
            const raw = await this.ctx.call(this.stream === 'events' ? 'readEvents' : 'readStateChanges', {
                limit: this.ctx.settings.limit,
                afterSequence: this.after,
            });
            if (token !== this.seq) return;
            const p = raw as unknown as StreamPage;
            if (!p?.capture) {
                this.info.replaceChildren(note('Capture unavailable'));
                return;
            }
            const c = p.capture;
            const captureInfo = el('div');
            captureInfo.dataset.foldScope = JSON.stringify([
                this.ctx.session, this.ctx.world.id, this.ctx.world.epoch, this.stream, 'capture',
            ]);
            captureInfo.append(
                note(
                    (c.enabled
                        ? 'Recording until ' +
                          (c.expiresAt ? new Date(c.expiresAt).toLocaleTimeString() : 'lease expiry')
                        : 'Recording off') +
                        ' · ' +
                        c.count +
                        ' records · ' +
                        c.bytes +
                        ' bytes · ' +
                        c.dropped +
                        ' dropped' +
                        (p.gap ? ' · History gap' : ''),
                ),
                section('Capture metadata', inspectorMetadata(c as unknown as Json, 'capture'), false),
            );
            replaceStable(this.info, captureInfo);
            this.gap = this.gap || p.gap;
            this.after = p.nextSequence;
            const incoming = asArray<StreamRecord>(p.records);
            this.sessionRecords = [...this.sessionRecords, ...incoming].slice(-1000);
            this.records = this.sessionRecords.filter((r) => r.sequence > this.min);
            if (this.gap)
                this.info.append(
                    note('Some records were overwritten before the panel read them.', 'warning'),
                );
            if (p.newest > this.after)
                this.info.append(note('More records are available on the next refresh.'));
            this.render();
        } catch (e) {
            fail(this.info, e);
        }
    }
    dispose() {
        this.seq++;
    }
}

export class Observed implements View {
    element = el('div', 'view');
    private explorer: Catalog;
    private log: Stream;
    private body = el('div', 'view-body');
    private mode = 'explorer';
    constructor(ctx: Context, initial = '') {
        this.explorer = new Catalog(
            ctx,
            'state',
            (id) => {
                this.mode = 'log';
                this.show();
                const input = this.log.element.querySelector('input[type=search]') as HTMLInputElement | null;
                if (input) {
                    input.value = id;
                    input.dispatchEvent(new Event('input'));
                }
            },
            initial,
        );
        this.log = new Stream(ctx, 'state');
        const bar = el('div', 'subnav');
        add(
            bar,
            button('Explorer', () => {
                this.mode = 'explorer';
                this.show();
            }),
            button('Change log', () => {
                this.mode = 'log';
                this.show();
            }),
        );
        add(this.element, bar, this.body);
        this.show();
    }
    private show() {
        this.body.replaceChildren(this.mode === 'explorer' ? this.explorer.element : this.log.element);
        void this.refresh();
    }
    refresh() {
        return this.mode === 'explorer' ? this.explorer.refresh() : this.log.refresh();
    }
    dispose() {
        this.explorer.dispose();
        this.log.dispose();
    }
}
