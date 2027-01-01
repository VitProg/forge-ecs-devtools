import { add, button, copy, el, jsonText, note } from './dom';
import { applyJsonFolds, pendingJsonFolds } from './json-fold';

/** Отображает исходное JSON с подсветкой и управлением раскрытием. */
export function jsonViewer(value: unknown, key = 'raw'): HTMLElement {
    const viewer = el('div', 'json-viewer');
    viewer.dataset.jsonViewer = key;
    const tree = el('div', 'json-viewer-tree');
    let formatter: import('json-formatter-js').default | undefined;
    const expand = button('Expand all', () => {
        formatter?.openAtDepth(Infinity);
        decorate();
    });
    const collapse = button('Collapse all', () => {
        formatter?.openAtDepth(0);
        decorate();
    });
    expand.disabled = collapse.disabled = true;
    const decorate = () => {
        for (const row of tree.querySelectorAll<HTMLElement>('.json-formatter-row')) {
            const toggle = row.querySelector<HTMLElement>(':scope > .json-formatter-toggler-link');
            if (!toggle) continue;
            toggle.tabIndex = 0;
            toggle.setAttribute('role', 'button');
            toggle.setAttribute('aria-expanded', String(row.classList.contains('json-formatter-open')));
            toggle.onkeydown = (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    toggle.click();
                }
            };
        }
    };
    tree.addEventListener('click', () => decorate());
    add(viewer, add(el('div', 'json-viewer-actions'),
        button('Copy JSON', () => copy(jsonText(value))), expand, collapse), tree);
    // Formatter использует DOM при загрузке модуля, поэтому импорт выполняется в браузере.
    void import('json-formatter-js').then(({ default: JSONFormatter }) => {
        const data = value !== null && typeof value === 'object' ? value : { value: value ?? null };
        formatter = new JSONFormatter(data, 1, {
            exposePath: true, useToJSON: false, animateOpen: false, animateClose: false,
        });
        tree.replaceChildren(formatter.render());
        const folds = pendingJsonFolds(viewer);
        if (folds) applyJsonFolds(viewer, folds);
        decorate();
        expand.disabled = collapse.disabled = false;
    }).catch(() => tree.replaceChildren(note('JSON viewer unavailable', 'warning')));
    return viewer;
}
