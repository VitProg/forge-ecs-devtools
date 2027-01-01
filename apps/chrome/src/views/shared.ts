import type { Page, EntityHandle } from '@forge-ecs/devtools/protocol';
import { el, add, button, note, search, handleKey, handleText, replaceStable } from '../dom';
import { asArray, record, errorText, type Context } from '../types';
export function page<T>(raw: unknown): Page<T> {
    const r = record(raw);
    return {
        items: asArray<T>(r.items),
        nextCursor: typeof r.nextCursor === 'string' ? r.nextCursor : null,
        hasMore: r.hasMore === true,
        ...(typeof r.total === 'number' ? { total: r.total } : {}),
        ...(typeof r.source === 'string' ? { source: r.source } : {}),
        ...(typeof r.costWarning === 'string' ? { costWarning: r.costWarning } : {}),
    };
}
export function paging<T>(p: Page<T>, back: () => void, next: () => void, canBack: boolean): HTMLElement {
    const prev = button('← Previous', back);
    prev.disabled = !canBack;
    const more = button('Next →', next);
    more.disabled = !p.hasMore || !p.nextCursor;
    return add(
        el('div', 'pager'),
        el(
            'span',
            'muted',
            p.items.length + ' shown · ' + (p.total === undefined ? 'Total unknown' : p.total + ' total'),
        ),
        prev,
        more,
    );
}
export function provenance<T>(p: Page<T>): HTMLElement {
    return add(
        el('div', 'provenance'),
        p.source ? el('span', 'badge', p.source) : el('span', 'badge', 'Source unspecified'),
        p.costWarning ? note(p.costWarning, 'warning') : null,
    );
}
export function split(): {
    root: HTMLElement;
    list: HTMLElement;
    detail: HTMLElement;
    showDetail: (child: Node) => void;
} {
    const root = el('div', 'split'),
        list = el('div', 'pane list-pane'),
        detail = el('div', 'pane detail-pane');
    root.append(list, detail);
    const divider = el('div', 'divider');
    divider.tabIndex = 0;
    divider.title = 'Resize panes';
    divider.setAttribute('role', 'separator');
    divider.setAttribute('aria-orientation', 'vertical');
    divider.setAttribute('aria-label', 'Resize list and details');
    divider.setAttribute('aria-valuemin', '20');
    divider.setAttribute('aria-valuemax', '70');
    divider.setAttribute('aria-valuenow', '32');
    root.insertBefore(divider, detail);
    const resize = (x: number) => {
        const rect = root.getBoundingClientRect();
        const ratio = Math.max(20, Math.min(70, ((x - rect.left) / rect.width) * 100));
        root.style.setProperty('--split', ratio + '%');
        divider.setAttribute('aria-valuenow', String(Math.round(ratio)));
    };
    divider.onpointerdown = (e) => {
        divider.setPointerCapture(e.pointerId);
    };
    divider.onpointermove = (e) => {
        if (divider.hasPointerCapture(e.pointerId)) resize(e.clientX);
    };
    divider.onkeydown = (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            const rect = list.getBoundingClientRect();
            resize(rect.right + (e.key === 'ArrowLeft' ? -20 : 20));
        }
    };
    const back = button('Back to list', () => root.classList.remove('has-detail'), 'mobile-back');
    const showDetail = (child: Node) => {
        const element = child.nodeType === 1 ? child as Element : undefined;
        const scope = element?.getAttribute('data-fold-scope') ?? element?.querySelector('[data-fold-scope]')?.getAttribute('data-fold-scope') ?? '';
        const changed = root.dataset.detailReady !== 'true' || root.dataset.detailScope !== scope;
        replaceStable(detail, child);
        detail.prepend(back);
        if (changed) {
            root.classList.add('has-detail');
            detail.scrollTop = 0;
        }
        root.dataset.detailReady = 'true';
        root.dataset.detailScope = scope;
    };
    list.addEventListener('click', (e) => {
        if (
            (e.target as HTMLElement).closest('button[data-focus],button.entity-row') &&
            detail.querySelector('.inspector')
        )
            root.classList.add('has-detail');
    });
    return { root, list, detail, showDetail };
}
export function rows<T>(
    items: T[],
    key: (item: T) => string,
    label: (item: T) => string,
    secondary: (item: T) => string,
    selected: string | undefined,
    choose: (item: T) => void,
    tooltip?: (item: T) => string,
): HTMLElement {
    const wrap = el('div', 'rows');
    wrap.setAttribute('role', 'listbox');
    wrap.setAttribute('aria-label', 'Results');
    if (!items.length) return add(wrap, note('No results'));
    for (const item of items) {
        const k = key(item);
        const b = button('', () => choose(item), 'data-row');
        b.dataset.focus = k;
        b.setAttribute('role', 'option');
        b.setAttribute('aria-selected', String(k === selected));
        b.title = tooltip?.(item) ?? label(item);
        add(b, el('span', 'row-name', label(item)), el('span', 'row-meta', secondary(item)));
        wrap.append(b);
    }
    enableListNavigation(wrap);
    return wrap;
}
/** Moves keyboard focus between list rows. */
export function enableListNavigation(wrap: HTMLElement): void {
    wrap.onkeydown = (e) => {
        const bs = Array.from(wrap.querySelectorAll('button'));
        const i = bs.indexOf(document.activeElement as HTMLButtonElement);
        let n = i;
        if (e.key === 'ArrowDown') n = i + 1;
        else if (e.key === 'ArrowUp') n = i - 1;
        else if (e.key === 'Home') n = 0;
        else if (e.key === 'End') n = bs.length - 1;
        else return;
        e.preventDefault();
        bs[Math.max(0, Math.min(bs.length - 1, n))]?.focus();
    };
}
export function entityLink(ctx: Context, h: EntityHandle): HTMLElement {
    return button(handleText(h), () => ctx.selectEntity(h), 'link mono');
}
export function heading(title: string, sub?: string): HTMLElement {
    return add(el('div', 'view-heading'), el('h1', '', title), sub ? el('p', 'muted', sub) : null);
}
export function fail(box: HTMLElement, e: unknown) {
    replaceStable(box, note(errorText(e), 'error'));
}
export function stableKey(h: EntityHandle | undefined): string | undefined {
    return h ? handleKey(h) : undefined;
}
export function listSearch(
    host: HTMLElement,
    placeholder: string,
    render: (q: string) => void,
): HTMLInputElement {
    const input = search(placeholder, render);
    host.append(input);
    return input;
}
