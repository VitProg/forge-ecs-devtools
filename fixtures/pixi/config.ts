/** Fixture-only workload size. */
export function fixtureCount(): number {
    const raw = new URLSearchParams(location.search).get('count');
    if (raw === null) return 18;
    const value = Number(raw);
    return Number.isSafeInteger(value) ? Math.max(1, Math.min(10000, value)) : 18;
}

/** Enables native selection for input isolation checks. */
export const fixturePicking = new URLSearchParams(location.search).get('picking') === '1';
/** Selects the native gesture used by the fixture. */
export const fixtureGesture = new URLSearchParams(location.search).get('gesture') === 'pointerdown'
    ? { mode: 'pointerdown' as const }
    : { mode: 'tap' as const, movementThresholdPx: 5 };

/** Records application selection events outside the renderer. */
export function fixtureSelectionCounter(): () => void {
    const output = document.createElement('span');
    output.id = 'selection-count';
    output.dataset.count = '0';
    output.textContent = 'Game selections: 0';
    document.querySelector('#status')!.after(output);
    let count = 0;
    return () => {
        output.dataset.count = String(++count);
        output.textContent = 'Game selections: ' + count;
    };
}
