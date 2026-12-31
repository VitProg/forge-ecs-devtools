export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export interface ThemeMedia {
    readonly matches: boolean;
    addEventListener?(type: 'change', listener: () => void): void;
    removeEventListener?(type: 'change', listener: () => void): void;
}

export interface ThemeEnvironment {
    getHostTheme?: () => string | undefined;
    subscribeHostTheme?: (listener: (theme: string) => void) => () => void;
    matchMedia?: (query: string) => ThemeMedia | undefined;
}

const darkQuery = '(prefers-color-scheme: dark)';

const browserEnvironment: ThemeEnvironment = {
    getHostTheme() {
        return typeof chrome !== 'undefined' ? chrome.devtools?.panels?.themeName : undefined;
    },
    subscribeHostTheme(listener) {
        const panels = typeof chrome !== 'undefined' ? chrome.devtools?.panels : undefined;
        if (!panels || typeof panels.setThemeChangeHandler !== 'function') return () => {};
        panels.setThemeChangeHandler(listener);
        return () => panels.setThemeChangeHandler();
    },
    matchMedia(query) {
        return typeof globalThis.matchMedia === 'function' ? globalThis.matchMedia(query) : undefined;
    },
};

function mediaFor(environment: ThemeEnvironment): ThemeMedia | undefined {
    try {
        return environment.matchMedia?.(darkQuery);
    } catch {
        return undefined;
    }
}

function resolve(
    preference: ThemePreference,
    environment: ThemeEnvironment,
    media?: ThemeMedia,
    hostOverride?: string,
): ResolvedTheme {
    if (preference !== 'system') return preference;
    try {
        const host = hostOverride ?? environment.getHostTheme?.();
        if (host === 'dark') return 'dark';
        if (host === 'default') return 'light';
    } catch {
        // Preview и Node могут не предоставлять DevTools API.
    }
    return media?.matches ? 'dark' : 'light';
}

/** Выбирает тему DevTools, системную тему браузера или явное значение. */
export function resolveTheme(
    preference: ThemePreference,
    environment: ThemeEnvironment = browserEnvironment,
): ResolvedTheme {
    return resolve(preference, environment, preference === 'system' ? mediaFor(environment) : undefined);
}

export interface ThemeObserver {
    refresh(): void;
    dispose(): void;
}

/** Применяет тему сразу и отслеживает изменения системной темы до освобождения. */
export function observeTheme(
    preference: ThemePreference,
    apply: (theme: ResolvedTheme) => void,
    environment: ThemeEnvironment = browserEnvironment,
): ThemeObserver {
    const media = preference === 'system' ? mediaFor(environment) : undefined;
    let disposed = false;
    let current: ResolvedTheme | undefined;
    const refresh = (hostOverride?: string) => {
        if (disposed) return;
        const next = resolve(preference, environment, media, hostOverride);
        if (current !== next) {
            current = next;
            apply(next);
        }
    };
    refresh();
    const onMediaChange = () => refresh();
    media?.addEventListener?.('change', onMediaChange);
    let unsubscribeHost: (() => void) | undefined;
    if (preference === 'system') {
        try {
            unsubscribeHost = environment.subscribeHostTheme?.((theme) => refresh(theme));
        } catch {
            // DevTools API может отсутствовать в preview.
        }
    }
    return {
        refresh,
        dispose() {
            if (disposed) return;
            disposed = true;
            media?.removeEventListener?.('change', onMediaChange);
            try {
                unsubscribeHost?.();
            } catch {
                // DevTools уже мог закрыться.
            }
        },
    };
}
