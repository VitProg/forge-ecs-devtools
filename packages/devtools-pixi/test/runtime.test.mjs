import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld, component } from '@forge-ecs/core';
import { Container, Sprite, Texture } from 'pixi.js';
import { createPixiFeature, PixiVisual, PixiRenderContexts, PixiSelectionRequest } from '@forge-ecs/pixi';
import { Container3D, Mesh3D, BatchedMesh3D, CubeGeometry, FlatMaterial, Matrix4, Ray, Vector3 } from '@pixi/3d';
import { createPixi3DFeature, createPixi3DBatchSlotPool, setPixi3DBatchSlot, setPixi3DVisual, markPixi3DDirty, Pixi3DRenderContexts, Pixi3DDynamic, interpolatePixi3DPose, mapLogicalXYToWorldXZ } from '@forge-ecs/pixi-3d';
import { discoverPixiProviders } from '../dist/index.js';
import { ExactPicker } from '../dist/exact-pick.js';

const Position = component(() => ({ x: 0, y: 0 }));

test('world-only discovery isolates multiple 2D parents and resolves nested owners', () => {
    const world = createWorld(), a = new Container(), b = new Container();
    world.types.component(Position);
    for (const parent of [a, b]) world.features.add(createPixiFeature({ parent, position: Position, picking: false }));
    world.initialize();
    const make = () => {
        const root = new Container(), child = new Sprite(Texture.WHITE);
        root.addChild(child);
        const entity = world.newEntity().set(Position, { x: 3, y: 4 }).set(PixiVisual, { create: () => root });
        return { entity, root, child };
    };
    const first = make(), second = make();
    world.render(0);
    b.addChild(second.root);
    const providers = discoverPixiProviders(world, 'w');
    assert.equal(providers.length, 2);
    const sessions = providers.map(p => p.beginSession('test'));
    const h = e => ({ worldId: 'w', epoch: e.epoch, id: e.id, generation: e.generation });
    assert.equal(sessions[0].inspectViews(h(first.entity)).length, 1);
    assert.equal(sessions[0].inspectViews(h(second.entity)).length, 0);
    assert.equal(sessions[1].inspectViews(h(second.entity)).length, 1);
    const page = sessions[0].children();
    const root = page.items[0];
    assert.equal(root.owned, true);
    assert.equal(sessions[0].children(root.target.nodeId).items[0].target.entity.id, first.entity.id);
    assert.throws(() => sessions[0].children(undefined, 'children%3Aother:1'));
    first.entity.destroy();
    assert.equal(sessions[0].resolve(root.target.nodeId), null);
    for (const session of sessions) session.dispose();
    world.dispose();
});

test('batch snapshot is exact before rendering and stale leases cannot be read after reuse', () => {
    const world = createWorld(), parent = new Container3D();
    const batch = new BatchedMesh3D({ size: 1 });
    parent.addChild(batch);
    world.types.component(Position);
    world.features.add(createPixi3DFeature({ parent, position: Position }));
    world.initialize();
    const pool = createPixi3DBatchSlotPool(batch), geometry = new CubeGeometry(), material = new FlatMaterial();
    batch.setMaterialAt(0, material);
    const lease = pool.allocate(), entity = world.newEntity().set(Position, { x: 2, y: 3 });
    lease.setGeometry(geometry);
    setPixi3DBatchSlot(entity, lease);
    const matrix = new Matrix4().makeTranslation(4, 5, 6);
    lease.setMatrix(matrix, entity.gid);
    lease.setVisible(true, entity.gid);
    const snapshot = lease.readSnapshot(entity.gid);
    assert.equal(snapshot.geometry, geometry);
    assert.deepEqual(Array.from(snapshot.matrix.elements), Array.from(matrix.elements));
    const provider = discoverPixiProviders(world, 'w')[0], session = provider.beginSession('test');
    const handle = { worldId: 'w', epoch: entity.epoch, id: entity.id, generation: entity.generation };
    const target = session.inspectViews(handle)[0].target;
    entity.destroy();
    const replacement = pool.allocate();
    assert.equal(lease.readSnapshot(), undefined);
    assert.equal(session.resolve(target.nodeId), null);
    replacement.release();
    session.dispose(); pool.dispose(); world.dispose(); parent.destroy({ children: true }); geometry.destroy(); material.destroy();
});

