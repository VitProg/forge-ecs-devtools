import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { createWorld, component, tag, event, state, resource } from '@forge-ecs/core';
import { attachDevtools } from '@forge-ecs/devtools';
import { mountPanel } from '../../apps/chrome/src/app';
import { defaults } from '../../apps/chrome/src/settings';
import type { Operation, Json } from '@forge-ecs/devtools/protocol';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let diagnostics = () => '';
async function until(check: () => boolean, description: string) {
    const deadline = Date.now() + 3000;
    while (!check()) {
        if (Date.now() > deadline) throw Error('Timed out: ' + description + '\n' + diagnostics());
        await delay(5);
    }
}

test('panel navigation, entity filters, query execution and capture use a real bridge', async () => {
    const win = new Window({ url: 'http://localhost/' });
    win.happyDOM.setViewport({ width: 320, height: 700 });
    assert.equal(win.matchMedia('(max-width:599px)').matches, true);
    const keys = ['window', 'document', 'HTMLElement', 'Event', 'KeyboardEvent', 'MutationObserver'] as const;
    const previous = new Map(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
    for (const key of keys)
        Object.defineProperty(globalThis, key, {
            configurable: true,
            writable: true,
            value: key === 'window' ? win : win[key],
        });
    const world = createWorld();
    const Name = component(() => ({ value: '' }));
    const Active = tag({ name: 'Active' });
    const Pulse = event({ name: 'Pulse' });
    const Game = state({ stableId: 'game', createData: () => ({ score: 0 }) });
    const Settings = resource();
    world.types.component(Name).tag(Active);
    world.newEntity().set(Name, { value: 'Alpha' }).setTag(Active);
    for (let i = 0; i < 2304; i++) world.newEntity();
    world.state.register(Game);
    world.setResource(Settings, { speed: 2 });
    world.initialize();
    const bridge = attachDevtools({
        enabled: true,
        worlds: [
            {
                world,
                label: 'UI world',
                observeCore: true,
                descriptors: [
                    { id: 'name', definition: Name },
                    { id: 'active', definition: Active },
                ],
                states: [{ id: 'game', definition: Game }],
                resources: [{ id: 'settings', definition: Settings }],
                events: [{ id: 'pulse', definition: Pulse }],
                systems: [{ id: 'work' }],
            },
        ],
    });
    const worldId = bridge.worldId(world)!;
    const capturing = (stream: string) => {
        const response = bridge.request({ v: 1, id: 'capture', op: 'describeCapture', worldId });
        return (
            response.ok &&
            (response.data as unknown as { stream: string; enabled: boolean }[]).some(
                (x) => x.stream === stream && x.enabled,
            )
        );
    };
    let panel: Awaited<ReturnType<typeof mountPanel>> | undefined;
    const requests: Operation[] = [];
    try {
        const host = win.document.createElement('div') as unknown as HTMLElement;
        win.document.body.append(host as never);
        diagnostics = () => 'Requests: ' + requests.join(', ') + '\nDOM: ' + host.textContent?.slice(0, 4000);
        panel = await mountPanel({
            host,
            preview: true,
            settings: { ...defaults, interval: 500 },
            request: async (op: Operation, worldId?: string, args?: Record<string, Json>) => {
                requests.push(op);
                return bridge.request({
                    v: 1,
                    id: String(requests.length),
                    op,
                    ...(worldId ? { worldId } : {}),
                    ...(args ? { args } : {}),
                });
            },
        });
        const findButton = (text: string) =>
            Array.from(host.querySelectorAll('button')).find(
                (b) => b.textContent?.trim() === text || b.getAttribute('aria-label') === text,
            );
        const click = async (text: string) => {
            await until(() => !!findButton(text), text);
            findButton(text)!.click();
        };
        await until(() => !!host.textContent?.includes('Registered descriptors'), 'world overview');
        assert.equal(host.querySelectorAll('[role=tab]').length, 8);
        const polls = requests.filter((op) => op === 'describeWorld').length;
        await click('Refresh');
        await until(() => requests.filter((op) => op === 'describeWorld').length > polls, 'world refresh');
        assert.equal(requests.includes('countQuery'), false, 'overview must not scan automatically');
        assert.equal(
            requests.includes('listEntities') || requests.includes('query'),
            false,
            'overview must not enumerate automatically',
        );
        await click('Calculate count');
        await until(() => !!host.textContent?.includes('Exact · 2305 entities'), 'world count');
        await click('Entities');
        await until(() => !!host.querySelector('button.entity-row'), 'entity rows');
        await click('Filters');
        await click('Add tag');
        await click('Active · tag · active');
        await until(() => requests.filter((op) => op === 'listEntities').length >= 2, 'filtered query');
        (host.querySelector('button.entity-row') as HTMLButtonElement).click();
        await until(() => !!host.textContent?.includes('Copy handle'), 'entity inspector');
        assert.ok(host.querySelector('[role=separator]'));
        await click('Queries');
        await click('Run query');
        await until(() => !!host.textContent?.includes('Results reflect the executed draft'), 'query run');
        await click('Count');
        await until(() => requests.includes('countQuery'), 'query count');
        await until(() => !!host.textContent?.includes('Exact count · 2305 entities'), 'query exact count');
        await click('Events');
        await click('History');
        await click('Start recording');
        await until(() => requests.includes('setCapture'), 'event capture');
        await until(() => capturing('events'), 'capture enabled');
        world.sendEvent(Pulse, { value: 1 });
        await click('Refresh');
        await until(() => !!host.textContent?.includes('dispatch-completed'), 'event history');
        await click('Resources');
        await until(() => requests.includes('listResources'), 'resources');
        await click('State');
        await until(() => requests.includes('listState'), 'state explorer');
        await click('Change log');
        await click('Start recording');
        await until(() => capturing('state'), 'state capture enabled');
        world.state.get(Game).set('score', 5);
        world.state.dispatch();
        await click('Refresh');
        await until(() => !!host.textContent?.includes('dispatch-committed'), 'state change log');
        await click('Systems');
        await until(() => requests.includes('listSystems'), 'systems');
        await click('Start profiling');
        await until(() => capturing('systems'), 'system profiling');
        await click('Settings');
        await until(() => !!host.textContent?.includes('Numeric precision'), 'settings');
        await delay(25);
        Object.defineProperty(win.document, 'hidden', { configurable: true, value: true });
        win.document.dispatchEvent(new win.Event('visibilitychange'));
        const beforeHidden = requests.length;
        await click('Refresh');
        await delay(550);
        assert.equal(requests.length, beforeHidden);
    } finally {
        panel?.dispose();
        diagnostics = () => '';
        bridge.dispose();
        world.dispose();
        await win.happyDOM.abort();
        for (const key of keys) {
            const descriptor = previous.get(key);
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else Reflect.deleteProperty(globalThis, key);
        }
    }
});
