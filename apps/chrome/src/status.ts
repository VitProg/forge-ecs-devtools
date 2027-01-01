/** Обновляет отметку снимка без изменения текста при каждом опросе. */
export function updateSnapshotStatus(element: HTMLElement, capture: number, interval: number): void {
    const label = capture ? (interval ? 'Live' : 'Snapshot captured') : 'No snapshot';
    if (element.textContent !== label) element.textContent = label;
    const title = capture ? 'Last snapshot: ' + new Date(capture).toISOString() : '';
    if (element.title !== title) element.title = title;
}
