import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { mountPanel } from '../../apps/chrome/src/app';
import { defaults } from '../../apps/chrome/src/settings';
import { previewRequest } from '../../apps/chrome/src/preview';
import type { DescriptorInfo, Json, Page } from '@forge-ecs/devtools/protocol';

test('friendly descriptor names and descriptions render as text in the inspector', async () => {
    const win = new Window({ url: 'http://localhost/' });
    const keys = ['window', 'document', 'HTMLElement', 'Event'] as const;
    const previous = new Map(keys.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
    for (const key of keys) Object.defineProperty(globalThis, key, {
        configurable: true, writable: true, value: key === 'window' ? win : win[key],
    });
    const host = win.document.createElement('div') as unknown as HTMLElement;
    win.document.body.append(host as never);
    const description = 'Coordinates <img src=x onerror=alert(1)> in metres';
    const panel = await mountPanel({
        host, preview: true, settings: { ...defaults, interval: 0 },
        request: async (op, world, args) => {
            const response = await previewRequest(op, world, args);
            if (op === 'listDescriptors' && response.ok) {
                const page = response.data as unknown as Page<DescriptorInfo>;
                const descriptor = page.items.find(x => x.id === 'position');
                if (descriptor) { descriptor.label = 'Позиция'; descriptor.description = description; }
                response.data = page as unknown as Json;
            }
            return response;
        },
    });
    const until = async (check: () => boolean) => {
        for (let i = 0; i < 250; i++) {
            if (check()) return;
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        throw Error('Timed out waiting for metadata UI');
    };
    try {
        await until(() => (host.querySelector<HTMLSelectElement>('[data-control=world]')?.options.length ?? 0) > 1);
        const world = host.querySelector<HTMLSelectElement>('[data-control=world]')!;
        world.value = 'city'; world.dispatchEvent(new win.Event('change') as unknown as Event);
        Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(x => x.textContent?.trim() === 'Entities')!.click();
        await until(() => !!host.querySelector('button.entity-row'));
        host.querySelector<HTMLButtonElement>('button.entity-row')!.click();
        await until(() => host.querySelector('.inspector')?.textContent?.includes(description) ?? false);
        const summary = Array.from(host.querySelectorAll('summary')).find(x => x.textContent?.includes('Позиция'))!;
        assert.equal(summary.title, description);
        assert.equal(host.querySelector('.inspector img'), null);
    } finally {
        panel.dispose(); await win.happyDOM.abort();
        for (const key of keys) {
            const descriptor = previous.get(key);
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else Reflect.deleteProperty(globalThis, key);
        }
    }
});
