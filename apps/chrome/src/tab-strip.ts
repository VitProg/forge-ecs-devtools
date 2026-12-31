/** Describes the hidden content at each end of a horizontal tab strip. */
export function tabEdges(scrollLeft: number, scrollWidth: number, clientWidth: number) {
    const end = Math.max(0, scrollWidth - clientWidth);
    return { left: scrollLeft > 1, right: scrollLeft < end - 1 };
}

/** Tracks a mouse gesture without interfering with ordinary button clicks. */
export class TabDrag {
    private start?: { id: number; x: number; scroll: number };
    private dragging = false;
    private suppress = false;
    down(id: number, x: number, scroll: number) {
        this.start = { id, x, scroll };
        this.dragging = false;
        this.suppress = false;
    }
    move(id: number, x: number): number | undefined {
        if (!this.start || this.start.id !== id) return;
        if (!this.dragging && Math.abs(x - this.start.x) < 5) return;
        this.dragging = true;
        this.suppress = true;
        return this.start.scroll - (x - this.start.x);
    }
    end(id?: number) {
        if (id !== undefined && this.start?.id !== id) return;
        this.start = undefined;
        this.dragging = false;
    }
    click(detail: number) {
        if (detail === 0 || !this.suppress) return false;
        this.suppress = false;
        return true;
    }
}

/** Enables mouse dragging and overflow indicators, with no background polling. */
export function installTabStrip(nav: HTMLElement) {
    const win = nav.ownerDocument.defaultView!;
    const drag = new TabDrag();
    let captured: number | undefined;
    let active: number | undefined;
    const update = () => {
        const edges = tabEdges(nav.scrollLeft, nav.scrollWidth, nav.clientWidth);
        nav.dataset.fade = edges.left ? (edges.right ? 'both' : 'left') : edges.right ? 'right' : 'none';
    };
    const finish = (id?: number) => {
        if (id !== undefined && active !== id) return;
        active = undefined;
        drag.end(id);
        win.removeEventListener('pointermove', move, true);
        win.removeEventListener('pointerup', up, true);
        win.removeEventListener('pointercancel', up, true);
        if (captured !== undefined && (id === undefined || captured === id)) {
            const pointer = captured;
            captured = undefined;
            if (nav.hasPointerCapture?.(pointer)) nav.releasePointerCapture(pointer);
            nav.classList.remove('dragging');
        }
    };
    const down = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse' || e.button !== 0) {
            drag.down(e.pointerId, e.clientX, nav.scrollLeft);
            drag.end();
            return;
        }
        finish();
        active = e.pointerId;
        drag.down(e.pointerId, e.clientX, nav.scrollLeft);
        win.addEventListener('pointermove', move, { capture: true, passive: false });
        win.addEventListener('pointerup', up, true);
        win.addEventListener('pointercancel', up, true);
    };
    const move = (e: PointerEvent) => {
        const scroll = drag.move(e.pointerId, e.clientX);
        if (scroll === undefined) return;
        if (captured === undefined) {
            captured = e.pointerId;
            nav.setPointerCapture?.(e.pointerId);
            nav.classList.add('dragging');
        }
        e.preventDefault();
        nav.scrollLeft = scroll;
        update();
    };
    const up = (e: PointerEvent) => finish(e.pointerId);
    const blur = () => finish();
    const click = (e: MouseEvent) => {
        if (drag.click(e.detail)) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    };
    const focus = (e: FocusEvent) => {
        const target = e.target as HTMLElement;
        if (target.parentElement !== nav) return;
        const box = nav.getBoundingClientRect();
        const item = target.getBoundingClientRect();
        if (item.left < box.left) nav.scrollLeft -= box.left - item.left;
        else if (item.right > box.right) nav.scrollLeft += item.right - box.right;
        update();
    };
    nav.addEventListener('pointerdown', down);
    nav.addEventListener('lostpointercapture', up);
    nav.addEventListener('click', click, true);
    nav.addEventListener('focusin', focus);
    nav.addEventListener('scroll', update, { passive: true });
    win.addEventListener('blur', blur);
    win.addEventListener('resize', update);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
    observer?.observe(nav);
    update();
    return {
        update,
        dispose() {
            finish();
            observer?.disconnect();
            nav.removeEventListener('pointerdown', down);
            win.removeEventListener('pointermove', move, true);
            win.removeEventListener('pointerup', up, true);
            win.removeEventListener('pointercancel', up, true);
            nav.removeEventListener('lostpointercapture', up);
            nav.removeEventListener('click', click, true);
            nav.removeEventListener('focusin', focus);
            nav.removeEventListener('scroll', update);
            win.removeEventListener('blur', blur);
            win.removeEventListener('resize', update);
        },
    };
}
