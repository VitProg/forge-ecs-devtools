import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { Channels } from '../src/views/channels';
import { Catalog, Stream } from '../src/views/catalog';
import type { Context } from '../src/types';

test('capture and resource metadata use named fields and retain expansion on refresh', async () => {
    const win = new Window();
    for (const [key, value] of Object.entries({ window: win, document: win.document }))
        Object.defineProperty(globalThis, key, { value, configurable: true });
    const cap = { stream: 'events', enabled: true, newest: 5, dropped: 1, count: 4, bytes: 120 };
    const resource = { id: 'clock', label: 'Clock', present: true, revision: '2' };
    const page = (items: unknown[]) => ({ items, nextCursor: null, hasMore: false });
    const ctx = {
        session: 's', world: { id: 'w', epoch: 1 }, settings: { limit: 20 },
        async call(op: string) {
            if (op === 'listEvents') return page([{ id: 'event', label: 'Event' }]);
            if (op === 'describeCapture') return [cap];
            if (op === 'listResources') return page([resource]);
            if (op === 'inspectResource') return { info: resource, value: { kind: 'scalar', value: 42 } };
            if (op === 'readEvents') return {
                capture: cap, nextSequence: 1, gap: false,
                records: [{ sequence: 1, kind: 'event', id: 'event', capturedAt: 1,
                    metadata: { source: 'game', enabled: true }, value: { kind: 'scalar', value: 42 } }],
            };
        },
    } as unknown as Context;
    const channels = new Channels(ctx, () => {});
    await channels.refresh();
    channels.element.querySelector<HTMLButtonElement>('.data-row')!.click();
    await channels.refresh();
    assert.match(channels.element.querySelector('.inspector-fields')!.textContent!, /EnabledTrue/);
    assert.equal(channels.element.querySelector('.inspector pre'), null);

    const catalog = new Catalog(ctx, 'resources');
    await catalog.refresh();
    catalog.element.querySelector<HTMLButtonElement>('.data-row')!.click();
    await catalog.refresh();
    assert.match(catalog.element.querySelector('.inspector-fields')!.textContent!, /PresentTrue/);
    assert.equal(catalog.element.querySelector('.inspector pre'), null);

    const stream = new Stream(ctx, 'events');
    await stream.refresh();
    const capture = stream.element.querySelector<HTMLDetailsElement>('.section')!;
    capture.open = true;
    cap.count++;
    await stream.refresh();
    assert.equal(stream.element.querySelector<HTMLDetailsElement>('.section')!.open, true);
    stream.element.querySelector<HTMLButtonElement>('.data-row')!.click();
    assert.match(stream.element.querySelector('.inspector')!.textContent!, /Sourcegame/);
    assert.equal(stream.element.querySelector('.inspector pre'), null);
});
