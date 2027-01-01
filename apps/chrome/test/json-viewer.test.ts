import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { jsonViewer } from '../src/json-viewer';
import { replaceStable } from '../src/dom';

test('JSON viewer safely renders values and retains paths across polling', async () => {
    const win = new Window();
    for (const [key, value] of Object.entries({
        window: win, document: win.document, Node: win.Node, HTMLElement: win.HTMLElement,
    })) Object.defineProperty(globalThis, key, { value, configurable: true });

    const host = document.createElement('div');
    document.body.append(host);
    const hostile = '<img src=x onerror=alert(1)>';
    const panel = (reverse = false) => {
        const node = document.createElement('div');
        node.dataset.foldScope = 'scene-node';
        const data = reverse
            ? { other: [null, hostile], nested: { child: { value: 42 } }, [hostile]: hostile }
            : { nested: { child: { value: 42 } }, other: [null, hostile], [hostile]: hostile };
        node.append(jsonViewer(data));
        return node;
    };
    const ready = async () => {
        for (let i = 0; i < 100 && !host.querySelector('.json-formatter-row'); i++)
            await new Promise(resolve => setTimeout(resolve, 10));
        assert.ok(host.querySelector('.json-formatter-row'));
    };
    const row = (path: string) => Array.from(host.querySelectorAll<HTMLElement>('.json-formatter-row'))
        .find(n => n.dataset.path === path);
    const toggle = (path: string) => row(path)!.querySelector<HTMLElement>(':scope > .json-formatter-toggler-link')!;
    const action = (label: string) => Array.from(host.querySelectorAll('button'))
        .find(b => b.textContent === label)!.click();

    replaceStable(host, panel());
    await ready();
    toggle('["nested"]').click();
    toggle('["nested","child"]').click();
    toggle('["other"]').click();
    assert.equal(row('["nested","child"]')!.classList.contains('json-formatter-open'), true);
    assert.equal(host.querySelector('img'), null);
    assert.match(host.textContent!, /<img src=x onerror=alert\(1\)>/);
    assert.ok(host.querySelector('.json-formatter-null'));

    replaceStable(host, panel(true));
    await ready();
    assert.equal(row('["nested","child"]')!.classList.contains('json-formatter-open'), true);
    assert.equal(row('["other"]')!.classList.contains('json-formatter-open'), true);
    action('Collapse all');
    assert.equal(host.querySelectorAll('.json-formatter-open').length, 0);
    action('Expand all');
    assert.ok(row('["nested","child"]')!.classList.contains('json-formatter-open'));
    assert.equal(host.querySelector('img'), null);
    const different = panel();
    different.dataset.foldScope = 'different-node';
    replaceStable(host, different);
    await ready();
    assert.equal(row('["nested"]')!.classList.contains('json-formatter-open'), false);
});
