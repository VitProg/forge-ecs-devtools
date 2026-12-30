import { el, add, button, field, select, note } from '../dom';
import { heading } from './shared';
import { defaults } from '../settings';
import type { Context, View, Settings } from '../types';
export class SettingsView implements View {
    element = el('div', 'view');
    constructor(
        private ctx: Context,
        private apply: () => void,
        private reset: () => void,
    ) {
        this.render();
    }
    private render() {
        const s = this.ctx.settings;
        const box = el('div', 'settings-grid');
        const choose = (key: keyof Settings, label: string, values: (string | number)[]) => {
            const ctrl = select(
                values.map((v) => ({ value: String(v), label: v === 0 ? 'Off' : String(v) })),
                String(s[key]),
                (v) => {
                    Object.assign(s, { [key]: typeof s[key] === 'number' ? Number(v) : v });
                    this.apply();
                },
            );
            box.append(field(label, ctrl));
        };
        choose('theme', 'Theme', ['system', 'light', 'dark']);
        choose('density', 'Density', ['comfortable', 'compact']);
        choose('interval', 'Auto refresh (ms)', [0, 500, 1000, 2000, 5000]);
        choose('limit', 'Page size (rows)', [25, 50, 100]);
        choose('precision', 'Numeric precision (significant digits)', [2, 4, 6, 8]);
        choose('lease', 'Recording lease (seconds)', [30]);
        for (const [key, label] of [
            ['expand', 'Expand inspector sections'],
            ['diff', 'Highlight observed differences'],
        ] as const) {
            const c = el('input');
            c.type = 'checkbox';
            c.checked = s[key];
            c.onchange = () => {
                s[key] = c.checked;
                this.apply();
            };
            box.append(add(el('label', 'check'), c, label));
        }
        const frame = el('input');
        frame.type = 'url';
        frame.placeholder = 'https://example.com/frame';
        const frames = el('div');
        const renderFrames = () => {
            frames.replaceChildren();
            for (const url of s.frames)
                frames.append(
                    add(
                        el('div', 'metric'),
                        el('code', '', url),
                        button('Remove', () => {
                            s.frames = s.frames.filter((x) => x !== url);
                            this.apply();
                            renderFrames();
                        }),
                    ),
                );
        };
        const status = el('div');
        const verify = el('input');
        verify.type = 'checkbox';
        const addFrame = button('Add known frame', () => {
            try {
                const u = new URL(frame.value);
                if (!['http:', 'https:'].includes(u.protocol) || !verify.checked)
                    throw Error('Enter an HTTP(S) URL and confirm it is unique.');
                if (s.frames.length >= 10) throw Error('Frame limit reached');
                if (!s.frames.includes(u.href)) s.frames.push(u.href);
                frame.value = '';
                verify.checked = false;
                this.apply();
                renderFrames();
                status.replaceChildren(note('Frame saved'));
            } catch (e) {
                status.replaceChildren(note(String(e), 'error'));
            }
        });
        renderFrames();
        this.element.replaceChildren(
            heading('Settings', 'Local UI preferences · no gameplay changes'),
            box,
            el('h2', '', 'Known frames'),
            note(
                'Only direct frames in the main document are supported. Duplicate URLs and URLs that cannot be verified are blocked.',
            ),
            field('Frame URL', frame),
            add(el('label', 'check'), verify, 'I confirm this URL identifies one frame'),
            addFrame,
            status,
            frames,
            el('h2', '', 'Reset'),
            note('Reset local UI preferences only. Recording is never started by saved settings.'),
            button('Reset preferences', () => {
                Object.assign(s, structuredClone(defaults));
                this.apply();
                this.reset();
                this.render();
            }),
        );
    }
    async refresh() {}
}
