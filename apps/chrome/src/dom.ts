import { snapshotJsonFolds, restoreJsonFolds } from './json-fold';
import type { EntityHandle, ValueNode } from '@forge-ecs/devtools/protocol';
export function el<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    cls = '',
    text?: string,
): HTMLElementTagNameMap[K] {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
}
export function add<T extends HTMLElement>(parent: T, ...children: (Node | string | undefined | null)[]): T {
    for (const child of children) if (child != null) parent.append(child);
    return parent;
}
export function button(label: string, action: () => void, cls = ''): HTMLButtonElement {
    const b = el('button', cls, label);
    b.type = 'button';
    b.title = label;
    b.onclick = action;
    return b;
}
export function iconButton(
    label: string,
    action: () => void,
    icon: 'refresh' | 'search' | 'copy' | 'pin' | 'log',
): HTMLButtonElement {
    const b = button('', action, 'icon-button');
    b.title = label;
    b.setAttribute('aria-label', label);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute(
        'd',
        {
            refresh: 'M12.5 5A5 5 0 1 0 13 9M12.5 1.5V5H9',
            search: 'M10.5 10.5L14 14M11.5 6.5a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
            copy: 'M5.5 5.5h8v8h-8zM10.5 3V1.5h-9v9H3',
            pin: 'M5 2h6M6 2v4L4 9h8l-2-3V2M8 9v5',
            log: 'M4 3h10M4 8h10M4 13h10M1 3h1M1 8h1M1 13h1',
        }[icon],
    );
    svg.append(path);
    b.append(svg);
    return b;
}
export function actionButton(
    label: string,
    action: () => void,
    icon: 'copy' | 'pin' | 'log',
): HTMLButtonElement {
    const b = iconButton(label, action, icon);
    b.classList.add('icon-text-button');
    b.append(el('span', '', label));
    return b;
}
export function select(
    options: { value: string; label: string }[],
    value: string,
    change: (v: string) => void,
): HTMLSelectElement {
    const s = el('select');
    for (const o of options) {
        const n = el('option', '', o.label);
        n.value = o.value;
        s.append(n);
    }
    s.value = value;
    s.onchange = () => change(s.value);
    return s;
}
export function field(label: string, control: HTMLElement): HTMLElement {
    return add(el('label', 'field'), el('span', 'field-label', label), control);
}
export function search(placeholder: string, change: (v: string) => void): HTMLInputElement {
    const i = el('input');
    i.type = 'search';
    i.placeholder = placeholder;
    i.setAttribute('aria-label', placeholder);
    i.oninput = () => change(i.value);
    return i;
}
export function note(text: string, kind = 'muted'): HTMLElement {
    return el('div', 'notice ' + kind, text);
}
export function handleKey(h: EntityHandle): string {
    return JSON.stringify([h.worldId, h.epoch, h.id, h.generation]);
}
export function handleText(h: EntityHandle): string {
    return '#' + h.id + ' · g' + h.generation + ' · e' + h.epoch;
}
export function copy(text: string) {
    void navigator.clipboard?.writeText(text).catch(() => {});
}
export function jsonText(v: unknown): string {
    return JSON.stringify(v, null, 2) ?? 'Unavailable';
}
export function valueTree(
    node: ValueNode | undefined,
    link?: (h: EntityHandle) => void,
    depth = 0,
): HTMLElement {
    if (!node) return note('Not captured');
    const root = el('div', 'value-tree');
    if (depth > 12) return add(root, note('Display depth limit reached'));
    if (node.kind === 'scalar')
        return add(
            root,
            el(
                'code',
                'scalar scalar-' + (node.value === null ? 'null' : typeof node.value),
                typeof node.value === 'string' ? JSON.stringify(node.value) : String(node.value),
            ),
        );
    if (node.kind === 'entity-link')
        return add(
            root,
            button(handleText(node.handle), () => link?.(node.handle), 'link'),
        );
    if (node.kind === 'reference') return add(root, el('code', 'muted', 'Reference ↩ ' + node.id));
    if (node.kind === 'tag') return add(root, el('code', 'scalar', node.type + ' ' + node.value));
    if ('reason' in node)
        return add(root, note(node.kind + ': ' + node.reason, node.kind === 'error' ? 'error' : 'muted'));
    const d = el('details');
    const sum = el(
        'summary',
        '',
        node.kind === 'object'
            ? '{ ' + node.entries.length + ' fields }'
            : node.kind + ' [' + node.length + ']',
    );
    d.append(sum);
    root.append(d);
    let built = false;
    const build = () => {
        if (built || !d.open) return;
        built = true;
        const entries =
            node.kind === 'object' ? node.entries : node.items.map((value, i) => ({ key: String(i), value }));
        for (const entry of entries.slice(0, 200)) {
            const row = add(
                el('div', 'tree-row'),
                el('span', 'tree-key', entry.key),
                valueTree(entry.value, link, depth + 1),
            );
            d.append(row);
        }
        if (entries.length > 200) d.append(note('Display limit reached'));
    };
    d.dataset.foldKey = 'value';
    d.ontoggle = build;
    d.open = true;
    build();
    return root;
}
export function section(title: string, content: Node, open = true): HTMLElement {
    const d = el('details', 'section');
    d.dataset.foldKey = 'section:' + title;
    d.open = open;
    return add(d, el('summary', '', title), content);
}
function foldScope(node: Node): string | undefined {
    if (node.nodeType !== 1) return undefined;
    const element = node as Element;
    return (element.matches('[data-fold-scope]') ? element : element.querySelector('[data-fold-scope]'))
        ?.getAttribute('data-fold-scope') ?? undefined;
}
/** Keys follow the section and property path, so reordered sibling values keep their state. */
function foldKeys(root: Node): Map<string, HTMLDetailsElement> {
    const result = new Map<string, HTMLDetailsElement>();
    if (root.nodeType !== 1) return result;
    const element = root as Element;
    const paths = new Map<Element, string>();
    const occurrences = new Map<string, number>();
    const details = [
        ...(element.matches('details') ? [element as HTMLDetailsElement] : []),
        ...Array.from(element.querySelectorAll<HTMLDetailsElement>('details')),
    ];
    for (const detail of details) {
        const parent = detail.parentElement?.closest('details');
        const prefix = parent ? paths.get(parent) ?? '' : '';
        const row = detail.parentElement?.closest('.tree-row');
        const property = row?.querySelector(':scope > .tree-key')?.textContent ?? '';
        const name = detail.dataset.foldKey ?? detail.querySelector('summary')?.textContent ?? '';
        const base = prefix + '/' + encodeURIComponent(JSON.stringify([property, name]));
        const ordinal = occurrences.get(base) ?? 0;
        occurrences.set(base, ordinal + 1);
        const key = base + '#' + ordinal;
        paths.set(detail, key);
        result.set(key, detail);
    }
    return result;
}
export function replaceStable(container: HTMLElement, child: Node) {
    const active = document.activeElement as HTMLElement | null;
    const key = active?.dataset.focus;
    const scroll = container.scrollTop;
    const scope = foldScope(child);
    const previous = scope && scope === foldScope(container)
        ? new Map(Array.from(foldKeys(container), ([id, detail]) => [id, detail.open]))
        : undefined;
    if (scope && scope === foldScope(container) && child.nodeType === 1) {
        restoreJsonFolds(child as Element, snapshotJsonFolds(container));
    }
    if (previous) {
        for (const [id, detail] of foldKeys(child)) {
            const open = previous.get(id);
            if (open !== undefined) detail.open = open;
        }
    }
    container.replaceChildren(child);
    container.scrollTop = scroll;
    if (key) {
        const match = Array.from(container.querySelectorAll<HTMLElement>('[data-focus]')).find(
            (n) => n.dataset.focus === key,
        );
        match?.focus();
    }
}
