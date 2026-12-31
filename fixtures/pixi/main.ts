import { BRIDGE_KEY, type Bridge, type Json, type Operation } from '@forge-ecs/devtools/protocol';
const params = new URLSearchParams(location.search);
const panelEnabled = params.get('panel') === '1';
if (panelEnabled) {
    document.body.classList.add('with-panel');
    const style = document.createElement('style');
    style.textContent =
        'body.with-panel{margin:0} body.with-panel > h1, body.with-panel > nav, body.with-panel > p, body.with-panel > button, body.with-panel > span {margin-left:20px} #app{position:fixed;right:0;top:0;width:58vw;z-index:10;border-left:1px solid #475569} body.with-panel #canvas{width:39vw;height:480px;margin-left:12px;overflow:hidden}';
    document.head.append(style);
}
const mode = params.get('mode') ?? '2d';
if (mode === '2d') await import('./scene-2d.js');
else if (mode === '3d' || mode === 'batch') {
    const { start3D } = await import('./scene-3d.js');
    await start3D(mode === 'batch');
} else document.querySelector('#status')!.textContent = 'Unknown mode';
if (panelEnabled) {
    const { mountPanel } = await import('../../apps/chrome/src/app.js');
    const host = document.createElement('div');
    host.id = 'app';
    document.body.append(host);
    const bridge = (globalThis as typeof globalThis & { [BRIDGE_KEY]?: Bridge })[BRIDGE_KEY];
    let serial = 0;
    const panel = await mountPanel({
        host,
        preview: true,
        fixtureLabel: 'Live Pixi fixture',
        logoUrls: {
            dark: new URL('../../apps/chrome/public/forge.svg', import.meta.url).href,
            light: new URL('../../apps/chrome/public/forge-light.svg', import.meta.url).href,
        },
        request: async (op: Operation, worldId?: string, args?: Record<string, Json>) =>
            bridge!.request({
                v: 1,
                id: String(++serial),
                op,
                ...(worldId ? { worldId } : {}),
                ...(args ? { args } : {}),
            }),
    });
    window.addEventListener('pagehide', () => panel.dispose(), { once: true });
}
