import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const chrome = [process.env.CHROME_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/chromium']
    .find(p => p && existsSync(p));
if (!chrome) throw Error('Set CHROME_PATH to a Chromium executable');
const html = `<!doctype html><html><body><div id="app"><div class="content"></div></div><pre id="result">pending</pre>
<script type="module">
import '/apps/chrome/src/style.css';
import { Entities } from '/apps/chrome/src/views/entity.ts';
const check = (v, msg) => { if (!v) throw Error(msg); };
try {
  const long = 'VeryLongUnbrokenComponentName'.repeat(12);
  const items = Array.from({length: 40}, (_, id) => ({
    handle: {worldId:'w', epoch:1, generation:0, id}, label: long + id,
    descriptorIds: ['long', 'other']
  }));
  const ctx = {world:{id:'w'}, session:'s', descriptors:[
    {id:'long',label:long,kind:'numeric'}, {id:'other',label:'Other',kind:'tag'}],
    settings:{limit:40,precision:4}, call: async (op, args) => op === 'inspectEntity'
      ? {handle:args.handle,alive:true,components:[]} : {items,nextCursor:'next',hasMore:true}};
  for (const query of [undefined, {op:"and", nodes:[]}]) {
  const view = new Entities(ctx, query);
  document.querySelector('.content').append(view.element);
  await view.refresh();
  const split = view.element.querySelector('.split');
  split.style.setProperty('--split','20%');
  const pane = split.querySelector('.list-pane');
  const rows = [...pane.querySelectorAll('.master-row')];
  check(innerWidth >= 620 && getComputedStyle(split).display === 'grid', 'split layout');
  check(pane.clientWidth < 300 && pane.scrollHeight > pane.clientHeight, 'narrow scrolling pane');
  check(pane.scrollWidth <= pane.clientWidth + 1, 'horizontal overflow');
  check(rows.length === 40 && rows.every(r => r.getBoundingClientRect().width <= pane.clientWidth), 'row width');
  check(getComputedStyle(rows[0].querySelector('.master-row-meta')).textOverflow === 'ellipsis', 'ellipsis');
  check(rows[0].title.includes(long), 'tooltip');
  rows[0].focus();
  rows[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
  check(document.activeElement === rows[1], 'keyboard navigation');
  rows[1].click();
  await new Promise(r => setTimeout(r, 50));
  check(pane.querySelectorAll('[aria-pressed="true"]').length === 1, 'selection');
  check([...pane.querySelectorAll('button')].some(b => b.textContent.includes('Next') && !b.disabled), 'paging');
  view.element.remove();
  }
  document.querySelector('#result').textContent = 'ENTITY_LAYOUT_PASS';
} catch (e) { document.querySelector('#result').textContent = 'ENTITY_LAYOUT_FAIL: ' + e.stack; }
</script></body></html>`;
const server = await createServer({configFile:false, server:{host:'127.0.0.1',port:0},
  plugins:[{name:'entity-layout-fixture',configureServer(s){s.middlewares.use('/entity-layout-test',(_req,res)=>{
    res.setHeader('Content-Type','text/html');res.end(html);
  });}}]});
await server.listen();
const profile = mkdtempSync(path.join(tmpdir(), 'forge-layout-'));
try {
  const port = server.httpServer.address().port;
  const output = await new Promise((resolve,reject) => {
    const child = spawn(chrome, ['--headless','--disable-gpu','--no-first-run','--no-default-browser-check',
      '--user-data-dir='+profile,'--window-size=1000,700','--virtual-time-budget=5000','--dump-dom',
      'http://127.0.0.1:'+port+'/entity-layout-test']);
    let out = '', err = '';
    child.stdout.on('data', d => out += d);
    child.stderr.on('data', d => err += d);
    child.on('error',reject);
    child.on('close', code => code === 0 ? resolve(out) : reject(Error(err)));
  });
  assert.match(output, /<pre id="result">ENTITY_LAYOUT_PASS<\/pre>/, output.slice(-3000));
  console.log('Entity split layout, keyboard, selection and paging passed');
} finally {
  await server.close();
  rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}
