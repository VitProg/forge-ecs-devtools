import { updateSnapshotStatus } from './status';
import type {
    Json,
    Operation,
    Response,
    WorldInfo,
    DescriptorInfo,
    EntityHandle,
    Handshake,
} from '@forge-ecs/devtools/protocol';
import { ChromeTransport, TransportError, type Target } from './transport';
import { Scheduler } from './scheduler';
import { installTabStrip } from './tab-strip';
import { el, add, button, iconButton, select, note, copy } from './dom';
import { loadSettings, saveSettings, defaults } from './settings';
import { observeTheme, type ThemeObserver } from './theme';
import { page } from './views/shared';
import { Entities } from './views/entity';
import { SceneView } from './views/scene';
import { Queries } from './views/queries';
import { Worlds, Catalog, Observed, Stream, Channels } from './views/catalog';
import { SettingsView } from './views/settings-view';
import { errorText, type Context, type View, type Settings } from './types';
import './style.css';

const tabs = [
    'Worlds / Stats',
    'Entities',
    'Scene',
    'Queries',
    'Events',
    'Resources',
    'State',
    'Systems',
    'Settings',
] as const;
type Tab = (typeof tabs)[number];
export interface PanelOptions {
    host?: HTMLElement;
    preview?: boolean;
    fixtureLabel?: string;
    logoUrls?: { dark: string; light: string };
    request?: (
        op: Operation,
        worldId?: string,
        args?: Record<string, Json>,
        target?: Target,
    ) => Promise<Response>;
    settings?: Settings;
}
export async function mountPanel(options: PanelOptions = {}) {
    const app = options.host ?? document.getElementById('app')!;
    const preview = options.preview === true;
    let settings: Settings = options.settings ?? (preview ? structuredClone(defaults) : await loadSettings());
    let target: Target = {},
        world: WorldInfo | undefined,
        worlds: WorldInfo[] = [],
        descriptors: DescriptorInfo[] = [],
        session = '',
        selected: EntityHandle | undefined;
    let sceneEntity: EntityHandle | undefined;
    let catalogScope = '',
        initialState = '';
    let revision = 0,
        tab: Tab = 'Worlds / Stats',
        view: View | undefined,
        filter: string | undefined,
        connected = false,
        lastCapture = 0,
        reason = 'Connecting',
        slow = false;
    const top = el('header', 'topbar'),
        nav = el('nav', 'tabs'),
        main = el('main', 'content'),
        footer = el('footer', 'statusbar');
    const logo = el('div', 'brand');
    logo.title = 'ForgeECS DevTools';
    logo.setAttribute('aria-label', 'ForgeECS DevTools');
    const darkLogo = el('img', 'brand-mark brand-logo-dark');
    darkLogo.src = options.logoUrls?.dark ?? './forge.svg';
    darkLogo.alt = '';
    const lightLogo = el('img', 'brand-mark brand-logo-light');
    lightLogo.src = options.logoUrls?.light ?? './forge-light.svg';
    lightLogo.alt = '';
    add(logo, darkLogo, lightLogo, el('strong', '', 'ForgeECS'), el('span', 'brand-label', 'DevTools'));
    const controls = el('div', 'global-controls');
    add(top, logo, controls);
    nav.setAttribute('role', 'tablist');
    nav.setAttribute('aria-label', 'DevTools sections');
    const connectionStatus = el('span', 'status-pill');
    const snapshotStatus = el('span', 'muted');
    const autoStatus = el('span', 'muted');
    add(footer, connectionStatus, snapshotStatus, autoStatus,
        preview ? el('span', 'badge', options.fixtureLabel ?? 'Preview fixture') : null);
    add(app, nav, top, main, footer);
    const tabStrip = installTabStrip(nav);
    const chromeTransport = options.request
        ? undefined
        : new ChromeTransport(chrome.devtools.inspectedWindow);
    let queue: Promise<unknown> = Promise.resolve();
    function send(op: Operation, w?: string, args?: Record<string, Json>): Promise<Response> {
        const t = { ...target };
        const work = () =>
            options.request ? options.request(op, w, args, t) : chromeTransport!.request(op, w, args, t);
        const result = queue.then(work, work);
        queue = result.catch(() => {});
        return result;
    }
    async function request(op: Operation, w?: string, args?: Record<string, Json>): Promise<Response> {
        const rev = revision;
        const r = await send(op, w, args);
        if (rev !== revision) throw Error('Target changed');
        if (!r.ok) throw new TransportError(r.error?.code ?? 'runtime', r.error?.message ?? 'Request failed');
        return r;
    }
    let themeObserver: ThemeObserver | undefined;
    let themePreference: Settings['theme'] | undefined;
    function applyTheme() {
        if (themePreference !== settings.theme) {
            themeObserver?.dispose();
            themePreference = settings.theme;
            themeObserver = observeTheme(settings.theme, (theme) => {
                document.documentElement.dataset.theme = theme;
            });
        } else themeObserver?.refresh();
        document.documentElement.dataset.density = settings.density;
    }
    function applySettings() {
        applyTheme();
        if (!preview) saveSettings(settings);
        scheduler.setInterval(settings.interval);
        renderControls();
    }
    const clientId = globalThis.crypto?.randomUUID?.() ?? 'panel-' + Date.now() + '-' + Math.random();
    const ctx: Context = {
        clientId,
        get world() {
            return world;
        },
        get session() {
            return session;
        },
        get descriptors() {
            return descriptors;
        },
        get settings() {
            return settings;
        },
        get selected() {
            return selected;
        },
        async call(op, args) {
            if (!world) throw Error('Select a world');
            const sid = session;
            const r = await request(op, world.id, args);
            if (r.sessionId !== sid) {
                disconnect('Bridge replaced · reconnecting');
                throw Error('Session changed');
            }
            return r.data;
        },
        openScene(h) {
            sceneEntity = h;
            navigate('Scene');
        },
        selectEntity(h) {
            if (
                !world ||
                h.worldId !== world.id ||
                (typeof world.epoch === 'number' && h.epoch !== world.epoch)
            ) {
                reason = 'Entity belongs to a different world or epoch';
                renderStatus();
                return;
            }
            selected = h;
            navigate('Entities');
        },
        navigate(t) {
            if (tabs.includes(t as Tab)) navigate(t as Tab);
        },
        save: applySettings,
        refresh() {
            scheduler.refresh();
        },
        setFilter(id) {
            filter = id;
            navigate('Entities');
        },
        openState(id) {
            initialState = id;
            navigate('State');
        },
    };
    function navigate(next: Tab) {
        view?.dispose?.();
        tab = next;
        view = undefined;
        renderNav();
        mount();
    }
    function renderNav() {
        const restoreFocus = nav.contains(document.activeElement);
        nav.replaceChildren();
        for (const t of tabs) {
            const b = button(t, () => navigate(t), t === tab ? 'active' : '');
            b.setAttribute('role', 'tab');
            b.setAttribute('aria-selected', String(t === tab));
            b.tabIndex = t === tab ? 0 : -1;
            nav.append(b);
        }
        tabStrip.update();
        if (restoreFocus) nav.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
    }
    const navigateTabs = (e: KeyboardEvent) => {
        const index = tabs.indexOf(tab);
        const next =
            e.key === 'ArrowRight' ? (index + 1) % tabs.length :
            e.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length :
            e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
        if (next < 0) return;
        e.preventDefault();
        navigate(tabs[next]!);
    };
    nav.addEventListener('keydown', navigateTabs);
    function mount() {
        view?.dispose?.();
        view = undefined;
        main.inert = false;
        main.replaceChildren();
        if (tab === 'Settings')
            view = new SettingsView(ctx, applySettings, () => {
                filter = undefined;
            });
        else if (!connected) {
            main.append(connectionMessage());
            return;
        } else if (tab === 'Worlds / Stats') view = new Worlds(ctx);
        else if (!world) {
            main.append(note('Select a world to inspect this section.'));
            return;
        } else if (tab === 'Entities') {
            const e = new Entities(ctx);
            if (filter) {
                e.setFilter(filter);
                filter = undefined;
            }
            view = e;
        } else if (tab === 'Scene') {
            view = new SceneView(ctx, sceneEntity);
            sceneEntity = undefined;
        } else if (tab === 'Queries') view = new Queries(ctx);
        else if (tab === 'Events') view = new EventsView(ctx);
        else if (tab === 'Resources') view = new Catalog(ctx, 'resources');
        else if (tab === 'State') {
            view = new Observed(ctx, initialState);
            initialState = '';
        } else if (tab === 'Systems') view = new SystemsView(ctx);
        if (view) {
            main.append(view.element);
            void view.refresh();
        }
    }
    function connectionMessage() {
        const box = el('div', 'connection-empty');
        add(
            box,
            el('h1', '', 'Connect to ForgeECS'),
            note(reason, reason.includes('Incompatible') ? 'error' : 'muted'),
            el(
                'p',
                '',
                'Attach the development adapter to your application and register a world. The inspected page must expose the DevTools bridge.',
            ),
            button('Retry connection', () => scheduler.refresh(), 'primary'),
        );
        return box;
    }
    let frameControl: HTMLSelectElement | undefined;
    let worldControl: HTMLSelectElement | undefined;
    let autoControl: HTMLSelectElement | undefined;
    function updateOptions(
        control: HTMLSelectElement,
        options: { value: string; label: string }[],
        value: string,
    ) {
        const existing = Array.from(control.options);
        const changed =
            existing.length !== options.length ||
            options.some(
                (option, i) =>
                    existing[i]?.value !== option.value || existing[i]?.textContent !== option.label,
            );
        if (changed) {
            control.replaceChildren(
                ...options.map((option) => {
                    const node = el('option', '', option.label);
                    node.value = option.value;
                    return node;
                }),
            );
        }
        if (control.value !== value) control.value = value;
    }
    function renderControls() {
        if (!frameControl || !worldControl || !autoControl) {
            frameControl = select([], '', (v) => {
                target = v ? { frameURL: v, verified: true } : {};
                resetScope();
            });
            worldControl = select([], '', (v) => {
                world = worlds.find((w) => w.id === v && w.alive);
                resetScope(false);
            });
            autoControl = select(
                [0, 500, 1000, 2000, 5000].map((n) => ({ value: String(n), label: n ? n + ' ms' : 'Off' })),
                String(settings.interval),
                (v) => {
                    settings.interval = Number(v);
                    applySettings();
                },
            );
            frameControl.dataset.control = 'frame';
            frameControl.setAttribute('aria-label', 'Frame');
            worldControl.dataset.control = 'world';
            worldControl.setAttribute('aria-label', 'World');
            autoControl.dataset.control = 'auto';
            autoControl.setAttribute('aria-label', 'Auto refresh');
            const refresh = iconButton('Refresh', () => scheduler.refresh(), 'refresh');
            refresh.dataset.control = 'refresh';
            add(
                controls,
                add(el('label', 'inline-field frame-field'), el('span', '', 'Frame'), frameControl),
                add(el('label', 'inline-field world-field'), el('span', '', 'World'), worldControl),
                refresh,
                add(el('label', 'inline-field auto-field'), el('span', '', 'Auto'), autoControl),
            );
        }
        if (autoControl.value !== String(settings.interval)) autoControl.value = String(settings.interval);
        updateOptions(
            frameControl,
            [{ value: '', label: 'Main frame' }, ...settings.frames.map((u) => ({ value: u, label: u }))],
            target.frameURL ?? '',
        );
        updateOptions(
            worldControl,
            [
                { value: '', label: worlds.length ? 'Select world' : 'No worlds' },
                ...worlds.map((w) => ({
                    value: w.id,
                    label: w.label + ' · ' + w.id + (w.alive ? '' : ' · disposed'),
                })),
            ],
            world?.id ?? '',
        );
        for (const control of [frameControl, worldControl, autoControl]) {
            control.title =
                control.getAttribute('aria-label') + ': ' + (control.selectedOptions[0]?.textContent ?? '');
        }
    }
    function renderStatus() {
        const statusClass = 'status-pill ' + (connected ? 'ok' : 'warn');
        const statusText = slow ? 'Slow · snapshot stale' : connected ? 'Connected' : reason;
        if (connectionStatus.className !== statusClass) connectionStatus.className = statusClass;
        if (connectionStatus.textContent !== statusText) connectionStatus.textContent = statusText;
        updateSnapshotStatus(snapshotStatus, lastCapture, settings.interval);
        const autoText = settings.interval ? 'Auto ' + settings.interval + ' ms' : 'Auto refresh off';
        if (autoStatus.textContent !== autoText) autoStatus.textContent = autoText;
    }
    function resetScope(clearWorld = true) {
        revision++;
        scheduler.invalidate();
        selected = undefined;
        descriptors = [];
        catalogScope = '';
        if (clearWorld) {
            world = undefined;
            worlds = [];
            session = '';
            connected = false;
        }
        lastCapture = 0;
        renderControls();
        renderStatus();
        mount();
        scheduler.refresh();
    }
    function disconnect(msg: string) {
        reason = msg;
        connected = false;
        revision++;
        scheduler.invalidate();
        world = undefined;
        worlds = [];
        descriptors = [];
        selected = undefined;
        session = '';
        lastCapture = 0;
        renderControls();
        renderStatus();
        mount();
    }
    async function poll(current: () => boolean) {
        try {
            const h = await request('handshake');
            const handshake = h.data as unknown as Handshake;
            if (handshake?.protocol?.major !== 1)
                throw new TransportError('incompatible', 'Incompatible protocol version');
            if (session && session !== h.sessionId) {
                disconnect('Bridge replaced · reconnecting');
                scheduler.refresh();
                return;
            }
            const oldWorld = world?.id,
                oldEpoch = world?.epoch,
                wasConnected = connected;
            session = h.sessionId;
            const wr = await request('listWorlds', undefined, { limit: 100 });
            if (!current()) return;
            worlds = page<WorldInfo>(wr.data).items;
            connected = true;
            reason = worlds.length ? 'Connected' : 'Bridge connected · no worlds';
            if (world) {
                const found = worlds.find((w) => w.id === world?.id && w.alive);
                world = found;
            }
            if (!world && worlds.filter((w) => w.alive).length === 1) world = worlds.find((w) => w.alive);
            if (oldWorld !== world?.id || oldEpoch !== world?.epoch) {
                selected = undefined;
                descriptors = [];
            }
            // Fetch descriptors after scope selection. A bounded catalog is required for UI pickers.
            if (world && catalogScope !== [session, world.id, world.epoch].join('/')) {
                let cursor: string | null = null;
                const ds: DescriptorInfo[] = [];
                for (let i = 0; i < 20; i++) {
                    const r = await request('listDescriptors', world.id, {
                        limit: 100,
                        ...(cursor ? { cursor } : {}),
                    });
                    const p = page<DescriptorInfo>(r.data);
                    ds.push(...p.items);
                    cursor = p.nextCursor;
                    if (!cursor || !p.hasMore) break;
                }
                if (!current()) return;
                const changed = JSON.stringify(descriptors) !== JSON.stringify(ds);
                descriptors = ds;
                catalogScope = [session, world.id, world.epoch].join('/');
                if (changed && wasConnected && oldWorld === world?.id && tab !== 'Settings') {
                    mount();
                }
            }
            lastCapture = Date.now();
            slow = false;
            main.inert = false;
            main.querySelector('.stale-banner')?.remove();
            renderControls();
            renderStatus();
            if (!wasConnected || oldWorld !== world?.id || oldEpoch !== world?.epoch || !view) {
                mount();
                return;
            }
            await view?.refresh();
        } catch (e) {
            if (!current()) return;
            const msg = errorText(e);
            if (connected) {
                slow = true;
                reason = 'Disconnected · ' + msg;
                renderStatus();
                main.querySelector('.stale-banner')?.remove();
                const banner = note('Snapshot stale · ' + msg, 'warning');
                banner.classList.add('stale-banner');
                main.prepend(banner);
                if (tab !== 'Settings') main.inert = true;
            } else {
                reason =
                    e instanceof TransportError && e.code === 'no-bridge'
                        ? 'No bridge · connect the development adapter'
                        : msg;
                renderStatus();
                if (tab !== 'Settings') main.replaceChildren(connectionMessage());
            }
        }
    }
    const scheduler = new Scheduler(poll, () => {
        slow = true;
        renderStatus();
    });
    class EventsView implements View {
        element = el('div', 'view');
        private channels: Channels;
        private history: Stream;
        private body = el('div', 'view-body');
        private mode = 'channels';
        constructor(c: Context) {
            this.channels = new Channels(c, (id) => {
                this.mode = 'history';
                this.history.setFilter(id);
                this.show();
            });
            this.history = new Stream(c, 'events');
            const bar = el('div', 'subnav');
            add(
                bar,
                button('Channels', () => {
                    this.mode = 'channels';
                    this.show();
                }),
                button('History', () => {
                    this.mode = 'history';
                    this.show();
                }),
            );
            add(this.element, bar, this.body);
            this.show();
        }
        private show() {
            this.body.replaceChildren(
                this.mode === 'channels' ? this.channels.element : this.history.element,
            );
            void this.refresh();
        }
        async refresh() {
            if (this.mode === 'channels') await this.channels.refresh();
            else await this.history.refresh();
        }
        dispose() {
            tabStrip.dispose();
            nav.removeEventListener('keydown', navigateTabs);
            this.channels.dispose();
            this.history.dispose();
        }
    }
    class SystemsView implements View {
        element = el('div', 'view');
        private catalog: Catalog;
        private controls = el('div', 'toolbar');
        private info = el('div');
        constructor(private c: Context) {
            this.catalog = new Catalog(c, 'systems');
            add(
                this.controls,
                button('Start profiling', () => this.capture(true)),
                button('Stop profiling', () => this.capture(false)),
            );
            add(this.element, this.controls, this.info, this.catalog.element);
        }
        private capture(enabled: boolean) {
            void this.c
                .call('setCapture', { stream: 'systems', enabled, owner: this.c.clientId })
                .then(() => this.refresh())
                .catch((e) => this.info.replaceChildren(note(errorText(e), 'error')));
        }
        async refresh() {
            await this.catalog.refresh();
        }
        dispose() {
            this.catalog.dispose();
        }
    }
    applyTheme();
    renderNav();
    renderControls();
    renderStatus();
    mount();
    scheduler.setInterval(settings.interval);
    scheduler.refresh();
    const onNavigate = () => resetScope();
    if (!options.request) chrome.devtools.network.onNavigated.addListener(onNavigate);
    const visibility = () => {
        if (!document.hidden) themeObserver?.refresh();
        scheduler.setVisible(!document.hidden);
    };
    const keydown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
            const active = document.activeElement as HTMLElement;
            active.closest('details[open]')?.removeAttribute('open');
        }
    };
    document.addEventListener('visibilitychange', visibility);
    document.addEventListener('keydown', keydown);
    return {
        dispose() {
            themeObserver?.dispose();
            scheduler.dispose();
            view?.dispose?.();
            document.removeEventListener('visibilitychange', visibility);
            document.removeEventListener('keydown', keydown);
            if (!options.request) chrome.devtools.network.onNavigated.removeListener(onNavigate);
            app.replaceChildren();
        },
    };
}
