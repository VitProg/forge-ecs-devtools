import type { CaptureInfo, EventInfo, Json } from '@forge-ecs/devtools/protocol';
import { el, add, button, search, note, section, copy, jsonText } from '../dom';
import { inspectorMetadata } from '../inspector-fields';
import { page, paging, rows, split, heading, fail } from './shared';
import { asArray, type Context, type View } from '../types';
type Channel = EventInfo;
export class Channels implements View {
    element = el('div', 'view');
    private panes = split();
    private list = el('div');
    private q = '';
    private id = '';
    private cursor: string | null = null;
    private trail: (string | null)[] = [];
    private token = 0;
    private last = '';
    constructor(
        private ctx: Context,
        private history: (id: string) => void,
    ) {
        add(
            this.element,
            heading('Event channels', 'Registered channels · capture is opt-in'),
            add(
                el('div', 'toolbar'),
                search('Search loaded channels', (v) => {
                    this.q = v;
                    this.last = '';
                    void this.refresh();
                }),
            ),
            this.panes.root,
        );
        this.panes.list.append(this.list);
        this.panes.detail.append(note('Select a channel'));
    }
    async refresh() {
        if (!this.ctx.world) return;
        const t = ++this.token;
        try {
            const p = page<Channel>(
                await this.ctx.call('listEvents', {
                    limit: this.ctx.settings.limit,
                    ...(this.cursor ? { cursor: this.cursor } : {}),
                }),
            );
            const caps = asArray<CaptureInfo>(await this.ctx.call('describeCapture'));
            if (t !== this.token) return;
            const items = p.items.filter((x) =>
                (x.label + ' ' + x.id).toLowerCase().includes(this.q.toLowerCase()),
            );
            const sig = jsonText([items, this.id, caps.find((c) => c.stream === 'events')]);
            if (sig === this.last) return;
            this.last = sig;
            const wrap = el('div');
            add(
                wrap,
                note('Source · registered event definitions'),
                rows(
                    items,
                    (x) => x.id,
                    (x) => x.label,
                    (x) => x.id,
                    this.id,
                    (x) => {
                        this.id = x.id;
                        this.last = '';
                        void this.refresh();
                    },
                    (x) => x.description ?? x.label,
                ),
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
            const x = items.find((i) => i.id === this.id);
            if (!x) return;
            const cap = caps.find((c) => c.stream === 'events');
            const d = el('div', 'inspector');
            d.dataset.foldScope = JSON.stringify([this.ctx.session, this.ctx.world?.id, this.ctx.world?.epoch, 'channel', x.id]);
            add(
                d,
                el('h2', '', x.label),
                x.description ? el('p', 'muted', x.description) : null,
                el('code', '', x.id),
                note(
                    cap
                        ? cap.enabled
                            ? 'Recording enabled'
                            : 'Recording off'
                        : 'Capture status unavailable',
                ),
                button('View channel history', () => this.history(x.id)),
                button('Copy ID', () => copy(x.id)),
                section('Capture metadata', inspectorMetadata((cap ?? null) as Json, 'capture')),
            );
            this.panes.showDetail(d);
        } catch (e) {
            if (t === this.token) fail(this.list, e);
        }
    }
    dispose() {
        this.token++;
    }
}
