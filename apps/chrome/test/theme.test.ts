import test from 'node:test';
import assert from 'node:assert/strict';
import { observeTheme, resolveTheme, type ThemeEnvironment, type ThemeMedia } from '../src/theme';

function media(initial: boolean) {
    let matches = initial;
    const listeners = new Set<() => void>();
    const value: ThemeMedia = {
        get matches() {
            return matches;
        },
        addEventListener(_type, listener) {
            listeners.add(listener);
        },
        removeEventListener(_type, listener) {
            listeners.delete(listener);
        },
    };
    return {
        value,
        listeners,
        change(next: boolean) {
            matches = next;
            for (const listener of [...listeners]) listener();
        },
    };
}

test('DevTools host theme takes precedence over OS and explicit settings override both', () => {
    const lightOS = media(false);
    const darkOS = media(true);
    assert.equal(
        resolveTheme('system', { getHostTheme: () => 'dark', matchMedia: () => lightOS.value }),
        'dark',
    );
    assert.equal(
        resolveTheme('system', { getHostTheme: () => 'default', matchMedia: () => darkOS.value }),
        'light',
    );
    const host: ThemeEnvironment = { getHostTheme: () => 'dark', matchMedia: () => darkOS.value };
    assert.equal(resolveTheme('light', host), 'light');
    assert.equal(resolveTheme('dark', { getHostTheme: () => 'default' }), 'dark');
});

test('preview falls back to media and missing or failing browser APIs are safe', () => {
    assert.equal(
        resolveTheme('system', {
            matchMedia: (query) => {
                assert.equal(query, '(prefers-color-scheme: dark)');
                return media(true).value;
            },
        }),
        'dark',
    );
    assert.equal(
        resolveTheme('system', {
            getHostTheme() {
                throw Error('unavailable');
            },
            matchMedia: () => media(false).value,
        }),
        'light',
    );
    assert.equal(
        resolveTheme('system', {
            matchMedia() {
                throw Error('unavailable');
            },
        }),
        'light',
    );
    assert.equal(resolveTheme('system', {}), 'light');
});

test('observer refreshes host theme and releases its media listener once', () => {
    const os = media(false);
    let host: string | undefined = 'dark';
    const applied: string[] = [];
    const observer = observeTheme('system', (theme) => applied.push(theme), {
        getHostTheme: () => host,
        matchMedia: () => os.value,
    });
    assert.deepEqual(applied, ['dark']);
    assert.equal(os.listeners.size, 1);
    os.change(true);
    assert.deepEqual(applied, ['dark']);
    host = 'default';
    observer.refresh();
    assert.deepEqual(applied, ['dark', 'light']);
    host = undefined;
    os.change(true);
    assert.deepEqual(applied, ['dark', 'light', 'dark']);
    observer.dispose();
    observer.dispose();
    assert.equal(os.listeners.size, 0);
    os.change(false);
    observer.refresh();
    assert.deepEqual(applied, ['dark', 'light', 'dark']);
});

test('explicit theme does not subscribe to media', () => {
    const os = media(true);
    const applied: string[] = [];
    const observer = observeTheme('light', (theme) => applied.push(theme), { matchMedia: () => os.value });
    assert.equal(os.listeners.size, 0);
    assert.deepEqual(applied, ['light']);
    observer.dispose();
});

test('host change events update immediately and unsubscribe on disposal', () => {
    const os = media(false);
    let host: string = 'default';
    let notify: ((theme: string) => void) | undefined;
    let unsubscribed = 0;
    const applied: string[] = [];
    const observer = observeTheme('system', (theme) => applied.push(theme), {
        getHostTheme: () => host,
        matchMedia: () => os.value,
        subscribeHostTheme(listener) {
            notify = listener;
            return () => {
                notify = undefined;
                unsubscribed++;
            };
        },
    });
    host = 'dark';
    notify!('dark');
    host = 'default';
    notify!('default');
    assert.deepEqual(applied, ['light', 'dark', 'light']);
    observer.dispose();
    observer.dispose();
    assert.equal(unsubscribed, 1);
    assert.equal(notify, undefined);
    assert.equal(os.listeners.size, 0);
});

test('explicit theme does not subscribe to the DevTools host', () => {
    let subscribed = false;
    const observer = observeTheme('dark', () => {}, {
        subscribeHostTheme() {
            subscribed = true;
            return () => {};
        },
    });
    assert.equal(subscribed, false);
    observer.dispose();
});
