import type { DescriptorInfo } from '@forge-ecs/devtools/protocol';
import { add, button, el, note } from './dom';

type Kind = DescriptorInfo['kind'];
const resultLimit = 50;
let nextId = 0;

/** Показывает выбранный descriptor даже после исчезновения из каталога. */
export function descriptorChip(
    descriptors: readonly DescriptorInfo[],
    id: string,
    remove: () => void,
    prefix = '',
): HTMLButtonElement {
    const descriptor = descriptors.find((d) => d.id === id);
    const label = descriptor ? descriptor.label : 'Unresolved · ' + id;
    const chip = button((prefix ? prefix + ' ' : '') + label + ' ×', remove, 'chip');
    chip.title = (prefix ? prefix + ' · ' : '') + label + ' · ' + id + ' · Remove';
    chip.setAttribute('aria-label', 'Remove ' + (prefix ? prefix + ' ' : '') + label);
    return chip;
}

export interface DescriptorPickerOptions {
    descriptors: readonly DescriptorInfo[];
    selected: () => readonly string[];
    onAdd: (id: string) => void;
    kinds?: readonly Kind[];
}

/** Создаёт компактный поиск с ограниченным числом отображаемых результатов. */
export function descriptorPicker(options: DescriptorPickerOptions): HTMLElement {
    const root = el('div', 'descriptor-picker');
    const panel = el('div', 'descriptor-picker-panel');
    panel.id = 'descriptor-picker-' + (++nextId);
    panel.hidden = true;
    panel.setAttribute('role', 'group');
    const input = el('input');
    input.type = 'search';
    input.placeholder = 'Search name, ID or kind';
    input.setAttribute('aria-label', 'Search descriptors by name, ID or kind');
    const results = el('div', 'descriptor-picker-results');
    const status = el('div', 'muted');
    status.setAttribute('role', 'status');
    let active: HTMLButtonElement | undefined;
    let activeKinds: readonly Kind[] = [];
    const triggers: HTMLButtonElement[] = [];

    function close(restoreFocus: boolean) {
        const previous = active;
        active = undefined;
        panel.hidden = true;
        panel.replaceChildren();
        results.replaceChildren();
        for (const trigger of triggers) trigger.setAttribute('aria-expanded', 'false');
        if (restoreFocus) previous?.focus();
    }
    function render() {
        const query = input.value.trim().toLowerCase();
        const selected = new Set(options.selected());
        const found: DescriptorInfo[] = [];
        let total = 0;
        for (const descriptor of options.descriptors) {
            if (!activeKinds.includes(descriptor.kind) || selected.has(descriptor.id)) continue;
            const haystack = [descriptor.label, descriptor.description, descriptor.id, descriptor.kind, descriptor.key, descriptor.stableId]
                .filter(Boolean).join(' ').toLowerCase();
            if (query && !haystack.includes(query)) continue;
            total++;
            if (found.length < resultLimit) found.push(descriptor);
        }
        results.replaceChildren();
        for (const descriptor of found) {
            const item = button(descriptor.label + ' · ' + descriptor.kind + ' · ' + descriptor.id, () => {
                close(true);
                options.onAdd(descriptor.id);
            });
            item.title = descriptor.label + ' · ' + descriptor.kind + ' · ' + descriptor.id
                + (descriptor.description ? '\n' + descriptor.description : '');
            results.append(item);
        }
        status.textContent = total > resultLimit
            ? 'Showing ' + resultLimit + ' of ' + total + ' · Refine your search'
            : total ? total + ' available' : 'No matching descriptors';
    }
    input.oninput = render;
    const groups: { label: string; kinds: Kind[] }[] = [
        { label: 'Add component', kinds: ['component', 'numeric', 'multi'] },
        { label: 'Add tag', kinds: ['tag'] },
        { label: 'Add relation', kinds: ['relation'] },
    ];
    const allowed = options.kinds ?? ['component', 'numeric', 'multi', 'tag', 'relation'];
    for (const group of groups) {
        const kinds = group.kinds.filter((kind) => allowed.includes(kind));
        if (!kinds.length) continue;
        const trigger = button(group.label, () => {
            if (active === trigger) { close(true); return; }
            close(false);
            active = trigger;
            activeKinds = kinds;
            trigger.setAttribute('aria-expanded', 'true');
            panel.setAttribute('aria-label', group.label);
            input.value = '';
            panel.hidden = false;
            add(panel, input, button('Close picker', () => close(true)), status, results);
            render();
            input.focus();
        });
        trigger.title = group.label + ' to this filter';
        trigger.setAttribute('aria-controls', panel.id);
        trigger.setAttribute('aria-expanded', 'false');
        triggers.push(trigger);
        root.append(trigger);
    }
    root.append(panel);
    root.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && active) {
            event.preventDefault();
            event.stopPropagation();
            close(true);
        }
    });
    return root;
}

