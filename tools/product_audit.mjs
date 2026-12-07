/** D15: targeted semantic and keyboard-readiness audit, not a WCAG certification. */
import assert from 'node:assert/strict'
const interactive=new Set(['button','link','textbox','searchbox','spinbutton','combobox','slider','checkbox','radio','switch','tab','menuitem','menuitemcheckbox','menuitemradio'])
export function inspectAX(nodes){
  return nodes.filter(n=>!n.ignored&&interactive.has(n.role?.value)&&!String(n.name?.value??'').trim()).map(n=>({role:n.role.value,backend:n.backendDOMNodeId??null}))
}
export const inspectDOM=`(()=>{
 const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[hidden],[inert],[aria-hidden="true"]');
 const ids=[...document.querySelectorAll('[id]')].map(e=>e.id).filter(Boolean),seen=new Set(),duplicates=new Set();
 for(const id of ids){if(seen.has(id))duplicates.add(id);seen.add(id)}
 const labels=[...document.querySelectorAll('label[for]')].filter(visible).filter(e=>!e.control).map(e=>e.htmlFor);
 const refs=[];for(const e of document.querySelectorAll('[aria-labelledby],[aria-describedby]'))if(visible(e))for(const a of ['aria-labelledby','aria-describedby'])for(const id of (e.getAttribute(a)||'').trim().split(/\\s+/).filter(Boolean))if(!seen.has(id))refs.push({attribute:a,id,element:e.id||e.tagName});
 const forms=[...document.querySelectorAll('input:not([type=hidden]),textarea,select')].filter(visible);
 const named=forms.filter(e=>e.labels?.length||e.getAttribute('aria-label')?.trim()||e.getAttribute('aria-labelledby')?.trim()||e.title?.trim()||['button','submit','reset','image'].includes(e.type));
 const root=document.documentElement;
 return {lang:root.lang,theme:root.dataset.oeTheme,duplicateIds:[...duplicates],brokenLabels:labels,brokenReferences:refs,unnamedFormControls:forms.filter(e=>!named.includes(e)).map(e=>e.id||e.tagName),forms:forms.length,visibleH1:[...document.querySelectorAll('h1')].filter(visible).length,visibleMain:[...document.querySelectorAll('main,[role=main]')].filter(visible).length,viewport:root.clientWidth,scroll:root.scrollWidth,rootTitle:!!document.title.trim()};
})()`
export function inspectResult(r,nodes,expected){
 const issues={duplicateIds:r.duplicateIds,brokenLabels:r.brokenLabels,brokenReferences:r.brokenReferences,unnamedFormControls:r.unnamedFormControls,unnamedAX:inspectAX(nodes)};
 const label=expected.lang+'/'+expected.theme+'/'+expected.width+'/'+expected.page;
 assert.equal(r.lang,expected.lang,label);assert.equal(r.theme,expected.theme,label);
 assert.ok(r.rootTitle&&r.visibleMain===1&&r.visibleH1===1&&r.forms>0,label+' missing document landmarks or form controls: '+JSON.stringify(r));
 assert.ok(r.viewport<=expected.width+2&&r.scroll<=r.viewport+2,label+' page overflow: '+JSON.stringify(r));
 assert.ok(nodes.some(n=>!n.ignored&&n.role?.value==='button')&&nodes.some(n=>!n.ignored&&n.role?.value==='link'),label+' empty AX tree');
 assert.ok(Object.values(issues).every(a=>a.length===0),label+' semantic audit: '+JSON.stringify(issues));
 return true;
}
const click=(cdp,s)=>cdp.eval(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(!e)throw Error('Missing audit target');e.click();return true})()`)
const select=(cdp,id,value)=>cdp.eval(`(()=>{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)
export async function auditProduct({cdp,viewport,language,until,pass,delay}){
 await cdp.send('Accessibility.enable');
 await language('en');await viewport(1440);
 const previous=await cdp.eval(`({theme:document.getElementById('oe-theme-select').value})`);
 let count=0;
 await click(cdp,'[data-oe-view="all"]');await until(()=>cdp.eval(`document.querySelector('.oe-workspace').dataset.oeViewMode==='all'`),'all-labs audit');
 await until(()=>cdp.eval(`!!document.querySelector('.oe-academy')`),'Academy loaded for semantic audit');
 for(const theme of ['dark','light']){
  await select(cdp,'oe-theme-select',theme);await until(()=>cdp.eval(`document.documentElement.dataset.oeTheme===${JSON.stringify(theme)}`),'audit theme');
  for(const lang of ['en','tr','de']){
   await language(lang);
   for(const width of [320,390,768,1440]){await viewport(width);await delay(100);inspectResult(await cdp.eval(inspectDOM),(await cdp.send('Accessibility.getFullAXTree')).nodes,{lang,theme,width,page:'all'});count++}
  }
 }
 await viewport(1280);await language('en');await select(cdp,'oe-theme-select',previous.theme);
 await cdp.send('Accessibility.disable');assert.equal(count,24);pass('D15 semantic accessibility audit: 24 language/theme/viewport combinations; named controls, labels, unique IDs, ARIA references and landmarks');
}