test('exact triangle picking compares world distances with nonuniform and mirrored transforms', () => {
    const geometry = new CubeGeometry();
    const picker = new ExactPicker();
    const ray = new Ray(new Vector3(0, 0, 10), new Vector3(0, 0, -1));
    const near = {}, far = {};
    const nearMatrix = new Matrix4().set(-2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.5, 4, 0, 0, 0, 1);
    const farMatrix = new Matrix4().set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 4, 0, 0, 0, 0, 1);
    picker.begin(); picker.frame();
    assert.equal(picker.hit(ray, [{ node: far, geometry, world: farMatrix }, { node: near, geometry, world: nearMatrix }]), near);
    assert.equal(picker.pending, false);
    picker.end(); geometry.destroy();
});
import { Window } from 'happy-dom';
import { createSceneProvider } from '../dist/common.js';
import { attachDevtools } from '../dist/index.js';

test('disabled facade does not discover renderer contexts', () => {
    const world = createWorld(); world.initialize();
    const original = world.getCatalog;
    world.getCatalog = () => { throw new Error('unexpected catalog scan'); };
    const connection = attachDevtools(world, { enabled: false });
    connection.dispose();
    world.getCatalog = original; world.dispose();
});

test('picker consumes the complete gesture and removes listeners on reset', () => {
    const win = new Window(), oldWindow = globalThis.window, oldDocument = globalThis.document;
    globalThis.window = win; globalThis.document = win.document;
    const frames = new Map(); let serial = 0;
    win.requestAnimationFrame = cb => { const id = ++serial; frames.set(id, cb); return id; };
    win.cancelAnimationFrame = id => frames.delete(id);
    win.HTMLCanvasElement.prototype.getContext = () => ({
        strokeRect() {}, fillText() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
    });
    const canvas = win.document.createElement('canvas');
    win.document.body.append(canvas);
    const world = createWorld(); world.initialize();
    const root = {}, node = {}, owners = new Map();
    const adapter = {
        kind: 'test', root, canvas, canFocus: false, active: () => true,
        children: n => n === root ? [node] : [], parent: n => n === node ? root : null,
        index: () => ({ owners, slots: new Map() }), nodesFor: () => [],
        valid: () => true, label: () => 'node', describe: () => null,
        screenBounds: () => null, point: (x, y) => ({ x, y }), hit: () => node, focus() {},
    };
    const session = createSceneProvider(world, 'w', 'p', adapter).beginSession('owner');
    let game = 0;
    canvas.addEventListener('pointerdown', () => game++);
    win.addEventListener('pointerup', () => game++);
    win.addEventListener('click', () => game++);
    const frame = () => { const entries = [...frames.values()]; frames.clear(); for (const fn of entries) fn(0); };
    try {
        session.startPick();
        canvas.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        frame();
        assert.notEqual(session.pollPick().state, 'selected');
        win.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true }));
        win.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
        frame();
        assert.equal(session.pollPick().state, 'selected');
        session.stopPick();
        assert.equal(game, 0);
        canvas.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true }));
        assert.equal(game, 1);
        session.startPick();
        canvas.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, button: 0 }));
        frame(); session.stopPick();
        win.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true }));
        win.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
        assert.equal(game, 1);
        session.startPick(); world.reset(); frame();
        assert.equal(frames.size, 0);
        canvas.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true }));
        assert.equal(game, 2);
    } finally {
        session.dispose(); world.dispose(); win.close();
        globalThis.window = oldWindow; globalThis.document = oldDocument;
    }
});

