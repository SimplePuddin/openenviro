/** Production acceptance: real DOM, downloaded records, focused direct link, offline document reload. */
import {selectWorkspaceFile} from './workspace_file_transport.mjs'
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {readPolicyRecord,readPolicyShare} from '../packages/core/src/policyComparison.ts'
const lit=JSON.stringify,prefix='#oe-policy-v1.'
const click=(cdp,s)=>cdp.eval(`(()=>{const e=document.querySelector(${lit(s)});if(!e||e.disabled)throw Error('Unavailable policy control: '+${lit(s)});e.click();return true})()`)
const route=(cdp,h)=>cdp.eval(`history.pushState(null,'',${lit(h)}||location.pathname+location.search);window.dispatchEvent(new Event('hashchange'));true`)
const storage=cdp=>cdp.eval(`JSON.stringify(Object.fromEntries(Object.keys(localStorage).sort().filter(k=>k!=='openenviro.design.workspace.v1').map(k=>[k,localStorage.getItem(k)])))`)
const active=cdp=>cdp.eval(`JSON.stringify({density:document.getElementById('landfill-density').value,population:document.getElementById('population').value,rate:document.getElementById('waste-rate').value,city:document.getElementById('city-basePopulation').value})`)
const view=cdp=>cdp.eval(`(()=>{const e=document.querySelector('.oe-policy'),p=document.getElementById('oe-policy-comparison');if(!e||!p)return null;const n=(root,s,k)=>Number(root.querySelector(s)?.dataset[k]),d=(g)=>{const q=e.querySelector('[data-oe-policy-case="'+g+'"]');return q?{daily:n(q,'[data-oe-policy-daily]','oePolicyDaily'),mass:n(q,'[data-oe-policy-mass]','oePolicyMass'),occupied:n(q,'[data-oe-policy-occupied]','oePolicyOccupied'),adequate:q.querySelector('[data-oe-policy-adequate]')?.dataset.oePolicyAdequate,reserve:q.querySelector('[data-oe-policy-reserve]')?.dataset.oePolicyReserve}:null};return {status:e.dataset.oePolicyStatus,visible:p.getClientRects().length>0&&e.getClientRects().length>0,replayed:!!e.querySelector('[data-oe-policy-replayed]'),mass:n(e,'[data-oe-policy-saved-mass]','oePolicySavedMass'),volume:n(e,'[data-oe-policy-saved-volume]','oePolicySavedVolume'),gross:n(e,'[data-oe-policy-gross]','oePolicyGross'),a:d('a'),b:d('b'),disabled:[...e.querySelectorAll('[data-oe-policy-download],[data-oe-policy-share]')].every(x=>x.disabled)}})()`)
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=Math.max(1e-8,1e-10*Math.max(Math.abs(a),Math.abs(b))),`${a} != ${b}`)
function screenMatches(v,r,exact=false){assert.ok(v?.visible&&v.status==='READY',JSON.stringify(v));const s=r.summary;const eq=exact?assert.equal:near;eq(v.mass,s.savedMass);eq(v.volume,s.savedVolume);eq(v.gross,s.gross);for(const k of ['a','b']){eq(v[k].daily,s[k].landfill);eq(v[k].mass,s[k].totalMass);eq(v[k].occupied,s[k].occupied);assert.equal(v[k].adequate,String(s[k].adequate));assert.equal(v[k].reserve,String(s[k].reserveAdequate))}}
async function ready(cdp,until,label){return until(async()=>{const v=await view(cdp);return v?.visible&&v.status==='READY'?v:false},label)}
async function downloads(cdp,dir){await mkdir(dir,{recursive:true});try{await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:dir})}catch{await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir})}}
const actualFile=(until,file)=>until(async()=>{const r=JSON.parse(await readFile(file,'utf8'));return r.kind==='openenviro-policy-comparison'?r:false},'actual paired JSON '+file)
async function pick(cdp,file){await cdp.send('DOM.enable');const tree=await cdp.send('DOM.getDocument');const input=await cdp.send('DOM.querySelector',{nodeId:tree.root.nodeId,selector:'#oe-policy-file'});assert.ok(input.nodeId);await selectWorkspaceFile(cdp,file,()=>cdp.send('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[file]}))}
const theme=(cdp,v)=>cdp.eval(`(()=>{const e=document.getElementById('oe-theme-select');e.value=${lit(v)};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
export async function verifyPolicyComparison({cdp,viewport,language,setInput,until,pass,delay,profile}){
 await language('en');await viewport(1440);const oldHash=await cdp.eval('location.hash'),before=await storage(cdp),lab=await active(cdp),oldTheme=await cdp.eval(`document.getElementById('oe-theme-select').value`)
 await click(cdp,'[data-oe-policy-open]');let v=await ready(cdp,until,'comparison opens from overview');near(v.a.daily,57.6);near(v.b.daily,35.28);near(v.mass,40734);near(v.volume,61101);assert.equal(v.a.adequate,'false');assert.equal(v.b.adequate,'true');assert.equal(v.b.reserve,'true');pass('PR03 independent synthetic A/B five-year mass and shared geometry benchmark')
 await setInput('oe-policy-b-reject','100');v=await until(async()=>{const d=await view(cdp);return d?.status==='READY'&&d.mass<0?d:false},'reject changes relative result');near(v.b.daily,72);near(v.mass,-26280)
 await setInput('oe-policy-b-reject','15');await ready(cdp,until,'restored reject');await cdp.eval(`document.querySelector('.oe-policy details').open=true;true`);await setInput('oe-policy-common-density','0.6');v=await until(async()=>{const d=await view(cdp);return d?.status==='READY'&&d.b?.adequate==='false'?d:false},'common density reverses B');near(v.mass,40734);near(v.b.occupied,128772)
 await setInput('oe-policy-common-density','0');v=await until(async()=>{const d=await view(cdp);return d?.status==='INVALID'?d:false},'invalid common density');assert.ok(v.disabled&&!v.a);await setInput('oe-policy-common-density','0.8');await ready(cdp,until,'density restored');pass('PR03 reject and density changes alter decisions; invalid inputs cannot export stale results')
 const dir=join(profile,'oe-pr03-online');await downloads(cdp,dir);const file=join(dir,'openenviro-policy-comparison.json');v=await ready(cdp,until,'current A/B');await click(cdp,'[data-oe-policy-download]');const r=await actualFile(until,file);screenMatches(v,r,true);assert.ok(r.annual.a.length===5&&r.annual.b.length===5);readPolicyRecord(JSON.stringify(r));await click(cdp,'[data-oe-policy-share]');const link=await until(()=>cdp.eval(`document.getElementById('oe-policy-link')?.value`),'paired share generated'),hash=new URL(link).hash;assert.ok(hash.startsWith(prefix));const shared=readPolicyShare(hash);near(shared.summary.savedMass,r.summary.savedMass);assert.equal(shared.summary.b.adequate,r.summary.b.adequate);await writeFile(join(dir,'hash.txt'),hash,'utf8');pass('PR03 actual downloaded comparison JSON and bounded link reproduce exact screen inputs and decisions')
 await setInput('oe-policy-b-reject','100');await until(async()=>{const d=await view(cdp);return d?.status==='READY'&&d.mass<0},'changed comparison before replay');await click(cdp,'[data-oe-view="focused"]');await route(cdp,hash);v=await until(async()=>{const d=await view(cdp);return d?.visible&&d.replayed&&d.status==='READY'?d:false},'focused paired link');screenMatches(v,r);assert.equal(await storage(cdp),before);assert.equal(await active(cdp),lab);pass('PR03 direct paired link opens overview and recomputes without applying city or laboratory inputs')
 await pick(cdp,file);await until(()=>cdp.eval(`document.querySelector('[data-oe-policy-replayed]')&&location.hash==='#oe-policy-comparison'`),'actual file import');screenMatches(await ready(cdp,until,'file ready'),r);const bad=structuredClone(r);bad.summary.b.adequate=false;const badfile=join(dir,'bad.json');await writeFile(badfile,JSON.stringify(bad),'utf8');await pick(cdp,badfile);await until(()=>cdp.eval(`!!document.querySelector('[data-oe-policy-import-error]')`),'tampered file rejected');screenMatches(await ready(cdp,until,'prior record retained'),r);await route(cdp,prefix+'*');v=await until(async()=>{const d=await view(cdp);return d?.status==='LINK_INVALID'?d:false},'invalid share blocked');assert.ok(v.disabled&&!v.a);await route(cdp,hash);v=await ready(cdp,until,'recovered valid link');screenMatches(v,r);pass('PR03 actual JSON import verifies results; tampered file and invalid share are refused explicitly')
 // Exercise the disclosure both collapsed and expanded, plus the generated link controls.
 await click(cdp,'[data-oe-policy-share]');await until(()=>cdp.eval(`!!document.getElementById('oe-policy-link')?.value`),'responsive share controls')
 for(const th of ['dark','light']){
  await theme(cdp,th);await until(()=>cdp.eval(`document.documentElement.dataset.oeTheme===${lit(th)}`),'comparison theme')
  for(const lang of ['en','tr','de']){
   await language(lang)
   for(const width of [320,390,768,1440]){
    await viewport(width);await delay(70)
    for(const expanded of [false,true]){
     await cdp.eval(`document.querySelector('.oe-policy details').open=${expanded};true`)
     const fit=await cdp.eval(`(()=>{const section=document.getElementById('oe-policy-comparison'),p=section.querySelector('.oe-policy'),root=document.documentElement;const controls=[...section.querySelectorAll('button,input,textarea,summary')].filter(e=>e.getClientRects().length&&(!e.closest('details:not([open])')||e.tagName==='SUMMARY')).map(e=>{const r=e.getBoundingClientRect();return {id:e.id||e.getAttribute('data-oe-policy-open')!==null&&'comparison opener'||e.textContent.trim().slice(0,80)||e.tagName,tag:e.tagName,w:r.width,h:r.height}});return {w:root.clientWidth,s:root.scrollWidth,p:p.clientWidth,ps:p.scrollWidth,expanded:section.querySelector('.oe-policy details').open,controls}})()`)
     const label=lang+'/'+th+'/'+width+'/'+(expanded?'expanded':'collapsed')
     assert.ok(fit.s<=fit.w+2&&fit.ps<=fit.p+2,label+' overflow: '+JSON.stringify(fit))
     assert.equal(fit.expanded,expanded,label+' disclosure state')
     assert.ok(fit.controls.length>0&&fit.controls.some(x=>x.tag==='SUMMARY')&&fit.controls.some(x=>x.tag==='TEXTAREA')&&fit.controls.some(x=>x.id==='oe-policy-file'),label+' missing visible controls: '+JSON.stringify(fit))
     const common=fit.controls.filter(x=>x.id.startsWith('oe-policy-common-'))
     assert.equal(common.length,expanded?10:0,label+' visible common fields: '+JSON.stringify(common))
     const undersized=fit.controls.filter(x=>x.w<43.99||x.h<43.99)
     assert.equal(undersized.length,0,label+' controls below 44px: '+JSON.stringify(undersized))
    }
   }
  }
 }
 await language('en');await viewport(1440);await theme(cdp,oldTheme);await click(cdp,'[data-oe-policy-reset]');await click(cdp,'[data-oe-policy-open]');await click(cdp,'[data-oe-view="all"]');await route(cdp,oldHash);assert.equal(await storage(cdp),before);assert.equal(await active(cdp),lab);pass('PR03 responsive comparison in 24 language/theme/viewport cases with both disclosure states and link controls; previous workspace restored')
}
/** A new Window exists before the React root and the cached lazy module mount.
 * Never send a language-control event until both are present and the link has
 * actually replayed. Keep this readiness gate separate from numerical checks. */
export async function waitForOfflinePolicyReplay({cdp,until,hash,language,viewport}){
 await until(()=>cdp.eval(`window.__oePr03Reload===undefined&&navigator.onLine===false&&location.hash===${lit(hash)}&&document.readyState!=='loading'&&document.querySelector('#oe-language-select')?.tagName==='SELECT'&&!!document.getElementById('oe-policy-comparison')`),'new offline document and mounted language selector')
 const replayReady=async()=>{const v=await view(cdp);return v?.visible&&v.status==='READY'&&v.replayed?v:false}
 await until(replayReady,'cached policy module mounted and incoming comparison recomputed')
 await language('en');await viewport(1280)
 const v=await until(replayReady,'offline comparison after language and viewport update')
 assert.equal(await cdp.eval('navigator.onLine'),false,'Policy replay must remain offline')
 assert.equal(await cdp.eval('location.hash'),hash,'Policy replay must retain the exact incoming link')
 return v
}
export async function verifyPolicyComparisonOffline({cdp,viewport,language,until,pass,profile}){
 assert.equal(await cdp.eval('navigator.onLine'),false);const before=await storage(cdp),hash=await readFile(join(profile,'oe-pr03-online','hash.txt'),'utf8'),r=JSON.parse(await readFile(join(profile,'oe-pr03-online','openenviro-policy-comparison.json'),'utf8'));await route(cdp,hash);await cdp.eval('window.__oePr03Reload=1;true');await cdp.send('Page.reload',{ignoreCache:false});const v=await waitForOfflinePolicyReplay({cdp,until,hash,language,viewport});assert.ok(v.replayed);screenMatches(v,r);assert.equal(await storage(cdp),before);const dir=join(profile,'oe-pr03-offline');await downloads(cdp,dir);await click(cdp,'[data-oe-policy-download]');const copy=await actualFile(until,join(dir,'openenviro-policy-comparison.json'));screenMatches(v,copy,true);readPolicyRecord(JSON.stringify(copy));assert.deepEqual(copy.input,r.input);near(copy.summary.savedMass,r.summary.savedMass);assert.equal(copy.summary.b.adequate,r.summary.b.adequate);pass('PR03 real offline direct link and JSON export reproduce paired record without storage writes')
}
