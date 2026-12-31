import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { installTabStrip, tabEdges, TabDrag } from '../src/tab-strip';

test('overflow indicators follow both scroll boundaries and resize', () => {
    assert.deepEqual(tabEdges(0, 100, 100), { left: false, right: false });
    assert.deepEqual(tabEdges(0, 300, 100), { left: false, right: true });
    assert.deepEqual(tabEdges(80, 300, 100), { left: true, right: true });
    assert.deepEqual(tabEdges(200, 300, 100), { left: true, right: false });
    assert.deepEqual(tabEdges(0, 300, 350), { left: false, right: false });
});

test('mouse movement threshold preserves clicks and suppresses only the drag click', () => {
    const drag = new TabDrag();
    drag.down(1, 100, 40);
    assert.equal(drag.move(1, 103), undefined);
    drag.end(1);
    assert.equal(drag.click(1), false);
    drag.down(2, 100, 40);
    assert.equal(drag.move(3, 80), undefined);
    assert.equal(drag.move(2, 80), 60);
    assert.equal(drag.move(2, 102), 38);
    drag.end(2);
    assert.equal(drag.click(0), false);
    assert.equal(drag.click(1), true);
    assert.equal(drag.click(1), false);
    drag.down(3, 100, 40);
    drag.move(3, 70);
    drag.end();
    drag.down(4, 100, 40);
    drag.end(4);
    assert.equal(drag.click(1), false);
});

test('strip updates on scroll and resize and prevents navigation after dragging', () => {
    const win = new Window();
    const nav = win.document.createElement('nav');
    const button = win.document.createElement('button');
    nav.append(button);
    win.document.body.append(nav);
    let width = 100;
    Object.defineProperties(nav, {
        clientWidth: { get: () => width },
        scrollWidth: { get: () => 300 },
    });
    const strip = installTabStrip(nav as unknown as HTMLElement);
    assert.equal(nav.dataset.fade, 'right');
    const pointer = (type: string, x: number) => new win.PointerEvent(type, {
        pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, bubbles: true, cancelable: true,
    });
    let clicks = 0;
    button.addEventListener('click', () => clicks++);
    button.dispatchEvent(pointer('pointerdown', 80));
    win.dispatchEvent(pointer('pointerup', 80));
    button.dispatchEvent(new win.MouseEvent('click', { bubbles: true, detail: 1 }));
    assert.equal(clicks, 1);
    button.dispatchEvent(pointer('pointerdown', 80));
    win.dispatchEvent(pointer('pointermove', 30));
    win.dispatchEvent(pointer('pointerup', 30));
    assert.equal(nav.scrollLeft, 50);
    assert.equal(nav.dataset.fade, 'both');
    button.dispatchEvent(new win.MouseEvent('click', { bubbles: true, detail: 1 }));
    assert.equal(clicks, 1);
    width = 350;
    nav.scrollLeft = 0;
    win.dispatchEvent(new win.Event('resize'));
    assert.equal(nav.dataset.fade, 'none');
    strip.dispose();
});