test('direct 3D mesh inspector serializes only scalar values from observable transforms', () => {
    const world = createWorld(), parent = new Container3D();
    world.types.component(Position);
    world.features.add(createPixi3DFeature({ parent, position: Position }));
    world.initialize();
    const geometry = new CubeGeometry(), material = new FlatMaterial();
    const mesh = new Mesh3D({ geometry, material });
    const entity = world.newEntity().set(Position, { x: 3, y: 4 });
    setPixi3DVisual(entity, () => mesh);
    markPixi3DDirty(entity); world.render(0.5);
    const session = discoverPixiProviders(world, 'w')[0].beginSession('test');
    const view = session.inspectViews({ worldId: 'w', epoch: entity.epoch, id: entity.id, generation: entity.generation })[0];
    assert.equal(view.kind, 'Mesh3D');
    assert.doesNotThrow(() => JSON.stringify(view));
    assert.deepEqual(Object.keys(view.details.local.position).sort(), ['x', 'y', 'z']);
    assert.doesNotThrow(() => JSON.stringify(session.resolve(view.target.nodeId)));
    session.dispose(); world.dispose(); parent.destroy({ children: true }); geometry.destroy(); material.destroy();
});
test('2D nested transforms and hidden ancestors are observed without modifying the scene', () => {
    const world = createWorld(), parent = new Container(), outer = new Container();
    outer.position.set(10, 20); outer.scale.set(2, 3); outer.addChild(parent);
    world.types.component(Position);
    world.features.add(createPixiFeature({ parent, position: Position, picking: false }));
    world.initialize();
    const root = new Container(), sprite = new Sprite(Texture.WHITE);
    sprite.width = 4; sprite.height = 6; root.addChild(sprite);
    const entity = world.newEntity().set(Position, { x: 3, y: 4 }).set(PixiVisual, { create: () => root });
    world.render(0);
    const session = discoverPixiProviders(world, 'w')[0].beginSession('test');
    const handle = { worldId: 'w', epoch: entity.epoch, id: entity.id, generation: entity.generation };
    let view = session.inspectViews(handle)[0];
    assert.equal(view.details.world.tx, 16); assert.equal(view.details.world.ty, 32);
    assert.equal(view.details.world.a, 2); assert.equal(view.details.world.d, 3);
    outer.visible = false;
    view = session.inspectViews(handle)[0];
    assert.equal(view.visible, false); assert.match(view.details.reason, /hidden/);
    session.dispose(); world.dispose(); outer.destroy({ children: true });
});

test('3D pose interpolation clamps alpha, maps XY to XZ and respects static dirty and dynamic', () => {
    const a = 179 * Math.PI / 180, b = -179 * Math.PI / 180;
    assert.ok(Math.abs(Math.abs(interpolatePixi3DPose({ x: 0, y: 0, yaw: a }, { x: 10, y: 8, yaw: b }, .5).yaw) - Math.PI) < 1e-6);
    assert.equal(interpolatePixi3DPose({ x: 0, y: 0 }, { x: 10, y: 8 }, 2).x, 10);
    const q = interpolatePixi3DPose(
        { x: 0, y: 0, quaternion: { x: 0, y: 0, z: 0, w: 1 } },
        { x: 0, y: 0, quaternion: { x: 0, y: 0, z: 0, w: -1 } }, .5);
    assert.equal(Math.abs(q.quaternion.w), 1);
    const world = createWorld(), parent = new Container3D(), root = new Container3D();
    let current = { x: 10, y: 8, height: 4 }, alpha = .5;
    world.features.add(createPixi3DFeature({
        parent, readPose: () => current, readPreviousPose: () => ({ x: 0, y: 0, height: 0 }),
        getAlpha: () => alpha, mapPose: mapLogicalXYToWorldXZ,
    }));
    world.initialize();
    const entity = world.newEntity(); setPixi3DVisual(entity, () => root); markPixi3DDirty(entity);
    world.render(0);
    assert.deepEqual([root.position.x, root.position.y, root.position.z], [5, 2, 4]);
    current = { x: 20, y: 10, height: 6 }; alpha = 2;
    world.render(0); assert.equal(root.position.x, 5);
    markPixi3DDirty(entity); world.render(0);
    assert.deepEqual([root.position.x, root.position.y, root.position.z], [20, 6, 10]);
    current = { x: 30, y: 12, height: 7 };
    entity.setTag(Pixi3DDynamic); world.render(0); assert.equal(root.position.x, 30);
    world.dispose(); parent.destroy({ children: true });
});

