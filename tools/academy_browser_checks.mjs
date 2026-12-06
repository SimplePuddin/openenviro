/** D08-D09: production Academy interaction and persisted progress in a disposable audit profile. */
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
const key='openenviro.academy-progress.v1', cityKey='openenviro.city-scenarios.v1', lit=JSON.stringify
export async function verifyAcademy({cdp,viewport,language,setInput,until,pass,delay,profile}){
  const act=action=>cdp.eval(`(()=>{const b=document.querySelector('[data-oe-ac-action=${lit(action)}]');if(!b||b.disabled)throw Error('Unavailable Academy action: '+${lit(action)});b.click();return true})()`)
  const choose=async id=>{await cdp.eval(`(()=>{const b=document.querySelector('[data-oe-ac-mission=${lit(id)}]');if(!b)throw Error('Mission not visible');b.click();return true})()`);await until(()=>cdp.eval(`document.querySelector('[data-oe-ac-active]')?.dataset.oeAcActive===${lit(id)}`),'mission '+id)}
  const select=async(id,value)=>{await cdp.eval(`(()=>{const s=document.getElementById(${lit(id)});s.value=${lit(value)};s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);await until(()=>cdp.eval(`document.getElementById(${lit(id)}).value===${lit(value)}`),'select '+id)}
  const store=()=>cdp.eval(`JSON.parse(localStorage.getItem(${lit(key)})||'{"attempts":[]}')`)
  const count=n=>until(async()=>{const data=await store();return data.attempts.length===n?data:false},'Academy attempt count '+n)
  const ids=()=>cdp.eval(`Array.from(document.querySelectorAll('[data-oe-ac-mission]'),x=>x.dataset.oeAcMission)`)
  const city=await cdp.eval(`localStorage.getItem(${lit(cityKey)})`)
  await language('en');await viewport(1440)
  await until(async()=>(await ids()).length===6,'six Academy missions')
  assert.equal((await store()).attempts.length,0,'Academy audit requires fresh progress')
  await select('oe-ac-filter','new');assert.equal((await ids()).length,6)
  await select('oe-ac-filter','completed');await until(async()=>(await ids()).length===0,'empty completion filter')
  assert.equal(await cdp.eval(`document.querySelector('[data-oe-ac-active]').dataset.oeAcActive`),'save-the-city')
  await act('clear');await setInput('oe-ac-query','landfill architect');await until(async()=>JSON.stringify(await ids())===JSON.stringify(['landfill-architect']),'canonical mission search')
  await language('tr');await setInput('oe-ac-query','zz-no-match');await until(async()=>(await ids()).length===0,'empty localized search')
  await act('clear');await until(async()=>(await ids()).length===6,'clear filters');await language('en');pass('Six-mission catalog search, progress filters and non-destructive empty results')
  const decision='oe-ac-recyclingPercent'
  const state=()=>cdp.eval(`(()=>{const s=document.getElementById(${lit(decision)}),p=s.closest('.oe-ac-precision');return {value:Number(s.value),min:Number(s.min),max:Number(s.max),step:Number(s.step),down:p.querySelector('[data-oe-ac-step="down"]').disabled,up:p.querySelector('[data-oe-ac-step="up"]').disabled,labels:[...p.querySelectorAll('button')].every(b=>!!b.getAttribute('aria-label'))}})()`)
  const start=await state();assert.equal(start.value,start.min);assert.ok(start.down&&start.labels)
  const step=dir=>cdp.eval(`document.getElementById(${lit(decision)}).closest('.oe-ac-precision').querySelector('[data-oe-ac-step=${lit(dir)}]').click();true`)
  await step('up');await until(async()=>(await state()).value===start.value+start.step,'exact step up')
  await act('next');await until(()=>cdp.eval(`document.querySelector('[data-oe-ac-active]').dataset.oeAcActive==='optimize-the-fleet'`),'next mission')
  await act('previous');await until(async()=>(await state()).value===start.value+start.step,'preserved draft after return')
  await step('down');await until(async()=>(await state()).down,'lower step bound')
  await act('hint');await act('restart');await until(async()=>(await state()).value===start.value,'restart restores original decision')
  assert.equal((await store()).attempts.length,0);pass('Exact bounded step controls, preserved mission drafts and practice without writes')
  await until(()=>cdp.eval(`!!document.querySelector('.oe-ac-score.oe-ac-fail')`),'default training mission not completed')
  await act('submit');const first=await count(1);assert.equal(first.attempts[0].missionId,'save-the-city');assert.equal(first.attempts[0].decisions.recyclingPercent,start.value)
  await select('oe-ac-filter','practice');await until(async()=>JSON.stringify(await ids())===JSON.stringify(['save-the-city']),'attempted mission filter')
  await act('clear');for(let i=0;i<3;i++){await act('hint');await delay(120)}
  await until(()=>cdp.eval(`!!document.querySelector('[data-oe-ac-action="example"]')`),'verified worked example');await act('example')
  await until(()=>cdp.eval(`!!document.querySelector('.oe-ac-score.oe-ac-pass')`),'worked example passes mandatory objectives')
  await act('submit');const second=await count(2);assert.equal(second.attempts[1].hintLevel,3);assert.deepEqual(second.attempts[0],first.attempts[0])
  await select('oe-ac-filter','completed');await until(async()=>JSON.stringify(await ids())===JSON.stringify(['save-the-city']),'completed mission filter')
  await act('clear');pass('Real failed and completed training attempts, worked example and derived completion status')
  await select('oe-ac-history-outcome','completed');await until(()=>cdp.eval(`document.querySelectorAll('[data-oe-ac-attempt]').length===1&&document.querySelector('[data-oe-ac-attempt]').dataset.oeAcAttempt==='2'`),'completed history filter')
  await select('oe-ac-history-outcome','incomplete');await until(()=>cdp.eval(`document.querySelectorAll('[data-oe-ac-attempt]').length===1&&document.querySelector('[data-oe-ac-attempt]').dataset.oeAcAttempt==='1'`),'incomplete history filter')
  await select('oe-ac-history-mission','optimize-the-fleet');await until(()=>cdp.eval(`document.querySelectorAll('[data-oe-ac-attempt]').length===0`),'mission history empty state')
  await select('oe-ac-history-mission','all');await select('oe-ac-history-outcome','all');await until(()=>cdp.eval(`document.querySelectorAll('[data-oe-ac-attempt]').length===2`),'both attempts visible');pass('History mission and outcome filtering with original attempt identities')
  const downloads=join(profile,'oe-academy-downloads');await mkdir(downloads,{recursive:true})
  try{await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads})}catch{await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloads})}
  await act('backup');const backupFile=join(downloads,'openenviro-academy-progress.json')
  const backup=await until(async()=>{const b=JSON.parse(await readFile(backupFile,'utf8'));return b.attempts?.length===2?b:false},'actual Academy JSON download');assert.deepEqual(backup,second)
  await act('reset-request');assert.deepEqual(await store(),second);await act('reset-confirm');await count(0)
  await cdp.send('DOM.enable');const tree=await cdp.send('DOM.getDocument');const input=await cdp.send('DOM.querySelector',{nodeId:tree.root.nodeId,selector:'#oe-ac-backup'});assert.ok(input.nodeId)
  await cdp.send('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[backupFile]});await until(()=>cdp.eval(`!!document.querySelector('[data-oe-ac-action="restore"]')`),'backup validation and confirmation')
  assert.equal((await store()).attempts.length,0);await act('restore');assert.deepEqual(await count(2),second)
  assert.equal(await cdp.eval(`localStorage.getItem(${lit(cityKey)})`),city);pass('Actual Academy backup download, confirmed reset and restore; city library unchanged')
  // Test only a simulated cross-tab notification, without writing any private user data.
  await cdp.eval(`window.dispatchEvent(new StorageEvent('storage',{key:${lit(key)},oldValue:localStorage.getItem(${lit(key)}),newValue:localStorage.getItem(${lit(key)})}));true`)
  await until(()=>cdp.eval(`document.querySelector('[data-oe-ac-action="submit"]').disabled&&document.querySelector('#oe-ac-backup').disabled`),'stale Academy state locks writes')
  await act('reload');await until(()=>cdp.eval(`!document.querySelector('[data-oe-ac-action="submit"]').disabled`),'explicit Academy refresh');assert.deepEqual(await store(),second);pass('Stale progress cannot be overwritten until refreshed')
  for(const theme of ['dark','light']){await select('oe-theme-select',theme);await until(()=>cdp.eval(`document.documentElement.dataset.oeTheme===${lit(theme)}`),'theme '+theme);for(const lang of ['en','tr','de']){await language(lang);for(const width of [320,390,768,1440]){await viewport(width);await delay(60);const m=await cdp.eval(`(()=>{const e=document.documentElement;return {width:e.clientWidth,scroll:e.scrollWidth,controls:[...document.querySelectorAll('.oe-ac-filter-bar,.oe-ac-active-strip,.oe-ac-precision')].map(x=>({width:x.clientWidth,scroll:x.scrollWidth})),targets:[...document.querySelectorAll('[data-oe-ac-step]')].map(b=>({w:b.getBoundingClientRect().width,h:b.getBoundingClientRect().height}))}})()`);assert.ok(m.scroll<=m.width+2&&m.controls.every(x=>x.scroll<=x.width+2)&&m.targets.every(x=>x.w>=43&&x.h>=43),theme+'/'+lang+'/'+width+': '+JSON.stringify(m))}}}
  pass('Academy fits twenty-four theme, language and viewport combinations with 44px precision controls')
  // Readability, not just no page overflow: actual table values remain whole and scroll inside their own region.
  await viewport(390);await language('tr');await delay(80)
  const tables=await cdp.eval(`(()=>{const t=[...document.querySelectorAll('#waste-characterization .allocation-table-wrapper')].filter(x=>x.getClientRects().length).map(w=>({width:w.clientWidth,scroll:w.scrollWidth,wide:!!w.querySelector('tr > :nth-child(4)'),cells:[...w.querySelectorAll('td:not(:first-child)')].every(c=>getComputedStyle(c).whiteSpace==='nowrap')}));return {tables:t,viewport:document.documentElement.clientWidth,document:document.documentElement.scrollWidth}})()`)
  assert.ok(tables.tables.some(x=>x.wide&&x.scroll>x.width+10),JSON.stringify(tables));assert.ok(tables.tables.every(x=>x.cells)&&tables.document<=tables.viewport+2,JSON.stringify(tables))
  pass('Mobile engineering data tables preserve complete numeric values and scroll within their own regions')
  const output=process.env.OPENENVIRO_DESIGN_SCREENSHOTS
  if(output){const dir=resolve(output);await mkdir(dir,{recursive:true});for(const [lang,width,id,file] of [['en',1440,'oe-ac-catalog','academy-catalog-en.png'],['tr',390,'oe-ac-mission','academy-mission-tr.png'],['de',1440,'oe-ac-profile','academy-progress-de.png'],['tr',390,'waste-characterization','engineering-table-tr.png']]){await language(lang);await viewport(width);await cdp.eval(`document.getElementById(${lit(id)}).scrollIntoView({block:'start',behavior:'instant'});true`);await delay(180);const image=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(dir,file),Buffer.from(image.data,'base64'))}}
  await language('en');await viewport(1280)
}
export async function verifyAcademyOffline({cdp,until,pass}){
  await until(()=>cdp.eval(`(()=>{const s=JSON.parse(localStorage.getItem(${lit(key)})||'null');return s?.attempts.length===2&&s.attempts[1].hintLevel===3&&document.querySelectorAll('[data-oe-ac-attempt]').length===2&&document.querySelectorAll('[data-oe-ac-mission]').length===6})()`),'Academy progress and controls after offline reload')
  assert.equal(await cdp.eval(`document.querySelector('[data-oe-ac-mission="save-the-city"] .oe-ac-status').dataset.state`),'completed')
  pass('Two Academy attempts, completion status and six missions restored offline')
}
