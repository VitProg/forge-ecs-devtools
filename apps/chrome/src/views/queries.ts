import { makePreset, remapPreset, type Preset } from '../presets';
import type { QueryNode, Json, EntityHandle } from '@forge-ecs/devtools/protocol';
import { el, add, button, field, select, search, note, copy, jsonText } from '../dom';
import { Entities } from './entity';
import { heading } from './shared';
import { record, errorText, type Context, type View } from '../types';
const ops = [
    'all',
    'none',
    'any',
    'and',
    'or',
    'not',
    'relatedTo',
    'relatedFrom',
    'withTarget',
    'withSource',
    'reachableTo',
    'reachableFrom',
] as const;
type Op = (typeof ops)[number];
function fresh(op: Op): QueryNode {
    if (op === 'all' || op === 'none' || op === 'any') return { op, ids: [] };
    if (op === 'and' || op === 'or') return { op, nodes: [] };
    if (op === 'not') return { op, node: { op: 'all', ids: [] } };
    if (op === 'withTarget' || op === 'withSource')
        return { op, relationId: '', node: { op: 'all', ids: [] } };
    const target: EntityHandle = { worldId: '', epoch: 0, id: 0, generation: 0 };
    if (op === 'reachableTo' || op === 'reachableFrom') return { op, relationId: '', target, maxDepth: 2 };
    return { op, relationId: '', target };
}
function valid(n: QueryNode, depth = 0): boolean {
    if (depth > 8) return false;
    if ('ids' in n) return true;
    if ('nodes' in n) return n.nodes.length > 0 && n.nodes.every((x) => valid(x, depth + 1));
    if ('relationId' in n && !n.relationId) return false;
    if ('node' in n) return valid(n.node, depth + 1);
    if ('target' in n)
        return (
            !!n.target.worldId &&
            Number.isInteger(n.target.id) &&
            n.target.id >= 0 &&
            Number.isInteger(n.target.generation) &&
            (!('maxDepth' in n) || (n.maxDepth > 0 && n.maxDepth <= 8))
        );
    return false;
}
export class Queries implements View {
    element = el('div', 'view');
    private draft: QueryNode = { op: 'all', ids: [] };
    private editor = el('div', 'query-editor');
    private result = el('div');
    private status = el('div');
    private count = el('div');
    private executed = '';
    private results?: Entities;
    private seq = 0;
    private presets: Preset[] = [];
    constructor(private ctx: Context) {
        const bar = el('div', 'toolbar');
        const name = el('input');
        name.placeholder = 'Preset name';
        add(
            bar,
            button('Run query', () => this.run(), 'primary'),
            button('Count', () => this.countQuery()),
            name,
            button('Save preset', () => {
                if (name.value.trim() && valid(this.draft)) {
                    this.presets.push(
                        makePreset(
                            name.value.trim(),
                            this.draft,
                            this.ctx.descriptors,
                            this.ctx.session,
                            this.ctx.world?.id ?? '',
                            this.ctx.world?.epoch ?? 0,
                        ),
                    );
                    this.savePresets();
                    this.renderPresets();
                }
            }),
            button('Export draft', () => copy(jsonText(this.draft))),
        );
        const importInput = el('input');
        importInput.type = 'file';
        importInput.accept = 'application/json';
        importInput.hidden = true;
        importInput.onchange = () => {
            const f = importInput.files?.[0];
            if (f && f.size < 65536)
                void f
                    .text()
                    .then((t) => {
                        const n = JSON.parse(t) as QueryNode;
                        if (!valid(n) || !ops.includes(n.op)) throw Error('Invalid query');
                        this.draft = n;
                        this.changed();
                    })
                    .catch((e) => this.status.replaceChildren(note(errorText(e), 'error')));
        };
        add(
            bar,
            button('Import JSON', () => importInput.click()),
            importInput,
        );
        add(
            this.element,
            heading('Queries', 'Build a read-only query · explicit execution'),
            bar,
            this.presetBar,
            this.editor,
            this.status,
            this.count,
            this.result,
        );
        this.renderEditor();
        this.loadPresets();
    }
    private presetBar = el('div', 'toolbar');
    private loadPresets() {
        try {
            chrome.storage.local.get('queries.v1', (r) => {
                if (Array.isArray(r['queries.v1']))
                    this.presets = r['queries.v1']
                        .slice(0, 30)
                        .filter(
                            (x: { name?: unknown; node?: QueryNode }) =>
                                typeof x.name === 'string' &&
                                x.node &&
                                ops.includes(x.node.op) &&
                                valid(x.node),
                        );
                this.renderPresets();
            });
        } catch {}
    }
    private savePresets() {
        try {
            chrome.storage.local.set({ 'queries.v1': this.presets.slice(-30) });
        } catch {}
    }
    private renderPresets() {
        this.presetBar.replaceChildren(el('span', 'muted', 'Presets'));
        for (const [i, p] of this.presets.entries())
            add(
                this.presetBar,
                button(p.name, () => {
                    try {
                        this.draft = remapPreset(
                            p,
                            this.ctx.descriptors,
                            this.ctx.session,
                            this.ctx.world?.id ?? '',
                            this.ctx.world?.epoch ?? 0,
                        );
                        this.changed();
                    } catch (e) {
                        this.status.replaceChildren(note(errorText(e), 'warning'));
                    }
                }),
                button(
                    'Remove ' + p.name,
                    () => {
                        this.presets.splice(i, 1);
                        this.savePresets();
                        this.renderPresets();
                    },
                    'subtle',
                ),
            );
    }
    private changed() {
        this.seq++;
        this.renderEditor();
        this.status.replaceChildren(
            note(this.executed ? 'Draft changed · results reflect the previous run' : 'Draft not executed'),
        );
    }
    private renderEditor() {
        this.editor.replaceChildren(
            this.nodeEditor(
                this.draft,
                (n) => {
                    this.draft = n;
                },
                0,
            ),
        );
        if (!valid(this.draft))
            this.editor.append(note('Complete all relation targets and groups before running.', 'warning'));
        else if ('ids' in this.draft && !this.draft.ids.length)
            this.editor.append(note('Empty filter may match every entity.', 'warning'));
    }
    private nodeEditor(n: QueryNode, set: (n: QueryNode) => void, depth: number): HTMLElement {
        const box = el('div', 'query-node');
        const op = select(
            ops.map((v) => ({ value: v, label: v })),
            n.op,
            (v) => {
                set(fresh(v as Op));
                this.changed();
            },
        );
        box.append(field('Operator', op));
        if ('ids' in n) {
            const list = el('div', 'chips');
            const picker = el('div', 'picker-options');
            let q = '';
            const render = () => {
                picker.replaceChildren();
                for (const d of this.ctx.descriptors.filter((d) =>
                    (d.label + ' ' + d.id).toLowerCase().includes(q.toLowerCase()),
                ))
                    picker.append(
                        button(d.label + ' · ' + d.kind, () => {
                            if (!n.ids.includes(d.id)) n.ids.push(d.id);
                            this.changed();
                        }),
                    );
            };
            for (const id of n.ids)
                list.append(
                    button(
                        (this.ctx.descriptors.find((d) => d.id === id)?.label ?? id) + ' ×',
                        () => {
                            n.ids = n.ids.filter((x) => x !== id);
                            this.changed();
                        },
                        'chip',
                    ),
                );
            add(
                box,
                list,
                search('Find descriptor', (v) => {
                    q = v;
                    render();
                }),
                picker,
            );
            render();
        }
        if ('relationId' in n) {
            const rels = this.ctx.descriptors.filter((d) => d.kind === 'relation');
            box.append(
                field(
                    'Relation',
                    select(
                        [
                            { value: '', label: 'Select relation' },
                            ...rels.map((d) => ({ value: d.id, label: d.label })),
                        ],
                        n.relationId,
                        (v) => {
                            n.relationId = v;
                            this.changed();
                        },
                    ),
                ),
            );
        }
        if ('target' in n) {
            const target = el('input');
            target.placeholder = 'Paste full entity handle JSON';
            target.value = n.target.worldId ? JSON.stringify(n.target) : '';
            target.onchange = () => {
                try {
                    const h = JSON.parse(target.value) as EntityHandle;
                    if (
                        h.worldId !== this.ctx.world?.id ||
                        h.epoch !== this.ctx.world?.epoch ||
                        !Number.isInteger(h.id) ||
                        !Number.isInteger(h.generation)
                    )
                        throw Error();
                    n.target = h;
                    target.setCustomValidity('');
                } catch {
                    n.target = { worldId: '', epoch: 0, id: 0, generation: 0 };
                    target.setCustomValidity('Use a handle from this world');
                }
                this.status.replaceChildren(note('Draft changed'));
            };
            box.append(field('Target handle', target));
        }
        if ('maxDepth' in n) {
            const depthInput = el('input');
            depthInput.type = 'number';
            depthInput.min = '1';
            depthInput.max = '8';
            depthInput.value = String(n.maxDepth);
            depthInput.onchange = () => {
                n.maxDepth = Number(depthInput.value);
                this.changed();
            };
            box.append(field('Maximum depth', depthInput));
        }
        if ('includeStart' in n || n.op === 'reachableTo' || n.op === 'reachableFrom') {
            const c = el('input');
            c.type = 'checkbox';
            c.checked = !!('includeStart' in n && n.includeStart);
            c.onchange = () => {
                if (n.op === 'reachableTo' || n.op === 'reachableFrom') n.includeStart = c.checked;
                this.changed();
            };
            box.append(add(el('label', 'check'), c, 'Include start'));
        }
        if (depth < 8 && 'nodes' in n) {
            n.nodes.forEach((child, i) => {
                const sub = this.nodeEditor(
                    child,
                    (x) => {
                        n.nodes[i] = x;
                    },
                    depth + 1,
                );
                sub.append(
                    button('Remove clause', () => {
                        n.nodes.splice(i, 1);
                        this.changed();
                    }),
                );
                box.append(sub);
            });
            box.append(
                button('Add clause', () => {
                    n.nodes.push(fresh('all'));
                    this.changed();
                }),
            );
        }
        if (depth < 8 && 'node' in n)
            box.append(
                this.nodeEditor(
                    n.node,
                    (x) => {
                        n.node = x;
                    },
                    depth + 1,
                ),
            );
        return box;
    }
    private run() {
        if (!valid(this.draft)) {
            this.status.replaceChildren(note('Invalid query', 'error'));
            return;
        }
        this.executed = jsonText(this.draft);
        this.results?.dispose();
        this.results = new Entities(this.ctx, structuredClone(this.draft));
        this.result.replaceChildren(this.results.element);
        this.status.replaceChildren(note('Results reflect the executed draft'));
        void this.results.refresh();
    }
    private countQuery() {
        if (!valid(this.draft)) return;
        const token = ++this.seq;
        const filter = structuredClone(this.draft) as unknown as Json;
        this.count.replaceChildren(note('Counting…'));
        void (async () => {
            let cursor: string | undefined,
                count = 0;
            for (let page = 0; page < 100; page++) {
                const r = record(
                    await this.ctx.call('countQuery', { filter, ...(cursor ? { cursor } : {}) }),
                );
                if (token !== this.seq) return;
                count = typeof r.count === 'number' ? r.count : count;
                this.count.replaceChildren(
                    note(
                        (r.exact ? 'Exact count · ' : 'Partial count · ') +
                            count +
                            ' entities · ' +
                            String(r.source ?? 'Source unspecified'),
                    ),
                );
                if (r.exact || typeof r.nextCursor !== 'string') return;
                cursor = r.nextCursor;
            }
            this.count.append(note('Count stopped at the work limit.', 'warning'));
        })().catch((e) => {
            if (token === this.seq) this.count.replaceChildren(note(errorText(e), 'error'));
        });
    }
    async refresh() {
        if (this.results) await this.results.refresh();
    }
    dispose() {
        this.seq++;
        this.results?.dispose();
    }
}