test('equal numeric entity IDs in different worlds and reset/load cannot resolve old targets', () => {
    const setup = () => {
        const world = createWorld(), parent = new Container();
        world.types.component(Position); world.features.add(createPixiFeature({ parent, position: Position }));
        world.initialize();
        return { world, parent };
    };
    const a = setup(), b = setup();
    const create = world => world.newEntity().set(Position, { x: 1, y: 2 }).set(PixiVisual, { create: () => new Sprite(Texture.WHITE) });
    const ea = create(a.world), eb = create(b.world); a.world.render(0); b.world.render(0);
    assert.equal(ea.id, eb.id);
    const sa = discoverPixiProviders(a.world, 'a')[0].beginSession('a');
    const sb = discoverPixiProviders(b.world, 'b')[0].beginSession('b');
    const ha = { worldId: 'a', epoch: ea.epoch, id: ea.id, generation: ea.generation };
    const hb = { worldId: 'b', epoch: eb.epoch, id: eb.id, generation: eb.generation };
    const target = sa.inspectViews(ha)[0].target;
    assert.throws(() => sb.inspectViews(ha)); assert.equal(sb.inspectViews(hb).length, 1);
    const snapshot = a.world.save(); a.world.reset();
    assert.equal(sa.resolve(target.nodeId), null);
    a.world.load(snapshot);
    assert.equal(sa.resolve(target.nodeId), null);
    sa.dispose(); sb.dispose(); a.world.dispose(); b.world.dispose();
    a.parent.destroy({ children: true }); b.parent.destroy({ children: true });
});
test('viewport, singular transform and hidden diagnostics use observed bounds', () => {
    const world = createWorld(), parent = new Container();
    world.types.component(Position);
    world.features.add(createPixiFeature({ parent, position: Position, renderer: { screen: { width: 100, height: 100 } } }));
    world.initialize();
    const sprite = new Sprite(Texture.WHITE);
    const entity = world.newEntity().set(Position, { x: 10, y: 10 }).set(PixiVisual, { create: () => sprite });
    world.render(0);
    const session = discoverPixiProviders(world, 'w')[0].beginSession('test');
    const handle = { worldId: 'w', epoch: entity.epoch, id: entity.id, generation: entity.generation };
    assert.equal(session.inspectViews(handle)[0].details.inViewport, true);
    sprite.x = 1000;
    let view = session.inspectViews(handle)[0];
    assert.equal(view.visible, false); assert.equal(view.details.reason, 'outside viewport');
    sprite.scale.set(0);
    view = session.inspectViews(handle)[0]; assert.match(view.details.reason, /singular/);
    sprite.visible = false;
    assert.match(session.inspectViews(handle)[0].details.reason, /hidden/);
    session.dispose(); world.dispose(); parent.destroy({ children: true });
});

