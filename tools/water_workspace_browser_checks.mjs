/** PR12 actual water UI, transparent source selection and complete guarded V6 application. */
import {selectWorkspaceFile} from './workspace_file_transport.mjs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {encodeWaterArchive,inspectWaterArchive,WATER_ARCHIVE_SCOPE} from '../packages/core/src/waterArchive.ts'
import {replayWaterProject,syntheticWaterSettings} from '../packages/core/src/waterProject.ts'
import {decodeProjectZip,encodeProjectZip,projectJsonBytes,readProjectJson,PROJECT_ARCHIVE_MAX_BYTES} from '../packages/core/src/projectArchiveFormat.ts'
import {waterExample,waterBenchmark,waterPhaseExample} from './projects/water_vectors.mjs'
import {rewriteArchivePart} from './project_workspace_browser_checks.mjs'
export const PR12_WATER_ONLINE_CHECK_COUNT=12
export const PR12_WATER_OFFLINE_CHECK_COUNT=3
export const PR12_BROWSER_CHECK_COUNT=PR12_WATER_ONLINE_CHECK_COUNT+PR12_WATER_OFFLINE_CHECK_COUNT
const lit=JSON.stringify,root='[data-oe-engineering-workspace]',lab='#water-lab',filename='openenviro-water.openenviro'
const stages=['hydrology','quality','treatment','source']
const close=(actual,expected,label)=>assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=1e-7+1e-10*Math.max(Math.abs(actual),Math.abs(expected)),label+': '+actual+' != '+expected)
const click=(cdp,s)=>cdp.eval('(()=>{const e=document.querySelector('+lit(s)+');if(!e||e.disabled)throw Error("Unavailable PR12 action "+'+lit(s)+');e.click();return true})()')
const value=(cdp,id)=>cdp.eval('document.getElementById('+lit(id)+')?.value')
const status=cdp=>cdp.eval('document.querySelector("[data-oe-water-live-status]")?.dataset.oeWaterLiveStatus')
const stored=cdp=>cdp.eval('JSON.stringify(Object.fromEntries(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])))')
const mode=cdp=>cdp.eval('document.querySelector("#city-scenario .lab-actions button[aria-pressed=true]")?.textContent.trim()')
const snapshot=cdp=>cdp.eval('(()=>{const controls=s=>[...document.querySelectorAll(s+" :is(input,textarea,select)")].map((e,i)=>[e.hasAttribute("data-oe-chart-year")?"chart-year:"+i+":"+e.closest(".oe-chart-inspector")?.querySelector(".oe-inspector-note")?.textContent:e.id||e.name||e.getAttribute("aria-label")||i,e.type,e.value,e.checked]);return {city:controls("#city-scenario form"),mode:document.querySelector("#city-scenario .lab-actions button[aria-pressed=true]")?.textContent.trim(),name:document.querySelector(".oe-library-active strong")?.textContent,labs:controls(":is(#population-lab,#waste-lab,#waste-characterization,#fleet-lab,#compost-lab,#landfill-lab,#gas-lab,#water-lab)"),provenance:[...document.querySelectorAll("[data-oe-expert-provenance]")].map(e=>[e.dataset.oeExpertProvenance,e.dataset.status]),transport:document.querySelector("[data-oe-transport-mode][aria-pressed=true]")?.dataset.oeTransportMode,landfill:[...document.querySelectorAll("#landfill-lab button[aria-pressed=true]")].map(e=>e.textContent.trim()),economics:document.querySelector("[data-oe-economics-source]")?.dataset.oeEconomicsSource}})()')
const review=cdp=>cdp.eval('(()=>{const p=document.querySelector('+lit(root)+'),r=p?.querySelector("[data-oe-engineering-review]");return {status:r?.dataset.oeWaterReview,id:r?.dataset.projectId,imported:r?.dataset.imported,integrity:p?.querySelector("[data-oe-engineering-integrity]")?.dataset.oeEngineeringIntegrity,error:p?.querySelector("[data-oe-engineering-error]")?.textContent??null,applyDisabled:p?.querySelector("[data-oe-engineering-apply]")?.disabled,revertDisabled:p?.querySelector("[data-oe-engineering-revert]")?.disabled}})()')
async function select(cdp,id,selected){await cdp.eval('(()=>{const e=document.getElementById('+lit(id)+');if(!e||e.disabled)throw Error("Unavailable PR12 select "+'+lit(id)+');e.value='+lit(String(selected))+';e.dispatchEvent(new Event("change",{bubbles:true}));return true})()')}
async function cityMode(cdp,until,selected){await cdp.eval('(()=>{const b=[...document.querySelectorAll("#city-scenario .lab-actions button")].find(e=>e.textContent.trim()==='+lit(selected)+');if(!b)throw Error("Missing city mode");b.click();return true})()');await until(async()=>await mode(cdp)===selected,'water city mode '+selected)}
async function open(cdp,until){if(!await cdp.eval('!!document.querySelector('+lit(root)+')?.getClientRects().length')){if(await cdp.eval('document.querySelector(".oe-workspace").dataset.oeViewMode==="focused"')){await click(cdp,'[data-oe-nav="scenario"]');await until(()=>cdp.eval('!!document.querySelector("#city-scenario")?.getClientRects().length'),'visible city archive entry')}await click(cdp,'[data-oe-engineering-open]')}await until(()=>cdp.eval('document.querySelector('+lit(root)+')?.dataset.oeEngineeringWorkspace==="READY"&&!!document.querySelector('+lit(root)+')?.getClientRects().length'),'water archive dialog')}
async function shut(cdp,until){if(await cdp.eval('!!document.querySelector('+lit(root)+')?.getClientRects().length'))await click(cdp,'[data-oe-engineering-close]');await until(()=>cdp.eval('!document.querySelector('+lit(root)+')?.getClientRects().length'),'water archive closed')}
async function ready(cdp,until,imported=false){return until(async()=>{const r=await review(cdp);return r.status==='READY'&&(!imported||r.integrity==='CHECKED'&&r.imported==='true')?r:false},'water '+(imported?'inspection':'capture')+' ready')}
async function live(cdp,until,expected='READY'){return until(async()=>await status(cdp)===expected,'water live '+expected)}
async function pick(cdp,path){await cdp.send('DOM.enable');const tree=await cdp.send('DOM.getDocument'),found=await cdp.send('DOM.querySelector',{nodeId:tree.root.nodeId,selector:'[data-oe-engineering-import-file]'});assert.ok(found.nodeId);await selectWorkspaceFile(cdp,path,()=>cdp.send('DOM.setFileInputFiles',{nodeId:found.nodeId,files:[path]}))}
async function downloadPath(cdp,dir){await mkdir(dir,{recursive:true});try{await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:dir})}catch{await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir})}}
async function downloaded(cdp,until,dir){await downloadPath(cdp,dir);await click(cdp,'[data-oe-engineering-export]');const bytes=await until(async()=>{const b=await readFile(join(dir,filename));return b.length>22&&b.readUInt32LE(b.length-22)===0x06054b50?b:false},'actual V6 download');return {bytes,path:join(dir,filename),inspection:await verifyWaterArchiveBytes(bytes)}}
async function capture(cdp,until){await open(cdp,until);await click(cdp,'[data-oe-water-capture]');await ready(cdp,until)}
async function confirmed(cdp,choice){return cdp.eval('(()=>{let count=0;const old=window.confirm;try{window.confirm=()=>{count++;return '+choice+'};document.querySelector("[data-oe-engineering-apply]").click();return count}finally{window.confirm=old}})()')}
async function restored(cdp,until,expected){await until(async()=>{assert.deepEqual(await snapshot(cdp),expected,'prior city and rendered water/upstream controls');return true},'exact water project restoration');assert.equal((await review(cdp)).revertDisabled,true)}
async function showWater(cdp,until){await click(cdp,'[data-oe-nav="water"]');await until(()=>cdp.eval('!!document.querySelector("#water-lab")?.getClientRects().length'),'water route');if(await cdp.eval('!!document.querySelector("[data-oe-water-open]")'))await click(cdp,'[data-oe-water-open]');await until(()=>cdp.eval('!!document.querySelector("[data-oe-water-controls]")'),'actual water controls')}
function flat(value,path=''){if(value===null||typeof value!=='object')return [[path,value]];return Object.entries(value).flatMap(([k,v])=>flat(v,path?path+'.'+k:k))}
function settings(d){return {hydrology:d.hydrology,quality:d.quality,treatment:d.treatment,metadata:d.metadata}}
async function scalar(cdp,path,container=lab){return cdp.eval('document.querySelector('+lit(container+' [data-oe-water-total="'+path+'"]')+')?.dataset.value').then(Number)}
async function outputRows(cdp,container,kind){
 const selector=container+' [data-oe-water-'+kind+']',back=container+' [data-oe-water-previous="'+kind+'"]',next=container+' [data-oe-water-next="'+kind+'"]'
 for(let i=0;i<10000&&await cdp.eval('!!document.querySelector('+lit(back)+')&&!document.querySelector('+lit(back)+').disabled');i++)await click(cdp,back)
 const rows=[]
 for(let i=0;i<10000;i++){
  rows.push(...await cdp.eval('[...document.querySelectorAll('+lit(selector)+')].map(e=>({path:e.getAttribute('+lit('data-oe-water-'+kind)+'),value:JSON.parse(e.dataset.value),unit:e.dataset.unit,label:e.querySelector("th")?.textContent,visible:e.querySelector("td")?.textContent,head:!!e.querySelector("th[scope=row]"),markup:e.querySelectorAll("script,img,b,em").length}))'))
  if(!await cdp.eval('!!document.querySelector('+lit(next)+')&&!document.querySelector('+lit(next)+').disabled'))break
  await click(cdp,next)
 }
 return rows
}
function compareRows(rows,expected){
 assert.deepEqual(rows.map(r=>r.path).sort(),Object.keys(expected).sort(),'all canonical rows are reachable once')
 for(const row of rows){assert.deepEqual(row.value,expected[row.path],row.path);assert.ok(row.unit&&row.label&&row.head);assert.equal(row.markup,0,'untrusted data is plain text');assert.notEqual(row.visible,undefined)}
}
async function checkReview(cdp,document,replay){
 await cdp.eval('document.querySelector("[data-oe-engineering-details]").open=true;document.querySelector('+lit(root+' [data-oe-water-input-review]')+').open=true;true')
 compareRows(await outputRows(cdp,root+' [data-oe-water-input-review]','setting'),Object.fromEntries(flat(settings(document))))
 for(const stage of stages){await click(cdp,root+' [data-oe-water-result-stage="'+stage+'"]');compareRows(await outputRows(cdp,root+' [data-oe-water-results]','result'),Object.fromEntries(flat(replay.result[stage],stage)))}
 for(const selector of ['[data-oe-material-results]','[data-oe-transport-results]','[data-oe-operations-results]','[data-oe-engineering-table]'])assert.ok(await cdp.eval('!!document.querySelector('+lit(root+' '+selector)+')'),'prior review retained '+selector)
}
async function screenshot(cdp,name,selector){const dir=process.env.OPENENVIRO_DESIGN_SCREENSHOTS;if(!dir)return;await mkdir(resolve(dir),{recursive:true});await cdp.eval('document.querySelector('+lit(selector)+').scrollIntoView({block:"start",behavior:"instant"});true');const shot=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(resolve(dir),name),Buffer.from(shot.data,'base64'))}
export function independentWaterBenchmarks(d,replay){
 assert.equal(replay.status,'READY');const r=replay.result,h=r.hydrology
 assert.equal(h.rows.length,d.hydrology.periods.length)
 for(const row of h.rows){
  close(row.initialStorageM3+row.precipitationM3+row.externalWaterM3,row.runoffM3+row.actualEvapotranspirationM3+row.drainageM3+row.finalStorageM3,'period water conservation')
  close(row.drainageM3,row.collectedM3+row.leakageM3,'collection partition')
  close(row.balanceErrorM3,0,'water residual')
 }
 if(r.quality)for(const [i,row] of r.quality.rows.entries()){
  const source={ 'hydrology.collected':'collectedM3','hydrology.leakage':'leakageM3','hydrology.drainage':'drainageM3'}[d.quality.source]
  close(row.volumeM3,h.rows[i][source],'selected actual water source')
  for(const [j,c] of row.pollutants.entries())close(c.loadKg,row.volumeM3*d.quality.periods[i].pollutants[j].concentrationMgL/1000,'mg/L times m3 to kg')
 }
 if(r.treatment)for(const [i,row] of r.treatment.rows.entries()){
  close(row.influentVolumeM3,r.quality.rows[i].volumeM3,'treatment uses actual selected quality volume')
  for(const [j,c] of row.pollutants.entries()){assert.equal(c.id,r.quality.rows[i].pollutants[j].id);close(c.influentLoadKg,r.quality.rows[i].pollutants[j].loadKg,'treatment uses actual matching quality load')}
  close(row.influentVolumeM3,row.recoveredVolumeM3+row.concentrateVolumeM3+row.bypassVolumeM3,'all treatment water destinations')
  for(const c of row.pollutants)close(c.influentLoadKg,c.recoveredLoadKg+c.concentrateLoadKg+c.residualLoadKg+c.bypassLoadKg,'all independent pollutant destinations')
 }
}
export async function verifyWaterArchiveBytes(bytes){
 assert.ok(bytes.length<=PROJECT_ARCHIVE_MAX_BYTES);const parts=decodeProjectZip(bytes),manifest=readProjectJson(parts['manifest.json'])
 assert.deepEqual(Object.keys(parts),['manifest.json','project.json','results.json']);assert.equal(manifest.version,6);assert.equal(manifest.scope,WATER_ARCHIVE_SCOPE);assert.equal(manifest.compression,'STORE');assert.equal(manifest.encoding,'UTF-8')
 for(const e of manifest.entries){assert.equal(e.bytes,parts[e.name].length);assert.equal(e.sha256,createHash('sha256').update(parts[e.name]).digest('hex'))}
 const checked=await inspectWaterArchive(bytes);assert.equal(checked.integrity,'CHECKED');assert.equal(checked.resultStatus,'REPRODUCED');if(checked.replay.status==='READY')independentWaterBenchmarks(checked.document,checked.replay);return checked
}
export async function verifyWaterWorkspace({cdp,viewport,language,setInput,until,pass,delay,profile}){
 await language('en');await viewport(1280);const preference=await cdp.eval('({hash:location.hash,view:document.querySelector(".oe-workspace").dataset.oeViewMode,theme:document.getElementById("oe-theme-select").value,storedTheme:localStorage.getItem("openenviro.design.theme.v1")})')
 const initialStorage=await stored(cdp)
 await showWater(cdp,until);await live(cdp,until)
 const original=await snapshot(cdp),originalMode=await mode(cdp),rain='oe-water-hydrology-periods-0-surfaces-0-precipitationMm',month='oe-water-hydrology-periods-0-month'
 close(await scalar(cdp,'collectedM3'),77.4,'synthetic collected');close(await scalar(cdp,'leakageM3'),15.6,'synthetic uncollected');close(await scalar(cdp,'finalStorageM3'),35,'persistent final storage');close(await scalar(cdp,'balanceErrorM3'),0,'water mass residual')
 await click(cdp,'[data-oe-water-recalculate]');await live(cdp,until)
 pass('PR12 lazy water route exposes explicit synthetic inputs and independently checked 60-day water balance; recalculation retains real inputs')

 const oldMonth=await value(cdp,month);await select(cdp,'oe-water-time-step','annual');await live(cdp,until,'INVALID');await select(cdp,'oe-water-time-step','monthly');await live(cdp,until);assert.equal(await value(cdp,month),oldMonth)
 await setInput(rain,'');await live(cdp,until,'MISSING_INPUT');assert.equal(await cdp.eval('document.querySelector("#water-lab [data-oe-water-results]")'),null)
 await setInput(rain,'0');await live(cdp,until);await setInput(rain,'-1');await live(cdp,until,'INVALID');await setInput(rain,'100');await live(cdp,until)
 await click(cdp,'[data-oe-water-add-period]');await live(cdp,until);assert.equal(await cdp.eval('document.querySelector("#oe-water-period").options.length'),3);await select(cdp,'oe-water-period',2);assert.equal(await value(cdp,'oe-water-hydrology-periods-2-month'),'4');await click(cdp,'[data-oe-water-remove-period]');await select(cdp,'oe-water-period',0)
 await click(cdp,'[data-oe-water-add-surface]');await live(cdp,until,'MISSING_INPUT');await click(cdp,'[data-oe-water-demo]');await live(cdp,until)
 await click(cdp,'[data-oe-water-add-pollutant]');await live(cdp,until,'MISSING_INPUT');await click(cdp,'[data-oe-water-demo]');await live(cdp,until)
 pass('PR12 calendar switching preserves dormant months; missing, explicit zero and invalid values differ; real period copying and empty surface/parameter additions update the live model')

 const concentration='oe-water-quality-periods-0-pollutants-0-concentrationMgL'
 await setInput(concentration,'');await live(cdp,until,'MISSING_INPUT');await click(cdp,'#oe-water-treatment-enabled');await click(cdp,'#oe-water-quality-enabled');await live(cdp,until)
 await click(cdp,'#oe-water-quality-enabled');await live(cdp,until,'MISSING_INPUT');assert.equal(await value(cdp,concentration),'');await setInput(concentration,'1000');await click(cdp,'#oe-water-treatment-enabled');await live(cdp,until)
 for(const source of ['hydrology.collected','hydrology.leakage','hydrology.drainage']){await select(cdp,'oe-water-quality-source',source);await live(cdp,until);await click(cdp,lab+' [data-oe-water-result-stage="quality"]');const rows=await outputRows(cdp,lab+' [data-oe-water-results]','result'),volume=rows.find(r=>r.path==='quality.totals.volumeM3');close(volume.value,{'hydrology.collected':77.4,'hydrology.leakage':15.6,'hydrology.drainage':93}[source],'real selected flow')}
 await select(cdp,'oe-water-quality-source','hydrology.collected');await live(cdp,until);await click(cdp,'[data-oe-water-demo]')
 pass('PR12 disabled quality and treatment retain missing drafts; all three selected water streams feed actual concentration-based load calculations without changing upstream waste models')

 await click(cdp,'[data-oe-water-compare]');await setInput(rain,'110');await live(cdp,until)
 await until(()=>cdp.eval('document.querySelector("[data-oe-water-comparison]")?.dataset.oeWaterComparison==="READY"'),'aligned comparison')
 assert.notEqual(await cdp.eval('document.querySelector("[data-oe-water-delta=collectedM3]").textContent'),'0 m³')
 await select(cdp,'oe-water-quality-source','hydrology.leakage');await until(()=>cdp.eval('document.querySelector("[data-oe-water-comparison]")?.dataset.oeWaterComparison==="INCOMPATIBLE"'),'source mismatch blocked')
 await click(cdp,'[data-oe-water-demo]');await live(cdp,until)
 const reportDir=join(profile,'water-reports');await downloadPath(cdp,reportDir);await click(cdp,'[data-oe-water-report]');await click(cdp,'[data-oe-water-csv]')
 const report=await until(async()=>{const s=await readFile(join(reportDir,'openenviro-water-report.html'),'utf8');return s.endsWith('</html>')?s:false},'real HTML water report'),csv=await until(async()=>{const s=await readFile(join(reportDir,'openenviro-water.csv'),'utf8');return s.endsWith('\r\n')?s:false},'real CSV water report')
 assert.ok(report.includes('Content-Security-Policy')&&report.includes("default-src 'none'"));assert.ok(report.includes('kg')&&report.includes('mg/L'));assert.ok(csv.startsWith('\ufeff"field","value","unit"\r\n'));assert.ok(csv.includes('"result.hydrology.rows.0.days","29","day"'));assert.ok(csv.includes('"result.treatment.totals.pollutants.1.residualLoadKg"'))
 pass('PR12 scenario comparison accepts aligned source identities and rejects different flows; actual standalone HTML and full period CSV downloads include water, load and treatment balances')

 await cityMode(cdp,until,'Connected City');const connected=await snapshot(cdp)
 await capture(cdp,until);const captured=await downloaded(cdp,until,join(profile,'water-captured'));assert.deepEqual(settings(captured.inspection.document),syntheticWaterSettings());assert.deepEqual(await snapshot(cdp),connected);assert.equal(await stored(cdp),initialStorage)
 pass('PR12 current city, every previous model group and real water controls are captured into a deterministic bounded V6 archive without altering inputs or saved records')

 const document=waterExample();document.material.transport.operations.engineering.project.title='PR12 İstanbul München water';document.hydrology.periods[0].surfaces[0].precipitationMm=125.25;document.quality.periods[0].pollutants[0].concentrationMgL=1234.56789;document.treatment.periods[0].capacityM3PerDay=.75;document.metadata.climate.note='Declared <script>unsafe()</script> İstanbul & München';const replay=replayWaterProject(document);independentWaterBenchmarks(document,replay)
 const fixture=join(profile,'water-import.openenviro'),bytes=await encodeWaterArchive(document);await writeFile(fixture,bytes);await pick(cdp,fixture);await ready(cdp,until,true);await checkReview(cdp,document,replay);assert.deepEqual(await snapshot(cdp),connected);assert.equal(await stored(cdp),initialStorage)
 pass('PR12 real V6 file inspection exposes every paginated water input and output, literal source notes and all preceding engineering reviews before application')

 await shut(cdp,until);await setInput('oe-city-scenario-name','Keep unapplied PR12 city draft');await open(cdp,until);const dirty=await snapshot(cdp);assert.equal(await confirmed(cdp,false),1);assert.deepEqual(await snapshot(cdp),dirty);assert.equal(await confirmed(cdp,true),1);await live(cdp,until)
 await until(async()=>await value(cdp,rain)==='125.25','applied actual water rain');assert.equal(await value(cdp,'oe-city-scenario-name'),document.material.transport.operations.engineering.project.title);assert.notEqual((await review(cdp)).id,document.material.transport.operations.engineering.project.id)
 await capture(cdp,until);const applied=await downloaded(cdp,until,join(profile,'water-applied'));assert.deepEqual(settings(applied.inspection.document),settings(document));for(const group of ['physical','elemental','biodegradability'])assert.deepEqual(applied.inspection.document.material[group],document.material[group]);assert.deepEqual(applied.inspection.document.material.transport.routes,document.material.transport.routes)
 await click(cdp,'[data-oe-engineering-revert]');await restored(cdp,until,connected);await capture(cdp,until);const afterUndo=await downloaded(cdp,until,join(profile,'water-after-undo'));assert.deepEqual(settings(afterUndo.inspection.document),settings(captured.inspection.document),'all canonical periods restored, including hidden controls')
 pass('PR12 declining a dirty-city replacement is atomic; accepting applies all groups as a new identity, recaptures exact water/material settings and reverses the complete transaction once')

 for(const id of [rain,'landfill-density']){
  await pick(cdp,fixture);await ready(cdp,until,true);await shut(cdp,until);const before=await value(cdp,id);await setInput(id,'');const changed=await snapshot(cdp);await open(cdp,until);await click(cdp,'[data-oe-engineering-apply]');await until(async()=>!!(await review(cdp)).error,'stale water/upstream apply rejected');assert.deepEqual(await snapshot(cdp),changed);await shut(cdp,until);await setInput(id,before);await open(cdp,until)
 }
 await pick(cdp,fixture);await ready(cdp,until,true);await click(cdp,'[data-oe-engineering-apply]');await until(async()=>await value(cdp,rain)==='125.25','water applied for guarded undo');await shut(cdp,until);await setInput(rain,'');const stale=await snapshot(cdp);await open(cdp,until);await click(cdp,'[data-oe-engineering-revert]');await until(async()=>!!(await review(cdp)).error,'stale water undo rejected');assert.deepEqual(await snapshot(cdp),stale);await shut(cdp,until);await setInput(rain,'125.25');await open(cdp,until);await click(cdp,'[data-oe-engineering-revert]');await restored(cdp,until,connected)
 pass('PR12 stale water and upstream raw inputs block application; edits after application block undo until repaired, with no partial city or laboratory changes')

 for(const closed of [false,true]){
  const phase=waterPhaseExample(closed),path=join(profile,'water-phase-'+closed+'.openenviro');await writeFile(path,await encodeWaterArchive(phase));await pick(cdp,path);await ready(cdp,until,true);await click(cdp,'[data-oe-engineering-apply]');await live(cdp,until);await capture(cdp,until);const bound=(await downloaded(cdp,until,join(profile,'water-phase-capture-'+closed))).inspection
  assert.equal(bound.replay.result.source.areaBindings[0].kind,'landfill-phase');assert.ok(bound.replay.result.source.areaBindings[0].areaM2>0)
  await shut(cdp,until);const density=await value(cdp,'landfill-density');await setInput('landfill-density','');await live(cdp,until,'MISSING_INPUT');await setInput('landfill-density',density);await live(cdp,until);await open(cdp,until);await click(cdp,'[data-oe-engineering-revert]');await restored(cdp,until,connected)
 }
 pass('PR12 active and closed surface bindings use actual calendar-valid landfill footprints; invalid upstream landfill input clears the linked water result and repair restores it')

 const compact=waterBenchmark();compact.hydrology.surfaces[0].id='__proto__ <b>東京🌱</b>';compact.hydrology.periods[0].surfaces[0].id=compact.hydrology.surfaces[0].id;compact.quality.periods[0].pollutants[0].id='constructor İstanbul';compact.treatment.periods[0].pollutants[0].id=compact.quality.periods[0].pollutants[0].id;compact.metadata.climate.note='  =HYPERLINK("untrusted")'
 const compactFile=join(profile,'water-custom.openenviro');await writeFile(compactFile,await encodeWaterArchive(compact));await pick(cdp,compactFile);await ready(cdp,until,true);await click(cdp,'[data-oe-engineering-apply]');await until(()=>cdp.eval('document.querySelectorAll("[data-oe-water-surface-label]").length===1'),'imported smaller surface shape')
 await shut(cdp,until)
 for(const lang of ['tr','de','en']){await language(lang);assert.deepEqual(await cdp.eval('[...document.querySelectorAll("[data-oe-water-surface-label]")].map(e=>e.textContent)'),[compact.hydrology.surfaces[0].id]);assert.equal(await cdp.eval('document.querySelectorAll("#water-lab b,#water-lab script,#water-lab img").length'),0)}
 await downloadPath(cdp,join(profile,'water-inert-report'));await click(cdp,'[data-oe-water-report]');await click(cdp,'[data-oe-water-csv]');const safe=await until(async()=>readFile(join(profile,'water-inert-report','openenviro-water-report.html'),'utf8'),'safe report'),safeCsv=await until(async()=>readFile(join(profile,'water-inert-report','openenviro-water.csv'),'utf8'),'safe CSV');assert.ok(safe.includes('&lt;b&gt;東京🌱&lt;/b&gt;'));assert.ok(safeCsv.includes("\"'  =HYPERLINK"))
 await capture(cdp,until);const compactCapture=await downloaded(cdp,until,join(profile,'water-custom-recapture'));assert.deepEqual(settings(compactCapture.inspection.document),settings(compact));await click(cdp,'[data-oe-engineering-revert]');await restored(cdp,until,connected)
 pass('PR12 compact imports remove stale rows; prototype-like and markup-shaped names remain literal through three languages, exact recapture and escaped/formula-neutralized report downloads')

 const falseFile=join(profile,'water-false-results.openenviro'),tamperedFile=join(profile,'water-tampered.openenviro');await writeFile(falseFile,await rewriteArchivePart(bytes,'results.json',r=>{r.result.hydrology.totals.collectedM3+=1}));const parts=decodeProjectZip(bytes),altered=readProjectJson(parts['project.json']);altered.hydrology.periods[0].surfaces[0].precipitationMm+=1;parts['project.json']=projectJsonBytes(altered);await writeFile(tamperedFile,encodeProjectZip(parts))
 for(const file of [falseFile,tamperedFile]){await pick(cdp,fixture);await ready(cdp,until,true);await pick(cdp,file);await until(async()=>{const r=await review(cdp);return r.error&&!r.status},'bad V6 clears old preview');assert.deepEqual(await snapshot(cdp),connected)}
 for(const [state,number] of [['MISSING_INPUT',null],['INVALID',-1]]){const d=structuredClone(document);d.hydrology.periods[0].surfaces[0].precipitationMm=number;const file=join(profile,'water-'+state+'.openenviro');await writeFile(file,await encodeWaterArchive(d));await pick(cdp,file);await until(async()=>{const r=await review(cdp);return r.status===state&&r.applyDisabled},'reviewable '+state+' file');assert.deepEqual(await snapshot(cdp),connected)}
 await pick(cdp,fixture);await ready(cdp,until,true);await checkReview(cdp,document,replay)
 pass('PR12 real file import rejects hash tampering and correctly rehashed false results; missing and physically invalid inputs remain inspectable with application disabled')

 await screenshot(cdp,'water-workspace-en.png',root)
 await language('tr');await viewport(390);await screenshot(cdp,'water-workspace-tr-mobile.png',root);await shut(cdp,until);await showWater(cdp,until)
 for(const theme of ['dark','light']){await select(cdp,'oe-theme-select',theme);for(const lang of ['en','tr','de']){await language(lang);for(const width of [320,390,768,1280]){await viewport(width);await delay(60);const box=await cdp.eval('(()=>{const d=document.documentElement,e=document.querySelector("#water-lab");return {width:d.clientWidth,scroll:d.scrollWidth,panel:e.getBoundingClientRect().width,controls:[...e.querySelectorAll("button,input:not([type=checkbox]),select")].filter(x=>x.getClientRects().length).map(x=>x.getBoundingClientRect().height)}})()');assert.ok(box.scroll<=box.width+2&&box.panel<=box.width&&box.controls.every(n=>n>=43),theme+'/'+lang+'/'+width+': '+JSON.stringify(box))}}}
 for(const [lang,width,file,stage] of [['en',1280,'water-lab-en.png','hydrology'],['tr',390,'water-lab-tr-mobile.png','hydrology'],['de',1280,'water-treatment-de.png','treatment'],['de',1280,'water-source-de.png','source']]){await language(lang);await viewport(width);await click(cdp,lab+' [data-oe-water-result-stage="'+stage+'"]');await screenshot(cdp,file,stage==='hydrology'?lab:lab+' [data-oe-water-results]')}
 await language('en');await viewport(1280);await select(cdp,'oe-theme-select',preference.theme);await cityMode(cdp,until,originalMode);await click(cdp,'[data-oe-water-demo]');await live(cdp,until);assert.deepEqual(await snapshot(cdp),original)
 await cdp.eval('(()=>{const v='+lit(preference.storedTheme)+';if(v===null)localStorage.removeItem("openenviro.design.theme.v1");else localStorage.setItem("openenviro.design.theme.v1",v);location.hash='+lit(preference.hash)+';return true})()');assert.equal(await stored(cdp),initialStorage)
 pass('PR12 water controls, paginated balances and archive reviews fit 24 language/theme/viewport states with 44px controls; six screenshots record the result and original inputs/storage are restored')
}
export async function verifyWaterWorkspaceOffline({cdp,viewport,language,until,pass,profile}){
 assert.equal(await cdp.eval('navigator.onLine'),false);await language('en');await viewport(1280);const initialStorage=await stored(cdp),oldHash=await cdp.eval('location.hash')
 await showWater(cdp,until);await live(cdp,until);const original=await snapshot(cdp),originalMode=await mode(cdp);await cityMode(cdp,until,'Connected City');const connected=await snapshot(cdp)
 await capture(cdp,until);const captured=await downloaded(cdp,until,join(profile,'water-offline-captured'));assert.equal(captured.inspection.replay.status,'READY')
 const file=join(profile,'water-import.openenviro'),incoming=await verifyWaterArchiveBytes(await readFile(file));await pick(cdp,file);await ready(cdp,until,true);await checkReview(cdp,incoming.document,incoming.replay);assert.deepEqual(await snapshot(cdp),connected);assert.equal(await stored(cdp),initialStorage)
 pass('PR12 offline reload lazily opens cached water calculations; actual V6 capture, download and file inspection reproduce every stage without changing live inputs')
 await click(cdp,'[data-oe-engineering-apply]');await live(cdp,until);await until(async()=>await value(cdp,'oe-water-hydrology-periods-0-surfaces-0-precipitationMm')==='125.25','offline water application');await capture(cdp,until)
 const after=await downloaded(cdp,until,join(profile,'water-offline-applied'));assert.deepEqual(settings(after.inspection.document),settings(incoming.document));assert.deepEqual(after.inspection.document.material.transport.routes,incoming.document.material.transport.routes);assert.notEqual(after.inspection.document.material.transport.operations.engineering.project.id,incoming.document.material.transport.operations.engineering.project.id)
 await shut(cdp,until);await showWater(cdp,until);await downloadPath(cdp,join(profile,'water-offline-reports'));await click(cdp,'[data-oe-water-report]');await click(cdp,'[data-oe-water-csv]')
 assert.ok((await until(async()=>readFile(join(profile,'water-offline-reports','openenviro-water-report.html'),'utf8'),'offline standalone report')).includes('&lt;script&gt;unsafe()&lt;/script&gt;'));assert.ok((await until(async()=>readFile(join(profile,'water-offline-reports','openenviro-water.csv'),'utf8'),'offline period CSV')).includes('result.treatment.totals'))
 pass('PR12 explicit offline application recaptures water and preceding models under a new project identity; complete report and CSV downloads work without network access')
 await open(cdp,until);await click(cdp,'[data-oe-engineering-revert]');await restored(cdp,until,connected);await shut(cdp,until);await cityMode(cdp,until,originalMode);assert.deepEqual(await snapshot(cdp),original);await cdp.eval('location.hash='+lit(oldHash)+';true');assert.equal(await stored(cdp),initialStorage);assert.equal(await cdp.eval('navigator.onLine'),false)
 pass('PR12 one-time offline rollback restores the exact earlier city, water drafts and every upstream laboratory without touching saved records')
}
export async function selfTestWaterBrowserContract(){
 for(const d of [waterExample(),waterBenchmark(),waterPhaseExample(),waterPhaseExample(true)]){const bytes=await encodeWaterArchive(d),checked=await verifyWaterArchiveBytes(bytes);assert.deepEqual(checked.document,d);assert.deepEqual(bytes,await encodeWaterArchive(d))}
 const analytic=replayWaterProject(waterBenchmark()),r=analytic.result;assert.equal(r.hydrology.totals.days,29)
 for(const [key,expected] of Object.entries({precipitationM3:100,runoffM3:20,actualEvapotranspirationM3:30,drainageM3:50,collectedM3:40,leakageM3:10,finalStorageM3:30}))close(r.hydrology.totals[key],expected,'manual one-surface '+key)
 close(r.quality.totals.pollutants[0].loadKg,40,'manual load kg');close(r.treatment.totals.bypassVolumeM3,20,'manual bypass');close(r.treatment.totals.recoveredVolumeM3,15,'manual recovered');close(r.treatment.totals.concentrateVolumeM3,5,'manual concentrate')
 const bytes=await encodeWaterArchive(waterExample()),bad=await rewriteArchivePart(bytes,'results.json',x=>{x.result.hydrology.totals.collectedM3+=1});await assert.rejects(()=>inspectWaterArchive(bad),/do not reproduce/)
 assert.equal(PR12_BROWSER_CHECK_COUNT,15)
 const source=await readFile(new URL('./water_workspace_browser_checks.mjs',import.meta.url),'utf8'),integration=await readFile(new URL('./verify_web_release.mjs',import.meta.url),'utf8')
 assert.equal(source.match(/pass\('PR12 /g)?.length,15)
 for(const token of ['data-oe-water-capture','data-oe-water-review','data-oe-engineering-apply','data-oe-engineering-revert','DOM.setFileInputFiles','water-workspace-tr-mobile.png','water-tampered.openenviro'])assert.ok(source.includes(token),'required actual browser contract '+token)
 assert.ok(integration.includes('await verifyWaterWorkspace(')&&integration.includes('await verifyWaterWorkspaceOffline(')&&integration.includes('+PR12_BROWSER_CHECK_COUNT'))
 console.log('PR12 WATER BROWSER CONTRACT SELF-TEST PASS: 15 real online/offline checks, independent balances and strict archive inspection')
}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url)){
 assert.deepEqual(process.argv.slice(2),['--self-test']);await selfTestWaterBrowserContract()
}
