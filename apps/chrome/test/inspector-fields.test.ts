import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { inspectorFields, inspectorMetadata, renderInspectorValue } from '../src/inspector-fields';
import { replaceStable } from '../src/dom';

test('typed inspector renders pose axes, column-major matrices and bounded fallback', async () => {
    const win = new Window();
    Object.defineProperty(globalThis, 'document', { value: win.document, configurable: true });
    try {
        const fields = inspectorFields({
            logical: { x: 1.23456789, y: 2, height: 3, yaw: 0.5, pitch: null,
                scale: { x: 1, y: 1, z: 1 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } },
            sceneWorldMatrix: Array.from({ length: 16 }, (_, i) => i),
            visible: false, missing: null, capturedAt: 1798733456789,
        }, ['logical', 'sceneWorldMatrix', 'visible', 'missing', 'capturedAt']);
        assert.ok(fields.querySelector('.inspector-pose'));
        assert.ok(fields.querySelector('[data-axis="height"]'));
        assert.ok(fields.querySelector('[data-axis="yaw"]'));
        assert.ok(fields.querySelector('[data-axis="w"]'));
        assert.ok(fields.querySelector('[title="1.23456789"]'));
        assert.equal(fields.querySelector('[title="1798733456789"]')?.textContent, '1798733456789');
        assert.deepEqual([...fields.querySelectorAll('.inspector-matrix tr:first-child td')].map(n => n.textContent),
            ['0', '4', '8', '12']);
        assert.match(fields.textContent ?? '', /False/);
        assert.match(fields.textContent ?? '', /Not provided/);
        const array = renderInspectorValue(Array.from({ length: 100 }, (_, i) => i), 'items');
        assert.equal(array.querySelectorAll('.inspector-field').length, 24);
        assert.match(array.textContent ?? '', /More items in Raw data/);
    } finally { await win.happyDOM.close(); }
});

test('field folds persist for the same target and reset when target changes', async () => {
    const win = new Window();
    Object.defineProperty(globalThis, 'document', { value: win.document, configurable: true });
    const root = win.document.createElement('div') as unknown as HTMLElement;
    const panel = (scope: string) => {
        const p = document.createElement('div');
        p.dataset.foldScope = scope;
        p.append(inspectorFields({ material: { texture: { width: 10 } } }, ['material']));
        return p;
    };
    try {
        replaceStable(root, panel('a'));
        const nested = root.querySelectorAll('details')[1]!;
        nested.open = true;
        replaceStable(root, panel('a'));
        assert.equal(root.querySelectorAll('details')[1]!.open, true);
        replaceStable(root, panel('b'));
        assert.equal(root.querySelectorAll('details')[1]!.open, false);
    } finally { await win.happyDOM.close(); }
});

test('root metadata uses namespaced typed fields and supports scalar values', async () => {
    const win = new Window();
    Object.defineProperty(globalThis, 'document', { value: win.document, configurable: true });
    try {
        const metadata = inspectorMetadata({ count: 42, nested: { active: true } }, 'capture');
        assert.equal(metadata.querySelector('[data-fold-key="field:capture/nested"]')?.tagName, 'DETAILS');
        assert.equal(metadata.querySelector('.inspector-number')?.textContent, '42');
        assert.equal(inspectorMetadata(false).textContent, 'False');
        assert.equal(metadata.querySelector('pre'), null);
    } finally { await win.happyDOM.close(); }
});

test('metadata property names cannot access inherited renderer registry entries', async () => {
    const win = new Window();
    Object.defineProperty(globalThis, 'document', { value: win.document, configurable: true });
    try {
        const input = JSON.parse('{"constructor":{"value":1},"__proto__":{"value":2},"toString":{"value":3}}');
        const fields = inspectorMetadata(input);
        assert.equal(fields.querySelectorAll('.inspector-field').length, 6);
        assert.deepEqual([...fields.querySelectorAll('.inspector-number')].map(n => n.textContent), ['1', '2', '3']);
    } finally { await win.happyDOM.close(); }
});
