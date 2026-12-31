import type { Settings } from './types';
export const defaults: Settings = {
    theme: 'system',
    density: 'comfortable',
    interval: 1000,
    limit: 100,
    precision: 4,
    expand: true,
    diff: true,
    lease: 30,
    frames: [],
};
export function sanitize(raw: unknown): Settings {
    const x = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>;
    const num = (v: unknown, allowed: number[], fallback: number) =>
        typeof v === 'number' && allowed.includes(v) ? v : fallback;
    return {
        theme: x.theme === 'light' || x.theme === 'dark' ? x.theme : 'system',
        density: x.density === 'compact' ? 'compact' : 'comfortable',
        interval: num(x.interval, [0, 500, 1000, 2000, 5000], 1000),
        limit: num(x.limit, [25, 50, 100], 100),
        precision: num(x.precision, [2, 4, 6, 8], 4),
        expand: x.expand !== false,
        diff: x.diff !== false,
        lease: num(x.lease, [30], 30),
        frames: Array.isArray(x.frames)
            ? x.frames
                  .filter(
                      (u): u is string =>
                          typeof u === 'string' && (u.startsWith('http://') || u.startsWith('https://')),
                  )
                  .slice(0, 10)
            : [],
    };
}
export async function loadSettings(): Promise<Settings> {
    try {
        return await new Promise((resolve) =>
            chrome.storage.local.get(['ui.v2', 'ui.v1'], (r) => {
                const old = r['ui.v1'];
                const legacy = old && typeof old === 'object' ? old : {};
                resolve(sanitize(r['ui.v2'] ?? { ...legacy, expand: true }));
            }),
        );
    } catch {
        return { ...defaults };
    }
}
export function saveSettings(s: Settings) {
    try {
        chrome.storage.local.set({ 'ui.v2': sanitize(s) });
    } catch {
        /* storage unavailable */
    }
}
