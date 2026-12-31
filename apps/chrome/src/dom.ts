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
    b.onclick = action;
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
    d.ontoggle = build;
    return root;
}
export function section(title: string, content: Node, open = true): HTMLElement {
    const d = el('details', 'section');
    d.open = open;
    return add(d, el('summary', '', title), content);
}
export function replaceStable(container: HTMLElement, child: Node) {
    const active = document.activeElement as HTMLElement | null;
    const key = active?.dataset.focus;
    const scroll = container.scrollTop;
    container.replaceChildren(child);
    container.scrollTop = scroll;
    if (key) {
        const match = Array.from(container.querySelectorAll<HTMLElement>('[data-focus]')).find(
            (n) => n.dataset.focus === key,
        );
        match?.focus();
    }
}
