type JsonFolds = Map<string, boolean>;
const pending = new WeakMap<HTMLElement, JsonFolds>();

/** Возвращает стабильный путь строки, включая группы больших массивов. */
function rowPath(row: HTMLElement): string {
    const ranges: string[] = [];
    let current: HTMLElement | null = row;
    while (current) {
        const range = current.querySelector(':scope > .json-formatter-toggler-link > .json-formatter-range');
        if (range) ranges.unshift(range.textContent ?? '');
        current = current.parentElement?.closest<HTMLElement>('.json-formatter-row') ?? null;
    }
    return JSON.stringify([row.dataset.path ?? '[]', ranges]);
}

/** Сохраняет раскрытые и закрытые пути JSON viewer перед обновлением DOM. */
export function snapshotJsonFolds(root: Element): Map<string, JsonFolds> {
    const result = new Map<string, JsonFolds>();
    for (const viewer of root.querySelectorAll<HTMLElement>('[data-json-viewer]')) {
        const folds = new Map<string, boolean>(pending.get(viewer));
        for (const row of viewer.querySelectorAll<HTMLElement>('.json-formatter-row')) {
            if (row.querySelector(':scope > .json-formatter-toggler-link'))
                folds.set(rowPath(row), row.classList.contains('json-formatter-open'));
        }
        result.set(viewer.dataset.jsonViewer!, folds);
    }
    return result;
}

/** Применяет сохранённые пути после создания строк formatter. */
export function applyJsonFolds(viewer: HTMLElement, folds: JsonFolds): void {
    const visit = (row: HTMLElement) => {
        const toggle = row.querySelector<HTMLElement>(':scope > .json-formatter-toggler-link');
        const open = folds.get(rowPath(row));
        if (toggle && open !== undefined && row.classList.contains('json-formatter-open') !== open)
            toggle.click();
        const children = row.querySelector(':scope > .json-formatter-children');
        if (children) for (const child of Array.from(children.children)) visit(child as HTMLElement);
    };
    const row = viewer.querySelector<HTMLElement>('.json-formatter-row');
    if (row) visit(row);
}

/** Передаёт состояние новому viewer, в том числе до загрузки formatter. */
export function restoreJsonFolds(root: Element, states: Map<string, JsonFolds>): void {
    const viewers = [
        ...(root.matches('[data-json-viewer]') ? [root as HTMLElement] : []),
        ...root.querySelectorAll<HTMLElement>('[data-json-viewer]'),
    ];
    for (const viewer of viewers) {
        const folds = states.get(viewer.dataset.jsonViewer!);
        if (!folds) continue;
        pending.set(viewer, folds);
        applyJsonFolds(viewer, folds);
    }
}

/** Возвращает состояние, сохранённое до загрузки formatter. */
export function pendingJsonFolds(viewer: HTMLElement): JsonFolds | undefined {
    return pending.get(viewer);
}
