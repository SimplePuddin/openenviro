/** PR26 additive tests. Never use a real user profile or replace scientific assertions. */
import assert from 'node:assert/strict'
export const PR26_BROWSER_CHECK_COUNT=3
export async function verifyCityForm({cdp,viewport,language,setInput,until,pass,delay}){
 await language('en');await viewport(1280)
 const before=await cdp.eval(`(()=>({active:document.querySelector('.oe-library-active strong').textContent,rate:document.getElementById('city-baseWasteRate').value,year:document.getElementById('city-designYear').value,library:localStorage.getItem('openenviro.city-scenarios.v1')}))()`)
 const inspect=()=>cdp.eval(`(()=>{const groups=[...document.querySelectorAll('[data-oe-city-field-group]')];const fields=[...document.querySelectorAll('#city-scenario > form [data-oe-parameter-field]')];return {groups:groups.map(g=>[g.dataset.oeCityFieldGroup,g.querySelectorAll('input').length,!!g.querySelector('legend')]),fields:fields.map(f=>{const input=f.querySelector('input');return {id:input.id,source:f.dataset.oeFieldState,described:input.getAttribute('aria-describedby').split(/\\s+/).every(id=>!!document.getElementById(id)?.textContent.trim()),label:!!f.querySelector('label[for="'+input.id+'"]'),unit:!!f.querySelector('.oe-parameter-unit') }})}})()`)
 const result=await inspect()
 assert.deepEqual(result.groups,[['identity',3,true],['population',6,true],['waste',6,true]])
 assert.equal(result.fields.length,15);assert.equal(new Set(result.fields.map(f=>f.id)).size,15)
 assert.ok(result.fields.every(f=>f.described&&f.label));assert.equal(result.fields.filter(f=>f.unit&&f.source==='synthetic').length,12)
 assert.equal(await cdp.eval(`document.querySelector('[data-oe-city-draft-status]').dataset.oeCityDraftStatus`),'applied')
 pass('PR26 city fields are grouped with accessible localized labels, help, units and actual source declarations')
 const state=id=>cdp.eval(`document.querySelector('[data-oe-parameter-field="'+${JSON.stringify(id)}+'"]').dataset.oeFieldState`)
 await setInput('city-baseWasteRate','');await until(async()=>await state('city-baseWasteRate')==='missing','required city input')
 await cdp.eval(`document.querySelector('#city-scenario > form button[type="submit"]').click();true`)
 await until(()=>cdp.eval(`!!document.querySelector('#city-scenario > .error-message[role="alert"]')`),'invalid apply rejected')
 assert.equal(await cdp.eval(`document.querySelector('.oe-library-active strong').textContent`),before.active)
 await setInput('city-baseWasteRate','1.25');await until(async()=>await state('city-baseWasteRate')==='draft','pending source change')
 await setInput('city-designYear','1900');await until(()=>cdp.eval(`document.querySelector('[data-oe-city-schedule-issue]')?.dataset.oeCityScheduleIssue==='order'`),'cross-field year validation')
 assert.equal(await cdp.eval(`document.querySelector('[data-oe-city-draft-status]').dataset.oeCityDraftStatus`),'draft')
 await cdp.eval(`document.querySelector('#city-scenario > form .lab-actions button[type="button"]').click();true`)
 await until(async()=>await state('city-baseWasteRate')==='synthetic','discard restores active source')
 const after=await cdp.eval(`(()=>({active:document.querySelector('.oe-library-active strong').textContent,rate:document.getElementById('city-baseWasteRate').value,year:document.getElementById('city-designYear').value,library:localStorage.getItem('openenviro.city-scenarios.v1')}))()`)
 assert.deepEqual(after,before);assert.equal(await cdp.eval(`!!document.querySelector('[data-oe-city-schedule-issue]')`),false)
 pass('PR26 missing values, invalid chronology and draft changes do not mutate the applied city; discard restores declarations')
 assert.equal(await cdp.eval(`document.querySelector('[data-oe-city-history]').open||document.querySelector('[data-oe-waste-history]').open`),false)
 for(const lang of ['en','tr','de']){
  await language(lang)
  for(const width of [320,1280]){
   await viewport(width);await delay(60)
   const rows=await cdp.eval(`(()=>{const grids=[...document.querySelectorAll('#city-scenario > form .oe-parameter-grid')];return grids.map(g=>({cols:getComputedStyle(g).gridTemplateColumns.split(' ').length,overflow:g.scrollWidth>g.clientWidth+2}))})()`)
   assert.ok(rows.every(g=>g.cols===(width===320?1:2)&&!g.overflow),lang+'/'+width+': '+JSON.stringify(rows))
   assert.ok((await inspect()).fields.every(f=>f.described&&f.label))
  }
 }
 await cdp.eval(`document.querySelector('[data-oe-city-history] summary').click();document.querySelector('[data-oe-waste-history] summary').click();true`)
 assert.equal(await cdp.eval(`document.querySelector('[data-oe-city-history]').open&&document.querySelector('[data-oe-waste-history]').open`),true)
 await cdp.eval(`document.querySelector('[data-oe-city-history] summary').click();document.querySelector('[data-oe-waste-history] summary').click();true`)
 await language('en');await viewport(1280)
 pass('PR26 city forms reflow in three languages; historical actions require explicit disclosure')
}
