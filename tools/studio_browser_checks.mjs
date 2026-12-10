/** D06-D08 production scenario lifecycle and report acceptance. Only the fresh audit profile is used. */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,readdir,readFile,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
const libraryKey='openenviro.city-scenarios.v1'
const literal=JSON.stringify
export async function verifyStudio({cdp,viewport,language,setInput,until,pass,delay,profile}){
  await language('en');await viewport(1440)
  const store=()=>cdp.eval(`JSON.parse(localStorage.getItem(${literal(libraryKey)})||'{"schemaVersion":1,"records":[]}')`)
  const click=action=>cdp.eval(`(()=>{const b=document.querySelector('[data-oe-library-action=${literal(action)}]');if(!b||b.disabled)throw Error('Unavailable library action: '+${literal(action)});b.click();return true})()`)
  const selectRecord=id=>cdp.eval(`(()=>{const b=[...document.querySelectorAll('[data-oe-library-record]')].find(x=>x.dataset.oeLibraryRecord===${literal(id)});if(!b)throw Error('Record is not visible');b.click();return true})()`)
  const select=async(id,value)=>{await cdp.eval(`(()=>{const e=document.getElementById(${literal(id)});if(!e)throw Error('Missing select');e.value=${literal(value)};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);await until(()=>cdp.eval(`document.getElementById(${literal(id)})?.value===${literal(value)}`),'select '+id)}
  const waitCount=n=>until(async()=>{const s=await store();return s.records.length===n?s:false},'library count '+n)
  const getActive=()=>cdp.eval(`document.querySelector('.oe-library-active strong')?.textContent`)
  const q=async text=>{await setInput('oe-library-query',text);await until(()=>cdp.eval(`document.getElementById('oe-library-query')?.value===${literal(text)}`),'library query')}
  const ids=()=>cdp.eval(`Array.from(document.querySelectorAll('[data-oe-library-record]'),e=>e.dataset.oeLibraryRecord)`)
  assert.equal((await store()).records.length,0,'Scenario QA requires an empty disposable browser profile')
  await until(()=>cdp.eval(`document.querySelector('[data-oe-comparison-runtime]')?.dataset.oeComparisonRuntime==='idle'`),'idle comparison on empty library');
  const labels=await cdp.eval(`(()=>{const a=document.getElementById('oe-city-scenario-name'),b=document.getElementById('city-name');return {a:document.querySelectorAll('#oe-city-scenario-name').length,b:document.querySelectorAll('#city-name').length,cityLabel:document.querySelector('label[for="oe-city-scenario-name"]')?.control===a,populationLabel:document.querySelector('label[for="city-name"]')?.control===b}})()`)
  assert.deepEqual(labels,{a:1,b:1,cityLabel:true,populationLabel:true});pass('Scenario name and population city fields have separate accessible labels')
  await setInput('oe-library-label','İstanbul QA A');await click('save');const initial=(await waitCount(1)).records[0]
  await until(()=>cdp.eval(`document.querySelector('[data-oe-comparison-runtime]')?.dataset.oeComparisonRuntime==='idle'&&document.querySelectorAll('[data-oe-comparison-row]').length===0`),'one scenario retains idle comparison');
  const baselineActive=await getActive()
  const originalRate=String(initial.scenario.projection.recyclingFraction*100)
  const nextRate=initial.scenario.projection.recyclingFraction===0.45?'25':'45'
  await setInput('city-recycling',nextRate)
  await until(()=>cdp.eval(`document.querySelector('[data-oe-library-action="save"]').disabled`),'unapplied edits disable save')
  assert.equal((await store()).records[0].scenario.projection.recyclingFraction,initial.scenario.projection.recyclingFraction)
  await cdp.eval(`document.querySelector('#city-scenario > form button[type="submit"]').click();true`)
  await until(()=>cdp.eval(`!document.querySelector('[data-oe-library-action="save"]').disabled`),'valid city scenario applied')
  await setInput('oe-library-label','Berlin QA B');await click('save');const both=(await waitCount(2)).records
  const alternative=both.find(r=>r.id!==initial.id);assert.ok(alternative);assert.notEqual(alternative.scenario.projection.recyclingFraction,initial.scenario.projection.recyclingFraction)
  assert.equal(await getActive(),baselineActive);pass('Applied-only scenario save and two distinct engineering snapshots')
  await selectRecord(initial.id);await language('tr');await q('istanbul');await until(async()=>JSON.stringify(await ids())===JSON.stringify([initial.id]),'accent-insensitive library search')
  await q('berlin');await until(async()=>JSON.stringify(await ids())===JSON.stringify([alternative.id]),'different matching record')
  assert.equal(await cdp.eval(`!!document.querySelector('[data-oe-library-selected]')`),false,'Hidden selection must not retarget')
  assert.equal(await cdp.eval(`!!document.querySelector('[data-oe-library-action="delete"]')`),false)
  await q('zzz-no-matching-record');await until(async()=>(await ids()).length===0,'empty search state')
  await click('clear');await until(async()=>(await ids()).length===2,'clear library search')
  await select('oe-library-sort','name');assert.deepEqual(await ids(),[alternative.id,initial.id])
  await language('en');await selectRecord(initial.id);await setInput('oe-library-rename','İstanbul QA renamed');await click('rename')
  const renamed=await until(async()=>{const a=(await store()).records.find(r=>r.id===initial.id);return a?.label==='İstanbul QA renamed'?a:false},'rename stored record')
  assert.deepEqual(renamed.scenario,initial.scenario);assert.equal(renamed.createdAt,initial.createdAt);assert.equal(renamed.id,initial.id)
  assert.equal((await store()).records.find(r=>r.id===alternative.id).scenario.projection.recyclingFraction,alternative.scenario.projection.recyclingFraction)
  pass('Localized library search, safe visible selection, sorting and label-only rename')
  await select('oe-compare-a',initial.id);await select('oe-compare-b',alternative.id)
  await until(()=>cdp.eval(`document.querySelectorAll('[data-oe-comparison-row]').length>=16`),'complete numeric scenario comparison')
  await until(()=>cdp.eval(`document.querySelector('[data-oe-comparison-runtime]')?.dataset.oeComparisonRuntime==='ready'`),'deferred comparison ready');
  assert.equal(await getActive(),baselineActive);pass('PR27B comparison runtime waits for a valid pair and preserves the active scenario');
  const all=await cdp.eval(`document.querySelectorAll('[data-oe-comparison-row]').length`)
  await select('oe-compare-filter','changed');await until(()=>cdp.eval(`(()=>{const n=document.querySelectorAll('[data-oe-comparison-row]').length;return n>0&&n<${all}})()`),'changed metric filter')
  await select('oe-compare-filter','unavailable');await until(()=>cdp.eval(`document.querySelectorAll('[data-oe-comparison-row]').length<${all}`),'unavailable metric filter')
  const downloads=join(profile,'oe-studio-downloads');await mkdir(downloads,{recursive:true})
  try{await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads})}catch{await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads})}
  await cdp.eval(`document.querySelector('[data-oe-comparison-export]').click();true`)
  const csv=await until(async()=>{const b=await readFile(join(downloads,'openenviro-scenario-comparison.csv'),'utf8');return b.endsWith('\r\n')?b:false},'actual comparison CSV download')
  assert.ok(csv.startsWith('\uFEFF"metric_key",'));assert.equal(csv.split('\r\n').length,all+2);assert.ok(csv.includes(initial.id)&&csv.includes(alternative.id)&&csv.includes('"totalLandfill"'));assert.ok(csv.includes('"pp"'))
  await select('oe-compare-filter','all');assert.equal(await cdp.eval(`document.querySelectorAll('[data-oe-comparison-row]').length`),all)
  assert.equal(await cdp.eval(`document.getElementById('city-recycling').value`),nextRate)
  pass('Comparison filters and complete real CSV export preserve applied engineering inputs')
  await selectRecord(initial.id);await click('load');await until(()=>cdp.eval(`Math.abs(Number(document.getElementById('city-recycling').value)-Number(${literal(originalRate)}))<1e-8`),'load saved inputs')
  assert.equal(await getActive(),baselineActive)
  await click('duplicate');const three=await waitCount(3);const duplicate=three.records.find(r=>![initial.id,alternative.id].includes(r.id));assert.deepEqual(duplicate.scenario,initial.scenario)
  await click('backup');const backupFile=join(downloads,'openenviro-scenario-library.json')
  const backup=await until(async()=>{const b=JSON.parse(await readFile(backupFile,'utf8'));return b.records?.length===3?b:false},'actual library JSON backup')
  assert.deepEqual(backup,three)
  await cdp.send('DOM.enable');const tree=await cdp.send('DOM.getDocument');const input=await cdp.send('DOM.querySelector',{nodeId:tree.root.nodeId,selector:'#oe-library-import'});assert.ok(input.nodeId)
  await cdp.send('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[backupFile]})
  const six=await waitCount(6);assert.deepEqual(six.records.slice(0,3),three.records);assert.equal(new Set(six.records.map(r=>r.id)).size,6)
  assert.deepEqual(six.records.slice(3).map(r=>r.scenario),three.records.map(r=>r.scenario))
  pass('Load, duplicate, actual backup download and file import preserve original records')
  // Simulate a storage notification from another tab; the underlying transactional write guard remains in core.
  await cdp.eval(`(()=>{const key=${literal(libraryKey)},oldValue=localStorage.getItem(key),s=JSON.parse(oldValue);s.records[0].label='External QA label';const newValue=JSON.stringify(s);localStorage.setItem(key,newValue);window.dispatchEvent(new StorageEvent('storage',{key,oldValue,newValue}));return true})()`)
  await until(()=>cdp.eval(`!!document.querySelector('[data-oe-library-stale]')&&document.querySelector('[data-oe-library-action="save"]').disabled&&document.querySelector('#oe-library-import').disabled`),'stale notification locks mutations')
  await click('refresh');await until(()=>cdp.eval(`!document.querySelector('[data-oe-library-stale]')&&[...document.querySelectorAll('[data-oe-library-record]')].some(e=>e.textContent.includes('External QA label'))`),'refresh external update')
  pass('Storage-change notification blocks stale edits until explicit refresh')
  assert.equal(await cdp.eval(`!!document.getElementById('oe-report-detail')`),false,'Report tool must not mount at startup');
  await select('oe-export-source','saved:'+alternative.id);
  await cdp.eval(`document.getElementById('oe-report-entry').open=true;true`);
  await until(()=>cdp.eval(`!!document.getElementById('oe-report-detail')`),'report tool loaded on demand');
  pass('PR26 repair: advanced report studio loads only on opening its disclosure');
  await select('oe-report-detail','full')
  await cdp.eval(`document.querySelector('[data-oe-report-action="preview"]').click();true`)
  const preview=await until(()=>cdp.eval(`(()=>{const f=document.querySelector('#oe-report-preview iframe');return f?.srcdoc?.length>1000?{html:f.srcdoc,sandbox:f.getAttribute('sandbox'),referrer:f.referrerPolicy}:false})()`),'sandboxed technical report preview')
  assert.equal(preview.sandbox,'');assert.equal(preview.referrer,'no-referrer');assert.ok(preview.html.includes('Berlin QA B'))
  await cdp.eval(`document.querySelector('[data-oe-report-action="download"]').click();true`)
  const report=await until(async()=>{const names=(await readdir(downloads)).filter(n=>n.endsWith('.html'));if(names.length!==1)return false;const b=await readFile(join(downloads,names[0]),'utf8');return b===preview.html?b:false},'standalone report identical to preview')
  assert.equal(createHash('sha256').update(report).digest('hex'),createHash('sha256').update(preview.html).digest('hex'))
  await cdp.eval(`document.querySelector('[data-oe-report-action="preview"]').click();true`)
  await until(()=>cdp.eval(`document.getElementById('oe-report-preview').hidden&&!document.querySelector('#oe-report-preview iframe')`),'close report preview')
  await cdp.eval(`document.getElementById('oe-report-entry').open=false;true`);
  await until(()=>cdp.eval(`!document.getElementById('oe-report-entry').open&&document.getElementById('oe-report-detail')?.value==='full'`),'report selection retained while closed');
  await cdp.eval(`document.getElementById('oe-report-entry').open=true;true`);
  assert.equal(await cdp.eval(`document.getElementById('oe-report-detail').value`),'full');
  await select('oe-export-source','active');pass('Selected report source, sandboxed full preview and byte-identical HTML download')
  // Localized visible toolbars with actual populated scenario cards and comparison rows.
  for(const theme of ['dark','light']){await select('oe-theme-select',theme);await until(()=>cdp.eval(`document.documentElement.dataset.oeTheme===${literal(theme)}`),'studio theme '+theme);for(const lang of ['en','tr','de']){await language(lang);for(const width of [320,390,768,1440]){await viewport(width);await delay(90);const m=await cdp.eval(`(()=>{const e=document.documentElement;return {width:e.clientWidth,scroll:e.scrollWidth,controls:[...document.querySelectorAll('.oe-studio-toolbar,.oe-studio-rename')].map(x=>({width:x.clientWidth,scroll:x.scrollWidth}))}})()`);assert.ok(m.scroll<=m.width+2&&m.controls.every(x=>x.scroll<=x.width+2),theme+'/'+lang+'/'+width+': '+JSON.stringify(m))}}}
  const output=process.env.OPENENVIRO_DESIGN_SCREENSHOTS
  if(output){const dir=resolve(output);await mkdir(dir,{recursive:true});for(const [lang,width,id,name] of [['en',1440,'scenario-manager','studio-library-en.png'],['tr',390,'scenario-manager','studio-library-tr-mobile.png'],['de',1440,'scenario-comparison','studio-comparison-de.png'],['en',1440,'oe-report-studio','studio-report-en.png']]){await language(lang);await viewport(width);await cdp.eval(`document.getElementById(${literal(id)}).scrollIntoView({block:'start'});true`);await delay(180);const image=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(dir,name),Buffer.from(image.data,'base64'))}}
  await language('en');await viewport(1280);pass('Populated scenario workspace fits twenty-four theme, language and viewport combinations')
}
export async function verifyStudioOffline({cdp,until,pass}){
  await until(()=>cdp.eval(`(()=>{const s=JSON.parse(localStorage.getItem(${literal(libraryKey)})||'null');return s?.records.length===6&&s.records[0].label==='External QA label'&&document.querySelectorAll('[data-oe-library-record]').length===6})()`),'saved scenario library restored after offline reload')
  assert.equal(await cdp.eval(`!!document.querySelector('#oe-library-query')`),true)
  pass('All six saved scenarios and library controls remain available after offline reload')
  assert.equal(await cdp.eval('navigator.onLine'),false);
  await until(()=>cdp.eval(`document.querySelector('[data-oe-comparison-runtime]')?.dataset.oeComparisonRuntime==='ready'&&document.querySelectorAll('[data-oe-comparison-row]').length>=16`),'offline deferred comparison ready');
  pass('PR27B cached deferred comparison recalculates saved scenarios after offline reload');
  assert.equal(await cdp.eval(`!!document.getElementById('oe-report-detail')`),false,'Offline reload must not eagerly mount report');
  await cdp.eval(`document.getElementById('oe-report-entry').open=true;true`);
  await until(()=>cdp.eval(`!!document.getElementById('oe-report-detail')`),'offline first load of report studio');
  await cdp.eval(`document.querySelector('[data-oe-report-action="preview"]').click();true`);
  await until(()=>cdp.eval(`(document.querySelector('#oe-report-preview iframe')?.srcdoc?.length??0)>1000`),'offline real report generation');
  await cdp.eval(`document.getElementById('oe-report-entry').open=false;true`);
  pass('PR26 repair: first offline disclosure can generate an actual local engineering report');
}
