import test from 'node:test';
import assert from 'node:assert/strict';
import { createPixi3DProvider } from '../dist/provider-3d.js';

test('3D highlight falls back while loading and disposes a late controller after close', async () => {
    const savedWindow = globalThis.window, savedDocument = globalThis.document;
    let strokes = 0, disposed = 0, resolveFactory;
    const ctx2 = { strokeRect() { strokes++; }, fillText() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} };
    const canvas = { isConnected: true, clientWidth: 100, clientHeight: 100,
        getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }) };
    globalThis.window = { requestAnimationFrame: () => 1, cancelAnimationFrame() {}, removeEventListener() {} };
    globalThis.document = { body: { appendChild() {} }, createElement: () => ({
        style: {}, getContext: () => ctx2, remove() {},
    }) };
    try {
        const matrix = { elements: [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1] };
        const root = { parent: null, children: [], visible: true, destroyed: false };
        const node = { parent: root, children: [], visible: true, destroyed: false, label: 'Mesh',
            geometry: {}, getGlobalTransform: () => matrix,
            getLocalBounds: () => ({ min: {x: 1,y: 1,z: 1}, max: {x: 2,y: 2,z: 2} }) };
        root.children.push(node);
        const context = { active: true, parent: root, renderer: { canvas, screen: {width:100,height:100} },
            view: { worldToScreen: p => p }, eachView() {}, eachSlot() {},
            createInspectionHighlight: () => new Promise(resolve => { resolveFactory = resolve; }) };
        const world = { entityEpoch: 1, isDisposed: false };
        const session = createPixi3DProvider(world, 'w', 'p', context).beginSession('test');
        const target = session.children().items[0].target;
        session.highlight(target);
        assert.equal(strokes, 1);
        session.dispose();
        resolveFactory({ update: () => true, owns: () => false, clear() {}, dispose() { disposed++; } });
        await Promise.resolve();
        assert.equal(disposed, 1);
    } finally {
        if (savedWindow === undefined) delete globalThis.window; else globalThis.window = savedWindow;
        if (savedDocument === undefined) delete globalThis.document; else globalThis.document = savedDocument;
    }
});
