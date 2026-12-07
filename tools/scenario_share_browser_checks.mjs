import assert from 'node:assert/strict'
import {waitForLibraryRestoration} from './scenario_share_restore.mjs'
import {readShareText,makeShareURL} from '../apps/web/src/scenarioShare.ts'
import {sakaryaCityScenario} from '../packages/core/src/cityScenario.ts'
const lit=JSON.stringify
const click=(cdp,s)=>cdp.eval(`document.querySelector(${lit(s)}).click();true`)
const select=(cdp,id,value)=>cdp.eval(`(()=>{const s=document.getElementById(${lit(id)});s.value=${lit(value)};s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
const setHash=(cdp,hash)=>cdp.eval(`history.replaceState(history.state,'',location.pathname+location.search+${lit(hash)});window.dispatchEvent(new Event('hashchange'));true`)
const libKey='openenviro.city-scenarios.v1'
const storage=cdp=>cdp.eval(`localStorage.getItem(${lit(libKey)})`)
const applied=cdp=>cdp.eval(`document.querySelector('#scenario-manager .oe-library-active strong').textContent`)
export async function verifyScenarioSharing({cdp,viewport,language,until,pass,delay}){
 const old=await cdp.eval(`({url:location.href,hash:location.hash,theme:document.getElementById('oe-theme-select').value,lang:document.documentElement.lang})`)
 const previous=await storage(cdp),active=await applied(cdp);assert.ok(previous,'Previous scenario gate did not populate the library')
 const original=JSON.parse(previous);assert.ok(original.records.length<100)
 const url=makeShareURL(old.url,{...sakaryaCityScenario(),id:'classroom-browser-test',name:'Browser shared Örnek Köln'})
 await setHash(cdp,new URL(url).hash)
 await until(()=>cdp.eval(`document.getElementById('oe-share-panel')?.open&&document.querySelector('[data-oe-share-name]')?.textContent==='Browser shared Örnek Köln'&&!!document.getElementById('oe-share-panel').getClientRects().length`),'incoming share opens scenario workspace')
 assert.equal(await storage(cdp),previous);assert.equal(await applied(cdp),active)
 const data=JSON.parse(await cdp.eval(`document.querySelector('[data-oe-share-json]').textContent`));assert.deepEqual(data,readShareText(url,old.url))
 pass('A06 incoming share fragment opens a complete local preview without applying or writing any scenario')
 await click(cdp,'[data-oe-share="generate"]')
 const generated=await until(()=>cdp.eval(`document.getElementById('oe-share-generated')?.value`),'generated share URL');assert.equal(readShareText(generated,old.url).name,active);assert.equal(new URL(generated).search,'')
 // Malformed fragment may be reviewed but must not be applied or stored.
 await setHash(cdp,'#oe-share-v1._w');await until(()=>cdp.eval(`!!document.querySelector('[data-oe-share-error]')&&!document.querySelector('[data-oe-share="save"]')`),'invalid share rejected');assert.equal(await storage(cdp),previous)
 await setHash(cdp,new URL(url).hash);await until(()=>cdp.eval(`!!document.querySelector('[data-oe-share="save"]:not(:disabled)')`),'valid share restored')
 pass('A06 generated applied link roundtrips and malformed link never writes a record')
 // Exercise real save and existing delete transaction; preserve all records and active scenario.
 // A successful library write may canonicalize JSON whitespace; raw bytes matter only for read-only steps.
 await click(cdp,'[data-oe-share="save"]');const after=await until(async()=>{const v=JSON.parse(await storage(cdp));return v.records.length===original.records.length+1?v:false},'new independent copy')
 assert.deepEqual({...after,records:after.records.slice(0,-1)},original);assert.deepEqual(after.records.at(-1).scenario,data);assert.equal(await applied(cdp),active)
 const testId=after.records.at(-1).id;assert.ok(testId&&!original.records.some(r=>r.id===testId),'Test copy must have a distinct ID')
 await until(()=>cdp.eval(`document.querySelector('[data-oe-library-selected]')?.getAttribute('data-oe-library-selected')===${lit(testId)}&&!!document.querySelector('[data-oe-library-action="delete"]:not(:disabled)')`),'new saved record selected by exact ID')
 const deleted=await cdp.eval(`(()=>{const selected=document.querySelector('[data-oe-library-selected]'),button=selected?.querySelector('[data-oe-library-action="delete"]');if(selected?.getAttribute('data-oe-library-selected')!==${lit(testId)}||!button||button.disabled)return false;const old=window.confirm;try{window.confirm=()=>true;button.click();return true}finally{window.confirm=old}})()`)
 assert.equal(deleted,true,'Refusing to delete any record other than the newly created test copy')
 const restoredRaw=await waitForLibraryRestoration(()=>storage(cdp),until,original);assert.equal(await applied(cdp),active)
 pass('A06 explicit save creates exactly one new copy; deleting test copy preserves every original record and active inputs')
 await setHash(cdp,new URL(url).hash);await until(()=>cdp.eval(`!!document.querySelector('[data-oe-share-name]')`),'share preview reopened')
 // Test both native disclosure states; report computed sizing when the cascade regresses.
 const measure=()=>cdp.eval(`(()=>{const e=document.getElementById('oe-share-panel'),w=document.documentElement.clientWidth;return {w,scroll:document.documentElement.scrollWidth,right:e.getBoundingClientRect().right,open:e.open,targets:[...e.querySelectorAll('button,textarea,summary')].filter(x=>x.getClientRects().length&&(typeof x.checkVisibility==='function'?x.checkVisibility():e.open||x.tagName==='SUMMARY')).map(x=>({w:x.getBoundingClientRect().width,h:x.getBoundingClientRect().height,tag:x.tagName,minHeight:getComputedStyle(x).minHeight,minBlockSize:getComputedStyle(x).minBlockSize})),labels:[...e.querySelectorAll('textarea')].every(x=>x.labels?.length)}})()`)
 const assertFit=(v,context,open)=>{
  assert.ok(v.open===open&&v.scroll<=v.w+2&&v.right<=v.w+2&&v.targets.filter(x=>x.tag==='SUMMARY').length===1&&v.targets.every(x=>x.w>=44&&x.h>=44)&&v.labels,`${context}: ${JSON.stringify(v)}`)
  assert.equal(v.targets.length,open?9:1,context+': expected all nine controls when open and only the disclosure when closed')
 }
 for(const theme of ['dark','light']){
  await select(cdp,'oe-theme-select',theme);await until(()=>cdp.eval(`document.documentElement.dataset.oeTheme===${lit(theme)}`),'share theme')
  for(const lang of ['en','tr','de']){
   await language(lang)
   for(const width of [320,390,768,1440]){
    await viewport(width);await delay(50)
    const context=`${theme}/${lang}/${width}`
    assertFit(await measure(),context+'/open',true)
    await click(cdp,'#oe-share-panel>summary');await until(()=>cdp.eval(`!document.getElementById('oe-share-panel').open`),context+' close');await delay(50)
    assertFit(await measure(),context+'/closed',false)
    await click(cdp,'#oe-share-panel>summary');await until(()=>cdp.eval(`document.getElementById('oe-share-panel').open`),context+' reopen');await delay(50)
    assertFit(await measure(),context+'/reopened',true)
   }
  }
 }
 pass('A06 share panel fits 24 language/theme/viewport combinations in open and closed states with labeled fields and 44px controls')
 await click(cdp,'[data-oe-share="dismiss"]');await cdp.eval(`document.getElementById('oe-share-panel').open=false;true`);await setHash(cdp,old.hash);await language(old.lang);await select(cdp,'oe-theme-select',old.theme);await viewport(1280)
 assert.equal(await storage(cdp),restoredRaw,'Read-only preview and UI changes must not write the restored library');assert.equal(await applied(cdp),active)
}
export async function verifyScenarioSharingOffline({cdp,until,pass}){
 assert.equal(await cdp.eval('navigator.onLine'),false)
 const old=await cdp.eval(`({url:location.href,hash:location.hash})`),before=await storage(cdp),active=await applied(cdp)
 const url=makeShareURL(old.url,{...sakaryaCityScenario(),name:'Offline preview'})
 await setHash(cdp,new URL(url).hash);await until(()=>cdp.eval(`document.querySelector('[data-oe-share-name]')?.textContent==='Offline preview'`),'offline share preview')
 assert.equal(await storage(cdp),before);assert.equal(await applied(cdp),active);await click(cdp,'[data-oe-share="dismiss"]');await setHash(cdp,old.hash)
 pass('A06 offline share link decodes and previews without network or storage writes')
}