test('facade discovers replacement context and closes the old session', () => {
    const world = createWorld(), parent = new Container();
    world.types.component(Position);
    world.features.add(createPixiFeature({ parent, position: Position })); world.initialize();
    const connection = attachDevtools(world);
    const worldId = connection.worldId(world);
    let serial = 0;
    const request = (op, args = {}) => connection.request({ v: 1, id: String(++serial), op, worldId, args });
    try {
        const first = request('renderer.discover').data[0];
        const opened = request('renderer.session.open', { owner: 'test', providerId: first.id });
        assert.equal(opened.ok, true);
        const old = world.getResource(PixiRenderContexts)[0];
        const next = Object.defineProperty([{ ...old, active: true }], Symbol.for('forge-ecs.render-contexts.v1'), { value: true });
        world.setResource(PixiRenderContexts, next);
        const second = request('renderer.discover').data[0];
        assert.notEqual(first.id, second.id);
        const stale = request('renderer.session.touch', { owner: 'test', sessionId: opened.data.id });
        assert.equal(stale.ok, false);
        assert.equal(request('renderer.discover').data[0].id, second.id);
    } finally { connection.dispose(); world.dispose(); parent.destroy({ children: true }); }
});

test('search reports an incomplete tree and paging cursors cannot cross queries', () => {
    const world = createWorld(); world.initialize();
    const root = {}, children = Array.from({ length: 50002 }, () => ({}));
    const adapter = {
        kind: 'test', root, canFocus: false, active: () => true,
        children: n => n === root ? children : [], parent: n => n === root ? null : root,
        index: () => ({ owners: new Map(), slots: new Map() }), nodesFor: () => [],
        valid: () => true, label: () => 'node', describe: () => null,
        screenBounds: () => null, point: () => null, hit: () => null, focus() {},
    };
    const session = createSceneProvider(world, 'w', 'p', adapter).beginSession('test');
    const result = session.search('absent');
    assert.match(result.costWarning, /50000/); assert.equal(result.total, undefined);
    const page = session.search('node', undefined, 2);
    assert.ok(page.nextCursor);
    assert.throws(() => session.search('other', page.nextCursor, 2));
    session.dispose(); world.dispose();
});
test('attached but unused renderer tools add no scene scans, listeners, frames or clocks to real sync', () => {
    const world = createWorld(), p2 = new Container(), p3 = new Container3D();
    let listeners = 0, clocks = 0, frames = 0, catalog = 0, queries = 0, reads = 0, scans = 0, bvh = 0;
    const canvas = { addEventListener() { listeners++; }, removeEventListener() { listeners++; } };
    const renderer = { canvas, screen: { width: 100, height: 100 }, events: { mapPositionToPoint() { throw new Error('unexpected map'); } } };
    world.types.component(Position);
    world.features.add(createPixiFeature({ parent: p2, position: Position, renderer }));
    world.features.add(createPixi3DFeature({
        parent: p3, renderer, readPose: () => { reads++; return { x: 1, y: 2 }; },
        getAlpha: () => .5, mapPose: mapLogicalXYToWorldXZ,
    }));
    world.initialize();
    world.newEntity().set(Position, { x: 1, y: 2 }).set(PixiVisual, { create: () => new Sprite(Texture.WHITE) });
    const geometry = new CubeGeometry(), material = new FlatMaterial();
    let proto = geometry, descriptor;
    while (proto && !(descriptor = Object.getOwnPropertyDescriptor(proto, 'bvh'))) proto = Object.getPrototypeOf(proto);
    Object.defineProperty(geometry, 'bvh', { configurable: true, get() { bvh++; return descriptor.get.call(this); } });
    const e3 = world.newEntity(); setPixi3DVisual(e3, () => new Mesh3D({ geometry, material })); e3.setTag(Pixi3DDynamic);
    world.render(.5);
    for (const context of world.getResource(Pixi3DRenderContexts)) {
        const views = context.eachView, slots = context.eachSlot;
        context.eachView = (...args) => { scans++; return views(...args); };
        context.eachSlot = (...args) => { scans++; return slots(...args); };
    }
    for (const token of ['PixiRenderContexts']) {
        for (const context of world.getResource(PixiRenderContexts)) {
            const each = context.eachView;
            context.eachView = (...args) => { scans++; return each(...args); };
        }
    }
    const originalQuery = world.query.bind(world), originalCatalog = world.getCatalog.bind(world);
    world.query = (...args) => { queries++; return originalQuery(...args); };
    world.getCatalog = (...args) => { catalog++; return originalCatalog(...args); };
    const originalNow = Date.now, originalRAF = globalThis.requestAnimationFrame;
    Date.now = () => { clocks++; return originalNow(); };
    globalThis.requestAnimationFrame = () => { frames++; return 0; };
    let connection;
    try {
        const run = () => { queries = reads = scans = listeners = clocks = frames = catalog = bvh = 0;
            for (let i = 0; i < 100; i++) world.render(.5);
            return { queries, reads, scans, listeners, clocks, frames, catalog, bvh }; };
        const baseline = run();
        connection = attachDevtools(world);
        const attached = run();
        assert.equal(attached.queries, baseline.queries);
        assert.equal(attached.reads, baseline.reads);
        for (const key of ['scans', 'listeners', 'clocks', 'frames', 'catalog', 'bvh']) assert.equal(attached[key], 0, key);
    } finally {
        connection?.dispose(); Date.now = originalNow; globalThis.requestAnimationFrame = originalRAF;
        world.dispose(); p2.destroy({ children: true }); p3.destroy({ children: true }); geometry.destroy(); material.destroy();
    }
});
test('pre-existing Pixi capture handlers cannot send gameplay selections during inspection', () => {
    const win = new Window(), oldWindow = globalThis.window, oldDocument = globalThis.document;
    globalThis.window = win; globalThis.document = win.document;
    const canvas = win.document.createElement('canvas'); win.document.body.append(canvas);
    const features = { click: true, move: true, globalMove: true };
    const renderer = { canvas, screen: { width: 100, height: 100 }, events: {
        features, mapPositionToPoint(p, x, y) { p.x = x; p.y = y; },
    } };
    const world = createWorld(), parent = new Container();
    world.types.component(Position);
    world.features.add(createPixiFeature({ parent, position: Position, renderer, picking: true }));
    world.initialize();
    const sprite = new Sprite(Texture.WHITE);
    world.newEntity().set(Position, { x: 0, y: 0 }).set(PixiVisual, { create: () => sprite });
    const receiver = world.registerEventReceiver(PixiSelectionRequest);
    world.render(0);
    // Installed before DevTools, like Pixi EventSystem's canvas and window capture handlers.
    canvas.addEventListener('pointerdown', () => { if (features.click) sprite.emit('pointerdown', {}); }, true);
    let nativeUp = 0;
    win.addEventListener('pointerup', () => { if (features.click) nativeUp++; }, true);
    const provider = discoverPixiProviders(world, 'w')[0];
    const a = provider.beginSession('a'), b = provider.beginSession('b');
    const down = () => canvas.dispatchEvent(new win.PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    let events = 0;
    const drain = () => { receiver.forEach(() => events++); return events; };
    try {
        down(); win.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true }));
        assert.equal(drain(), 1); assert.equal(nativeUp, 1);
        a.startPick();
        assert.deepEqual(features, { click: false, move: false, globalMove: false });
        assert.throws(() => b.startPick(), /already inspected/);
        down(); win.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true }));
        assert.equal(drain(), 1); assert.equal(nativeUp, 1);
        a.dispose();
        assert.deepEqual(features, { click: true, move: true, globalMove: true });
        down(); win.dispatchEvent(new win.PointerEvent('pointerup', { bubbles: true }));
        assert.equal(drain(), 2); assert.equal(nativeUp, 2);
        b.startPick(); b.stopPick();
        assert.deepEqual(features, { click: true, move: true, globalMove: true });
    } finally {
        a.dispose(); b.dispose(); receiver.dispose(); world.dispose();
        parent.destroy({ children: true }); win.close();
        globalThis.window = oldWindow; globalThis.document = oldDocument;
    }
});