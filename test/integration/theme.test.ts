import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { mountPanel } from '../../apps/chrome/src/app';
import { defaults } from '../../apps/chrome/src/settings';
import { previewRequest } from '../../apps/chrome/src/preview';

test('panel follows DevTools theme, respects Settings overrides and releases the host handler', async () => {
    const win = new Window({ url: 'http://localhost/' });
    let hostTheme = 'dark';
    let hostHandler: ((theme: string) => void) | undefined;
    const values: Record<string, unknown> = {
        window: win,
        document: win.document,
        HTMLElement: win.HTMLElement,
        Event: win.Event,
        matchMedia: () => ({ matches: false }),
        chrome: {
            devtools: {
                panels: {
                    get themeName() {
                        return hostTheme;
                    },
                    setThemeChangeHandler(handler?: (theme: string) => void) {
                        hostHandler = handler;
                    },
                },
            },
        },
    };
    const previous = new Map(
        Object.keys(values).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
    );
    for (const [key, value] of Object.entries(values))
        Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    const host = win.document.createElement('div') as unknown as HTMLElement;
    win.document.body.append(host as never);
    const panel = await mountPanel({
        host,
        preview: true,
        settings: { ...defaults, interval: 0 },
        request: previewRequest,
    });
    try {
        assert.equal(win.document.documentElement.dataset.theme, 'dark');
        hostTheme = 'default';
        hostHandler!('default');
        assert.equal(win.document.documentElement.dataset.theme, 'light');
        Array.from(host.querySelectorAll<HTMLButtonElement>('.tabs button'))
            .find((b) => b.textContent === 'Settings')!
            .click();
        const label = Array.from(host.querySelectorAll('label')).find(
            (l) => l.querySelector('.field-label')?.textContent === 'Theme',
        )!;
        const theme = label.querySelector('select')!;
        theme.value = 'dark';
        theme.dispatchEvent(new win.Event('change') as unknown as Event);
        assert.equal(win.document.documentElement.dataset.theme, 'dark');
        assert.equal(hostHandler, undefined, 'an explicit setting releases the host subscription');
        theme.value = 'system';
        theme.dispatchEvent(new win.Event('change') as unknown as Event);
        assert.equal(win.document.documentElement.dataset.theme, 'light');
        assert.equal(typeof hostHandler, 'function');
    } finally {
        panel.dispose();
        assert.equal(hostHandler, undefined);
        await win.happyDOM.abort();
        for (const [key, descriptor] of previous) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else Reflect.deleteProperty(globalThis, key);
        }
    }
});
