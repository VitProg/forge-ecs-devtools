import test from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { mountPanel } from '../../apps/chrome/src/app';
import { defaults, sanitize } from '../../apps/chrome/src/settings';
import { previewRequest } from '../../apps/chrome/src/preview';
import type { EntityDetail,Json } from '@forge-ecs/devtools/protocol';
const tick=()=>new Promise<void>(r=>setTimeout(r,10));
async function until(test:()=>boolean){for(let i=0;i<350;i++){if(test())return;await tick();}throw Error('Timed out');}
test('polling preserves entity foldouts without transferring them to another entity',async()=>{
 assert.equal(defaults.expand,true);assert.equal(sanitize({}).expand,true);assert.equal(sanitize({expand:false}).expand,false);
 const win=new Window({url:'http://localhost/'});
 const keys=['window','document','HTMLElement','Event'] as const;
 const previous=new Map(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 for(const k of keys)Object.defineProperty(globalThis,k,{configurable:true,writable:true,value:k==='window'?win:win[k]});
 const host=win.document.createElement('div') as unknown as HTMLElement;
 win.document.body.append(host as never);
 let inspections=0,resourceReads=0;
 const panel=await mountPanel({host,preview:true,settings:{...defaults,interval:500},
  request:async(op,w,args)=>{
   const response=await previewRequest(op,w,args);
   if(op==='inspectEntity'&&response.ok){
    const detail=response.data as unknown as EntityDetail;
    const part=detail.components.find(c=>c.descriptorId==='waiting');
    if(part){inspections++;part.value={kind:'object',id:1,entries:[{key:'nested',value:{kind:'object',id:2,entries:[{key:'seconds',value:{kind:'scalar',value:inspections}}]}}]};}
    response.data=detail as unknown as Json;
   }
   if(op==='inspectResource'&&response.ok){
    resourceReads++;
    const data=response.data as unknown as {value:Json};
    data.value={kind:'object',id:1,entries:[{key:'tick',value:{kind:'scalar',value:resourceReads}}]};
    response.data=data as unknown as Json;
   }
   return response;
  }});
 const click=(label:string)=>Array.from(host.querySelectorAll('button')).find(b=>b.textContent?.trim()===label)!.click();
 const group=()=>Array.from(host.querySelectorAll<HTMLDetailsElement>('details.section')).find(d=>d.querySelector('summary')?.textContent?.includes('Waiting for bus'));
 try{
  await until(()=>host.querySelector<HTMLSelectElement>('[data-control=world]')?.options.length===3);
  const world=host.querySelector<HTMLSelectElement>('[data-control=world]')!;
  world.value='city';world.dispatchEvent(new win.Event('change') as unknown as Event);
  click('Entities');
  await until(()=>host.querySelectorAll('button.entity-row').length>2);
  const rows=()=>Array.from(host.querySelectorAll<HTMLButtonElement>('button.entity-row'));
  rows()[1]!.click();await until(()=>!!group());
  assert.equal(group()!.open,true);
  const tree=group()!.querySelector<HTMLDetailsElement>('.value-tree details')!;
  const nested=Array.from(group()!.querySelectorAll<HTMLDetailsElement>('.value-tree details'))[1]!;
  assert.equal(tree.open,true);assert.equal(nested.open,true);
  nested.open=false;group()!.open=false;
  const before=inspections;
  await until(()=>inspections>before && !!group() && group()!.querySelector('.scalar')?.textContent!==String(before));
  assert.equal(group()!.open,false);
  assert.equal(Array.from(group()!.querySelectorAll<HTMLDetailsElement>('.value-tree details'))[1]!.open,false);
  const split = group()!.closest<HTMLElement>('.split')!;
  split.querySelector<HTMLButtonElement>('.mobile-back')!.click();
  assert.equal(split.classList.contains('has-detail'), false);
  const beforeBack = inspections;
  await until(()=>inspections>beforeBack);
  assert.equal(split.classList.contains('has-detail'), false, 'polling must not undo Back to list');
  rows()[2]!.click();await until(()=>!!group()&&group()!.open);
  assert.equal(split.classList.contains('has-detail'), true);
  assert.equal(group()!.querySelector<HTMLDetailsElement>('.value-tree details')!.open,true);
  assert.equal(Array.from(group()!.querySelectorAll<HTMLDetailsElement>('.value-tree details'))[1]!.open,true);
  click('Resources');
  await until(()=>!!Array.from(host.querySelectorAll('button[data-focus]')).find(b=>b.textContent?.includes('Simulation clock')));
  Array.from(host.querySelectorAll<HTMLButtonElement>('button[data-focus]')).find(b=>b.textContent?.includes('Simulation clock'))!.click();
  const resourceValue=()=>Array.from(host.querySelectorAll<HTMLDetailsElement>('details.section')).find(d=>d.querySelector('summary')?.textContent==='Captured value');
  await until(()=>!!resourceValue());
  assert.equal(resourceValue()!.open,true);
  resourceValue()!.open=false;const readBefore=resourceReads;
  await until(()=>resourceReads>readBefore && !!resourceValue() && !resourceValue()!.open);
  assert.equal(resourceValue()!.open,false);
 }finally{panel.dispose();await win.happyDOM.abort();for(const k of keys){const d=previous.get(k);if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k);}}
});
