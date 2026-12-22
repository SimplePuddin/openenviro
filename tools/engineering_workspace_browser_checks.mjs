/** PR07 actual connected landfill/gas capture, portable replay and guarded application. */
import {selectWorkspaceFile} from './workspace_file_transport.mjs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {encodeEngineeringArchive,inspectEngineeringArchive,ENGINEERING_ARCHIVE_SCOPE} from '../packages/core/src/engineeringArchive.ts'
import {createEngineeringProject,parseEngineeringProject,replayEngineeringProject,ENGINEERING_TABLES} from '../packages/core/src/engineeringProject.ts'
import {decodeProjectZip,encodeProjectZip,projectJsonBytes,readProjectJson} from '../packages/core/src/projectArchiveFormat.ts'
import {PROJECT_ARCHIVE_MAX_BYTES} from '../packages/core/src/projectArchive.ts'
import {PROJECT_PARAMETERS} from '../packages/core/src/projectContracts.ts'
import {projectDocumentFromDraft} from '../packages/core/src/projectDocument.ts'
import {syntheticProjectDraft} from '../packages/core/src/projectStarter.ts'
import {syntheticLandfillScenario,syntheticGasDefaults} from '../packages/core/src/syntheticExpertDefaults.ts'
import {independentSharedSummary,rewriteArchivePart} from './project_workspace_browser_checks.mjs'

export const PR07_ENGINEERING_ONLINE_CHECK_COUNT=6
export const PR07_ENGINEERING_OFFLINE_CHECK_COUNT=2
export const PR07_BROWSER_CHECK_COUNT=PR07_ENGINEERING_ONLINE_CHECK_COUNT+PR07_ENGINEERING_OFFLINE_CHECK_COUNT
const lit=JSON.stringify
const root='[data-oe-engineering-workspace]'
const filename='openenviro-engineering.openenviro'
const tableKeys=['waste','landfill','phases','stress','gas']
const labSelector=':is(#population-lab,#waste-lab,#waste-characterization,#fleet-lab,#compost-lab,#landfill-lab,#gas-lab)'
const closeNumber=(a,b,label)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=1e-7+1e-10*Math.max(Math.abs(a),Math.abs(b)),`${label}: ${a} != ${b}`)
const click=(cdp,selector)=>cdp.eval(`(()=>{const e=document.querySelector(${lit(selector)});if(!e||e.disabled)throw Error('Unavailable PR07 action '+${lit(selector)});e.click();return true})()`)
const value=(cdp,id)=>cdp.eval(`document.getElementById(${lit(id)})?.value`)
const stored=cdp=>cdp.eval(`JSON.stringify(Object.fromEntries(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])))`)
const mode=cdp=>cdp.eval(`document.querySelector('#city-scenario .lab-actions button[aria-pressed="true"]')?.textContent.trim()`)
const revision=cdp=>cdp.eval(`Number(document.querySelector(${lit(root)})?.dataset.oeEngineeringRevision)`)
// Invalid results unmount ChartInspector; its useId() changes on remount. Only
// that ephemeral identity is normalized to caption + DOM order. Every control,
// selected year, raw value, checked state, mode and provenance remains compared.
const snapshot=cdp=>cdp.eval(`(()=>{const controls=s=>[...document.querySelectorAll(s+' :is(input,textarea,select)')].map((e,i)=>[e.hasAttribute('data-oe-chart-year')?'chart-year:'+i+':'+e.closest('.oe-chart-inspector')?.querySelector('.oe-inspector-note')?.textContent:e.id,e.name,e.type,e.value,e.checked]);return {city:controls('#city-scenario form'),name:document.querySelector('.oe-library-active strong')?.textContent,location:document.querySelector('.oe-library-active span')?.textContent,mode:document.querySelector('#city-scenario .lab-actions button[aria-pressed="true"]')?.textContent.trim(),labs:controls(${lit(labSelector)}),landfillMode:[...document.querySelectorAll('#landfill-lab button[aria-pressed]')].filter(e=>e.getAttribute('aria-pressed')==='true').map(e=>e.textContent.trim()),provenance:[...document.querySelectorAll('[data-oe-expert-provenance]')].map(e=>[e.dataset.oeExpertProvenance,e.dataset.status])}})()`)
const otherDrafts=cdp=>cdp.eval(`JSON.stringify([...document.querySelectorAll(${lit(labSelector+' :is(input,textarea,select)')})].filter(e=>!e.closest('#landfill-lab,#gas-lab')).map(e=>[e.id,e.name,e.type,e.value,e.checked]))`)
const statuses=cdp=>cdp.eval(`Object.fromEntries([...document.querySelectorAll('[data-oe-expert-provenance]')].filter(e=>['landfill','gas'].includes(e.dataset.oeExpertProvenance)).map(e=>[e.dataset.oeExpertProvenance,e.dataset.status]))`)
const review=cdp=>cdp.eval(`(()=>{const p=document.querySelector(${lit(root)}),r=p?.querySelector('[data-oe-engineering-review]');return {status:r?.dataset.oeEngineeringReview,id:r?.dataset.projectId,imported:r?.dataset.imported,integrity:p?.querySelector('[data-oe-engineering-integrity]')?.dataset.oeEngineeringIntegrity,error:p?.querySelector('[data-oe-engineering-error]')?.textContent??null,applyDisabled:p?.querySelector('[data-oe-engineering-apply]')?.disabled,revertDisabled:p?.querySelector('[data-oe-engineering-revert]')?.disabled,results:Object.fromEntries([...p.querySelectorAll('[data-oe-engineering-result]')].map(e=>[e.dataset.oeEngineeringResult,Number(e.dataset.value)]))}})()`)

async function select(cdp,id,selected){await cdp.eval(`(()=>{const e=document.getElementById(${lit(id)});if(!e||e.disabled)throw Error('Unavailable PR07 select');e.value=${lit(selected)};e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`)}
async function cityMode(cdp,until,selected){await cdp.eval(`(()=>{const b=[...document.querySelectorAll('#city-scenario .lab-actions button')].find(e=>e.textContent.trim()===${lit(selected)});if(!b)throw Error('Missing real city mode');b.click();return true})()`);await until(async()=>await mode(cdp)===selected,'engineering city mode '+selected)}
async function landfillMode(cdp,until,selected){const text=selected==='manual'?'Manual dimensions':'Automatic sizing';await cdp.eval(`(()=>{const b=[...document.querySelectorAll('#landfill-lab button[aria-pressed]')].find(e=>e.textContent.trim()===${lit(text)});if(!b)throw Error('Missing real landfill sizing control');b.click();return true})()`);await until(()=>cdp.eval(`([...document.querySelectorAll('#landfill-lab button[aria-pressed="true"]')].some(e=>e.textContent.trim()===${lit(text)}))`),'landfill '+selected)}
async function open(cdp,until){if(!await cdp.eval(`!!document.querySelector(${lit(root)})?.getClientRects().length`))await click(cdp,'[data-oe-engineering-open]');await until(()=>cdp.eval(`document.querySelector(${lit(root)})?.dataset.oeEngineeringWorkspace==='READY'&&!!document.querySelector(${lit(root)})?.getClientRects().length`),'lazy engineering dialog ready')}
async function shut(cdp,until){await click(cdp,'[data-oe-engineering-close]');await until(()=>cdp.eval(`!document.querySelector(${lit(root)})?.getClientRects().length`),'engineering dialog closed')}
async function ready(cdp,until,imported=false){return until(async()=>{const r=await review(cdp);return r.status==='READY'&&(!imported||r.integrity==='CHECKED'&&r.imported==='true')?r:false},'engineering '+(imported?'file inspection':'capture')+' ready')}
async function rejected(cdp,until){return until(async()=>{const r=await review(cdp);return r.error&&!r.status?r:false},'engineering rejected file clears review')}
async function conflict(cdp,until){return until(async()=>{const r=await review(cdp);return r.error?r:false},'engineering stale transaction rejected')}
async function pick(cdp,path){await cdp.send('DOM.enable');const tree=await cdp.send('DOM.getDocument'),found=await cdp.send('DOM.querySelector',{nodeId:tree.root.nodeId,selector:'[data-oe-engineering-import-file]'});assert.ok(found.nodeId,'Real engineering file input');await selectWorkspaceFile(cdp,path,()=>cdp.send('DOM.setFileInputFiles',{nodeId:found.nodeId,files:[path]}))}
async function confirmClick(cdp,selector,choice){return cdp.eval(`(()=>{let calls=0;const old=window.confirm;try{window.confirm=()=>{calls++;return ${choice}};const e=document.querySelector(${lit(selector)});if(!e||e.disabled)throw Error('Unavailable PR07 confirmation action');e.click();return calls}finally{window.confirm=old}})()`)}
async function downloads(cdp,dir){await mkdir(dir,{recursive:true});try{await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:dir})}catch{await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir})}}
async function downloaded(cdp,until,dir){await downloads(cdp,dir);await click(cdp,'[data-oe-engineering-export]');const bytes=await until(async()=>{const b=await readFile(join(dir,filename));return b.length>22&&b.readUInt32LE(b.length-22)===0x06054b50?b:false},'actual engineering archive download');return {bytes,path:join(dir,filename),inspection:await verifyEngineeringArchiveBytes(bytes)}}

/** Independent byte hashes, followed by the real numerical archive inspector. */
export async function verifyEngineeringArchiveBytes(bytes){
 assert.ok(bytes.length<=PROJECT_ARCHIVE_MAX_BYTES,'Bounded portable engineering file')
 const parts=decodeProjectZip(bytes)
 assert.deepEqual(Object.keys(parts),['manifest.json','project.json','results.json'])
 const m=readProjectJson(parts['manifest.json'])
 assert.equal(m.format,'openenviro-project-archive');assert.equal(m.version,2);assert.equal(m.scope,ENGINEERING_ARCHIVE_SCOPE);assert.equal(m.encoding,'UTF-8');assert.equal(m.compression,'STORE')
 assert.deepEqual(m.entries.map(e=>e.name),['project.json','results.json'])
 for(const e of m.entries){assert.equal(e.bytes,parts[e.name].length);assert.equal(e.sha256,createHash('sha256').update(parts[e.name]).digest('hex'))}
 const r=await inspectEngineeringArchive(bytes)
 assert.equal(r.integrity,'CHECKED');assert.equal(r.resultStatus,'REPRODUCED');assert.equal(r.document.kind,'openenviro-engineering-project');assert.equal(r.document.schemaVersion,1);assert.equal(r.replay.status,'READY')
 assert.deepEqual(Object.keys(r.replay.result.tables),tableKeys)
 for(const key of tableKeys){assert.deepEqual(r.replay.result.tables[key].columns,ENGINEERING_TABLES[key].columns);assert.deepEqual(r.replay.result.tables[key].units,ENGINEERING_TABLES[key].units)}
 independentEngineeringBenchmarks(r.document,r.replay)
 return r
}

/** Explicit annual mass/volume equations and direct ten-age gas sum, not replay values reused as answers. */
export function independentEngineeringBenchmarks(document,replay){
 assert.equal(replay.status,'READY')
 const p=Object.fromEntries(Object.entries(document.project.parameters).map(([k,v])=>[k,v.value])),s=independentSharedSummary(document.project),r=replay.result
 for(const [key,v] of Object.entries(s))closeNumber(r.summary.city[key],v,'independent city '+key)
 const annual=Array.from({length:p.endYear-p.startYear+1},(_,i)=>{const year=p.startYear+i,mass=p.basePopulation*(1+p.annualPopulationGrowth)**(year-p.baseYear)*p.baseWasteRate*(1+p.annualWasteRateGrowth)**(year-p.baseYear)*p.daysInYear/1000*(1-p.recyclingFraction)*(1-p.compostFractionOfResidual+p.compostFractionOfResidual*p.compostRejectFraction);return {year,mass}})
 const occupied=s.lifetimeLandfill/document.landfill.compactedDensity*(1+document.landfill.coverFraction)
 closeNumber(r.summary.landfill.occupiedVolume,occupied,'independent occupied volume');closeNumber(r.summary.landfill.targetAirspace,occupied*(1+document.landfill.reserveFraction),'independent reserve target')
 closeNumber(r.summary.gas.totalAcceptedMass,s.lifetimeLandfill,'same city mass reaches gas')
 assert.equal(r.tables.landfill.rows.length,annual.length)
 for(const [i,row] of r.tables.landfill.rows.entries()){closeNumber(row[1],annual[i].mass,'annual landfill mass');closeNumber(row[4],annual[i].mass/document.landfill.compactedDensity*(1+document.landfill.coverFraction),'annual occupied volume')}
 const gas=document.gas,k=gas.decayRate,l0=gas.potentialMode==='manual'?gas.methanePotential:r.summary.gas.methanePotential,fraction=gas.potentialMode==='manual'?gas.methaneFraction:r.summary.gas.methaneFraction
 let cumulative=0
 for(const row of r.tables.gas.rows){
  const a=Object.fromEntries(r.tables.gas.columns.map((key,i)=>[key,row[i]]))
  const methane=annual.filter(w=>w.year<a.year).reduce((total,w)=>total+Array.from({length:10},(_,j)=>k*l0*w.mass/10*Math.exp(-k*(a.year-w.year-1+(j+1)/10))).reduce((sum,v)=>sum+v,0),0)
  cumulative+=methane;closeNumber(a.methaneVolume,methane,'direct ten-age annual methane');closeNumber(a.totalGasVolume,methane/fraction,'annual total gas');closeNumber(a.cumulativeMethaneVolume,cumulative,'cumulative modeled methane')
  closeNumber(a.acceptedMass,annual.find(w=>w.year===a.year)?.mass??0,'accepted annual city waste')
  closeNumber(a.emittedMethane+a.destroyedMethane+a.oxidizedMethane,a.methaneVolume,'methane fate balance')
  closeNumber(a.netElectricityMWh,a.grossElectricityMWh*(1-gas.energy.parasiticFraction),'net electricity excludes parasitics')
  assert.ok(a.grossElectricityMWh<=gas.energy.installedCapacityKW*gas.energy.availabilityFraction*8.76+1e-7,'Installed capacity bounds actual generation')
 }
 closeNumber(r.summary.gas.cumulativeMethaneVolume,cumulative,'independent cumulative methane')
}

function flat(value,prefix=''){return Object.entries(value).flatMap(([key,v])=>{const path=prefix?prefix+'.'+key:key;return v!==null&&typeof v==='object'?flat(v,path):[[path,v]]})}
function settingUnit(path){
 const key=path.split('.').at(-1)
 if(key==='name')return 'text'
 if(['sizingMode','potentialMode'].includes(key))return 'mode'
 if(key==='annualPopulationGrowth')return 'fraction/year'
 if(key.includes('Fraction')||['electricalEfficiency','thermalRecoveryEfficiency'].includes(key))return 'fraction'
 const units={compactedDensity:'t/m3',baseLength:'m',baseWidth:'m',height:'m',sideSlope:'ratio',aspectRatio:'ratio',dimensionIncrement:'m',maxSiteArea:'m2',liftHeight:'m',yearsPerPhase:'year',methanePotential:'m3/t',decayRate:'1/year',postClosureYears:'year',collectionStartYear:'year',collectionEndYear:'year',wetMass:'t',methaneLhvMJPerM3:'MJ/m3',installedCapacityKW:'kW',electricityPricePerMWh:'CU/MWh',usefulHeatPricePerMWh:'CU/MWh',variableCostPerGrossMWh:'CU/MWh',fixedAnnualCost:'CU/year',methaneDensityKgPerM3:'kg/m3',methaneGwp:'kgCO2e/kgCH4',electricityDisplacementTCO2ePerMWh:'tCO2e/MWh',heatDisplacementTCO2ePerMWh:'tCO2e/MWh',additionalProjectTCO2ePerYear:'tCO2e/year',additionalBaselineTCO2ePerYear:'tCO2e/year'}
 assert.ok(Object.hasOwn(units,key),'Explicit unit for '+path);return units[key]
}
function resultSummary(replay){const s=replay.result.summary;return {landfillMass:s.city.lifetimeLandfill,occupiedVolume:s.landfill.occupiedVolume,targetAirspace:s.landfill.targetAirspace,methane:s.gas.cumulativeMethaneVolume,electricity:s.gas.energyTotals.netElectricityMWh,climate:s.gas.climateTotals.netClimateBenefitTCO2e}}
async function checkReview(cdp,until,document,replay){
 await cdp.eval(`(()=>{const d=document.querySelector('[data-oe-engineering-details]');if(!d)throw Error('Missing engineering source disclosure');d.open=true;return true})()`)
 const fields=await cdp.eval(`([...document.querySelectorAll('[data-oe-engineering-project-field]')].map(e=>({key:e.dataset.oeEngineeringProjectField,value:e.dataset.value,source:e.dataset.source,label:e.querySelector('dt').textContent,text:e.querySelector('dd').textContent})))`)
 assert.deepEqual(fields.map(f=>f.key).sort(),Object.keys(document.project.parameters).sort())
 for(const f of fields){const p=document.project.parameters[f.key];assert.equal(f.value,String(p.value),f.key+' canonical city value');assert.equal(f.source,p.source);assert.ok(f.label.includes('('+PROJECT_PARAMETERS[f.key].unit+')'),f.key+' city unit');assert.ok(f.text.includes(p.sourceId??'—'),f.key+' declared source')}
 const settings=await cdp.eval(`([...document.querySelectorAll('[data-oe-engineering-setting]')].map(e=>({path:e.dataset.oeEngineeringSetting,value:e.dataset.value,unit:e.dataset.unit,label:e.querySelector('dt').textContent,text:e.querySelector('dd').textContent,htmlChildren:e.querySelector('dd').children.length})))`)
 const expected=Object.fromEntries([...flat(document.landfill,'landfill'),...flat(document.gas,'gas')])
 assert.deepEqual(settings.map(s=>s.path).sort(),Object.keys(expected).sort(),'Every canonical landfill/gas input appears once')
 for(const s of settings){assert.equal(s.value,String(expected[s.path]),s.path+' canonical input');assert.equal(s.unit,settingUnit(s.path),s.path+' canonical unit');assert.ok(s.label.trim());if(s.path.endsWith('.name')){assert.equal(s.text,expected[s.path]);assert.equal(s.htmlChildren,0,'Material name is text, never imported markup')}}
 const sources=await cdp.eval(`Object.fromEntries([...document.querySelectorAll('[data-oe-engineering-source]')].map(e=>[e.dataset.oeEngineeringSource,{status:e.dataset.status,note:e.nextElementSibling?.textContent}]))`)
 for(const key of ['landfill','gas'])assert.deepEqual(sources[key],document.provenance[key],key+' unverified declaration retained in review')
 const actual=(await review(cdp)).results,expectedSummary=resultSummary(replay)
 assert.deepEqual(Object.keys(actual).sort(),Object.keys(expectedSummary).sort())
 for(const [key,n] of Object.entries(expectedSummary))closeNumber(actual[key],n,'review '+key)
 for(const key of tableKeys){
  await select(cdp,'oe-engineering-table-select',key)
  await until(()=>cdp.eval(`!!document.querySelector('[data-oe-engineering-table="${key}"]')`),'engineering annual table '+key)
  const actualTable=await cdp.eval(`(()=>{const t=document.querySelector('[data-oe-engineering-table="${key}"]');return {count:Number(t.dataset.rowCount),caption:t.caption?.textContent,heads:[...t.querySelectorAll('thead th[scope="col"]')].map(e=>e.textContent),rows:[...t.querySelectorAll('tbody tr')].map(r=>[...r.children].map(e=>e.dataset.value)),rowHeads:t.querySelectorAll('tbody th[scope="row"]').length}})()`),expectedTable=replay.result.tables[key]
  assert.equal(actualTable.count,expectedTable.rows.length);assert.equal(actualTable.rowHeads,expectedTable.rows.length);assert.ok(actualTable.caption);assert.equal(actualTable.heads.length,expectedTable.columns.length)
  for(const [i,unit] of expectedTable.units.entries())assert.ok(actualTable.heads[i].endsWith(unit),key+' column unit '+i)
  assert.deepEqual(actualTable.rows,expectedTable.rows.map(row=>row.map(String)),key+' complete recalculated annual rows')
 }
}

function importDocument(original){
 const d=structuredClone(original)
 d.project.title='PR07 QA Örnek München'
 d.landfill.compactedDensity=.81;d.landfill.geometry.height=20;d.landfill.sizingMode='automatic';d.landfill.geometry.baseLength=1;d.landfill.geometry.baseWidth=1
 d.gas.energy.installedCapacityKW=1250;d.gas.management.collectionFraction=.63;d.gas.potentialMode='buswell';d.gas.methanePotential=0;d.gas.methaneFraction=.5
 d.gas.materials[0].name='PR07 Örnek & München <b>source</b>'
 d.provenance={landfill:{status:'HISTORICAL_REFERENCE',note:'File author declaration only — not independently verified.'},gas:{status:'SYNTHETIC',note:'Unverified representative chemistry and operating assumptions.'}}
 return parseEngineeringProject(d)
}
async function checkApplied(cdp,until,d,importedId){
 await until(async()=>await value(cdp,'landfill-density')===String(d.landfill.compactedDensity)&&await value(cdp,'gas-capacity')===String(d.gas.energy.installedCapacityKW/1000)&&await value(cdp,'oe-city-scenario-name')===d.project.title,'actual connected engineering controls applied')
 assert.equal(await value(cdp,'landfill-height'),String(d.landfill.geometry.height));assert.equal(await value(cdp,'gas-collect'),String(d.gas.management.collectionFraction*100));assert.equal(await value(cdp,'gas-potential-source'),d.gas.potentialMode);assert.equal(await value(cdp,'gas-material-0'),d.gas.materials[0].name)
 assert.deepEqual(await statuses(cdp),{landfill:'EDITED_ASSUMPTIONS',gas:'EDITED_ASSUMPTIONS'})
 assert.notEqual((await review(cdp)).id,importedId,'Explicit application forks the incoming project identity')
 assert.equal(await mode(cdp),'Connected City')
}
async function waitSnapshot(cdp,until,expected,label){await until(async()=>{assert.deepEqual(await snapshot(cdp),expected,label);return true},label)}
async function restored(cdp,until,expected){await waitSnapshot(cdp,until,expected,'exact original city, engineering controls, modes and provenance restored');assert.equal((await review(cdp)).revertDisabled,true,'Revert is one-time');assert.equal((await review(cdp)).status,undefined)}
async function checkDormant(cdp,until,initial){
 await shut(cdp,until)
 await landfillMode(cdp,until,'manual');await select(cdp,'gas-potential-source','manual')
 await until(()=>cdp.eval(`!!document.getElementById('landfill-length')&&!!document.getElementById('gas-l0')`),'dormant manual controls temporarily revealed')
 for(const id of ['landfill-length','landfill-width','gas-l0','gas-fraction'])assert.equal(await value(cdp,id),initial[id],id+' dormant original raw value')
 await landfillMode(cdp,until,'automatic');await select(cdp,'gas-potential-source','buswell')
 await until(()=>cdp.eval(`!document.getElementById('landfill-length')&&!document.getElementById('gas-l0')`),'reviewed automatic and Buswell modes restored')
 await open(cdp,until)
}

async function changeTheme(cdp,until,theme){await select(cdp,'oe-theme-select',theme);await until(()=>cdp.eval(`document.documentElement.dataset.oeTheme===${lit(theme)}`),'engineering theme '+theme)}
async function screenshot(cdp,name){const dir=process.env.OPENENVIRO_DESIGN_SCREENSHOTS;if(!dir)return;await mkdir(resolve(dir),{recursive:true});await cdp.eval(`document.querySelector(${lit(root)}).scrollTop=0;true`);const shot=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(resolve(dir),name),Buffer.from(shot.data,'base64'))}
async function layout({cdp,viewport,language,until,delay}){
 let checked=0
 for(const theme of ['dark','light']){await changeTheme(cdp,until,theme);for(const lang of ['en','tr','de']){await language(lang);for(const width of [320,390,768,1440]){
  await viewport(width);await delay(60)
  await cdp.eval(`document.querySelector('[data-oe-engineering-details]').open=true;true`)
  const s=await cdp.eval(`(()=>{const p=document.documentElement,d=document.querySelector(${lit(root)}),r=d.getBoundingClientRect(),table=d.querySelector('.oe-engineering-table');const visible=e=>{if(!e.getClientRects().length)return false;for(let a=e.parentElement;a;a=a.parentElement)if(a.tagName==='DETAILS'&&!a.open&&!a.querySelector(':scope>summary')?.contains(e))return false;return true};const controls=[...d.querySelectorAll('button,input,select,summary,a')].filter(visible).map(e=>{let b=e.getBoundingClientRect();if(e.type==='file'&&b.height<44)b=e.labels[0].getBoundingClientRect();return {id:e.id||e.textContent.slice(0,40),w:b.width,h:b.height,l:b.left,r:b.right}});return {width:p.clientWidth,scroll:p.scrollWidth,left:r.left,right:r.right,client:d.clientWidth,inside:d.scrollWidth,tableWidth:table.getBoundingClientRect().width,tableParent:table.parentElement.clientWidth,controls,lang:document.documentElement.lang,title:document.getElementById('oe-engineering-title').textContent}})()`)
  const label=theme+'/'+lang+'/'+width
  assert.equal(s.lang,lang);assert.ok(s.title.trim());assert.ok(s.width>0&&s.scroll<=s.width+2,label+' page has no horizontal spill: '+JSON.stringify(s));assert.ok(s.left>=-2&&s.right<=s.width+2&&s.inside<=s.client+2,label+' contained native dialog: '+JSON.stringify(s));assert.ok(s.tableWidth<=s.tableParent+2,label+' wide annual table stays in its own scroll region');assert.ok(s.controls.length>=7&&s.controls.every(e=>e.w>=43.99&&e.h>=43.99&&e.l>=-2&&e.r<=s.width+2),label+' 44px controls: '+JSON.stringify(s.controls))
  if(theme==='dark'&&lang==='en'&&width===1440){await cdp.eval(`document.querySelector('[data-oe-engineering-details]').open=false;true`);await screenshot(cdp,'engineering-workspace-en.png')}
  if(theme==='light'&&lang==='tr'&&width===390)await screenshot(cdp,'engineering-workspace-tr-mobile.png')
  checked++
 }}}
 assert.equal(checked,24)
}
async function keyboard(cdp,until){
 await cdp.eval(`(()=>{const d=document.querySelector(${lit(root)}),a=[...d.querySelectorAll('button,input,select,summary,a')].filter(e=>!e.disabled&&e.getClientRects().length);a.at(-1).focus();return true})()`)
 const focus=()=>cdp.eval(`(()=>{const d=document.querySelector(${lit(root)});return {open:d.open,modal:d.matches(':modal'),contained:d.contains(document.activeElement),focused:document.hasFocus(),active:document.activeElement?.tagName}})()`)
 for(let i=0;i<3;i++){await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,nativeVirtualKeyCode:9});await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,nativeVirtualKeyCode:9});const f=await focus();assert.ok(f.open&&f.modal&&(f.contained||(!f.focused&&f.active==='BODY')),'Native modal keeps Tab off background controls: '+JSON.stringify(f))}
 assert.ok((await focus()).contained,'Repeated Tab re-enters engineering dialog')
 await cdp.eval(`document.getElementById('gas-collect').focus();true`);assert.ok((await focus()).contained,'Native modal prevents background engineering focus')
 await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27})
 await until(()=>cdp.eval(`!document.querySelector(${lit(root)}).open&&document.activeElement?.hasAttribute('data-oe-engineering-open')`),'engineering Escape returns entry focus')
}

export async function verifyEngineeringWorkspace({cdp,viewport,language,setInput,until,pass,delay,profile}){
 await language('en')
 const view=await cdp.eval(`({width:innerWidth,theme:document.getElementById('oe-theme-select').value})`)
 await changeTheme(cdp,until,view.theme)
 const original=await snapshot(cdp),initialStorage=await stored(cdp),originalMode=await mode(cdp)
 assert.equal(originalMode,'Independent Labs','PR06 leaves the existing expert regression baseline independent')
 await open(cdp,until);assert.ok(await cdp.eval(`document.querySelector('[data-oe-engineering-capture]').disabled`),'Independent labs cannot be silently captured as a connected project');await shut(cdp,until)
 await cityMode(cdp,until,'Connected City')
 const connected=await snapshot(cdp),other=await otherDrafts(cdp),dormant=Object.fromEntries(await Promise.all(['landfill-length','landfill-width','gas-l0','gas-fraction'].map(async id=>[id,await value(cdp,id)])))
 await open(cdp,until);await click(cdp,'[data-oe-engineering-capture]');await ready(cdp,until)
 const originalRevision=await revision(cdp),captured=await downloaded(cdp,until,join(profile,'engineering-online-captured')),baseline=captured.inspection.document
 await writeFile(join(profile,'engineering-original.openenviro'),captured.bytes)
 assert.equal(baseline.landfill.compactedDensity,Number(await value(cdp,'landfill-density')));assert.equal(baseline.landfill.geometry.height,Number(await value(cdp,'landfill-height')));assert.equal(baseline.gas.energy.installedCapacityKW,Number(await value(cdp,'gas-capacity'))*1000);assert.equal(baseline.gas.management.collectionFraction,Number(await value(cdp,'gas-collect'))/100);assert.equal(baseline.gas.materials[0].name,await value(cdp,'gas-material-0'))
 assert.deepEqual(await snapshot(cdp),connected);assert.equal(await stored(cdp),initialStorage)
 pass('PR07 connected capture reads the actual landfill and gas controls; a real bounded V2 archive reproduces independent annual mass, capacity and ten-age gas benchmarks without applying or saving')

 const document=importDocument(baseline),replay=replayEngineeringProject(document),fixture=join(profile,'engineering-import.openenviro')
 const fixtureBytes=await encodeEngineeringArchive(document);await writeFile(fixture,fixtureBytes)
 await pick(cdp,fixture);const imported=await ready(cdp,until,true);assert.equal(imported.id,document.project.id)
 await checkReview(cdp,until,document,replay)
 const roundtrip=await downloaded(cdp,until,join(profile,'engineering-online-reviewed'));assert.deepEqual(roundtrip.inspection.document,document);assert.deepEqual(roundtrip.inspection.replay,replay)
 assert.deepEqual(await snapshot(cdp),connected);assert.equal(await stored(cdp),initialStorage)
 pass('PR07 actual file import is read-only; all canonical city, landfill, gas and chemistry values, units, source declarations and all five complete annual tables are reviewable before application')

 await shut(cdp,until);await setInput('oe-city-scenario-name','Keep PR07 unapplied city draft');await open(cdp,until)
 const dirty=await snapshot(cdp)
 assert.equal(await confirmClick(cdp,'[data-oe-engineering-apply]',false),1,'Dirty city confirmation was actually requested');assert.deepEqual(await snapshot(cdp),dirty)
 assert.equal(await confirmClick(cdp,'[data-oe-engineering-apply]',true),1);await checkApplied(cdp,until,document,imported.id);assert.ok(await revision(cdp)>originalRevision);assert.equal(await otherDrafts(cdp),other)
 const applied=await downloaded(cdp,until,join(profile,'engineering-online-applied'));assert.deepEqual(applied.inspection.document.landfill,document.landfill);assert.deepEqual(applied.inspection.document.gas,document.gas);assert.notEqual(applied.inspection.document.project.id,document.project.id)
 await checkDormant(cdp,until,dormant)
 await click(cdp,'[data-oe-engineering-revert]');await restored(cdp,until,connected);assert.equal(await stored(cdp),initialStorage)
 pass('PR07 dirty-city decline is atomic; explicit new-copy application updates both real models with edited provenance, preserves dormant manual controls, and one-time revert restores every prior raw input and source status')

 // Equal numerical settings still become edited declarations, then restore exactly.
 await pick(cdp,join(profile,'engineering-original.openenviro'));await ready(cdp,until,true);await click(cdp,'[data-oe-engineering-apply]');await until(async()=>JSON.stringify(await statuses(cdp))===JSON.stringify({landfill:'EDITED_ASSUMPTIONS',gas:'EDITED_ASSUMPTIONS'}),'equal-valued import is declared edited');await click(cdp,'[data-oe-engineering-revert]');await restored(cdp,until,connected)
 // A draft change after inspection cannot be silently overwritten. A fresh import can repair it.
 await pick(cdp,fixture);await ready(cdp,until,true);await shut(cdp,until);await setInput('landfill-density','');await open(cdp,until)
 const invalid=await snapshot(cdp)
 await click(cdp,'[data-oe-engineering-apply]');await conflict(cdp,until);assert.deepEqual(await snapshot(cdp),invalid)
 await pick(cdp,fixture);await ready(cdp,until,true);await click(cdp,'[data-oe-engineering-apply]');await checkApplied(cdp,until,document,document.project.id)
 await click(cdp,'[data-oe-engineering-revert]');await restored(cdp,until,invalid)
 await shut(cdp,until);await setInput('landfill-density',String(baseline.landfill.compactedDensity));await open(cdp,until);await waitSnapshot(cdp,until,connected,'invalid raw draft repaired back to original')
 // A subsequent local edit also protects an applied model from stale revert.
 await pick(cdp,fixture);await ready(cdp,until,true);await click(cdp,'[data-oe-engineering-apply]');await checkApplied(cdp,until,document,document.project.id)
 await shut(cdp,until);await setInput('gas-collect','61');await open(cdp,until)
 const edited=await snapshot(cdp);await click(cdp,'[data-oe-engineering-revert]');await conflict(cdp,until);assert.deepEqual(await snapshot(cdp),edited)
 await shut(cdp,until);await setInput('gas-collect','63');await open(cdp,until);await click(cdp,'[data-oe-engineering-revert]');await restored(cdp,until,connected)
 assert.equal(await stored(cdp),initialStorage)
 pass('PR07 fresh raw tokens block stale apply and stale revert; valid imports can repair invalid local models, exact invalid drafts can be restored, and equal-value imports still declare edited assumptions')

 const wrong=join(profile,'engineering-false-results.openenviro'),tampered=join(profile,'engineering-tampered.openenviro')
 await writeFile(wrong,await rewriteArchivePart(fixtureBytes,'results.json',r=>{r.result.tables.gas.rows[1][2]+=1}))
 const parts=decodeProjectZip(fixtureBytes),changed=readProjectJson(parts['project.json']);changed.project.title+=' tampered';parts['project.json']=projectJsonBytes(changed);await writeFile(tampered,encodeProjectZip(parts))
 for(const path of [wrong,tampered]){await pick(cdp,fixture);await ready(cdp,until,true);await pick(cdp,path);await rejected(cdp,until);assert.deepEqual(await snapshot(cdp),connected);assert.equal(await stored(cdp),initialStorage)}
 await pick(cdp,fixture);await ready(cdp,until,true)
 pass('PR07 real file input rejects both altered payload bytes and correctly rehashed false annual gas results, clears stale previews and leaves the committed city, all local drafts and storage untouched')

 await layout({cdp,viewport,language,until,delay});await language('en');await viewport(view.width);await changeTheme(cdp,until,view.theme)
 await keyboard(cdp,until);await open(cdp,until);assert.equal((await review(cdp)).id,document.project.id,'Escape retains the uncommitted review');await shut(cdp,until)
 await cityMode(cdp,until,originalMode)
 assert.deepEqual(await snapshot(cdp),original,'All old independent drafts and source selectors return for the existing 138 checks');assert.equal(await stored(cdp),initialStorage)
 pass('PR07 24 language, theme and viewport states contain all review content and 44px controls; native modal focus and Escape work and the complete preexisting regression baseline is restored')
}

export async function verifyEngineeringWorkspaceOffline({cdp,viewport,language,until,pass,profile}){
 assert.equal(await cdp.eval('navigator.onLine'),false)
 await language('en');await viewport(1280)
 const original=await snapshot(cdp),originalMode=await mode(cdp),initialStorage=await stored(cdp)
 await cityMode(cdp,until,'Connected City');const connected=await snapshot(cdp)
 await open(cdp,until);await click(cdp,'[data-oe-engineering-capture]');await ready(cdp,until)
 const captured=await downloaded(cdp,until,join(profile,'engineering-offline-captured'))
 assert.equal(captured.inspection.document.landfill.compactedDensity,Number(await value(cdp,'landfill-density')));assert.equal(captured.inspection.document.gas.energy.installedCapacityKW,Number(await value(cdp,'gas-capacity'))*1000)
 const fixture=join(profile,'engineering-import.openenviro'),incoming=await verifyEngineeringArchiveBytes(await readFile(fixture))
 await pick(cdp,fixture);await ready(cdp,until,true);await checkReview(cdp,until,incoming.document,incoming.replay)
 assert.deepEqual(await snapshot(cdp),connected);assert.equal(await stored(cdp),initialStorage);assert.equal(await cdp.eval('navigator.onLine'),false)
 pass('PR07 cached engineering UI captures and exports the real connected models offline; actual archive import, integrity checks, numerical replay and all five annual tables work without implicit application or storage writes')
 await click(cdp,'[data-oe-engineering-apply]');await checkApplied(cdp,until,incoming.document,incoming.document.project.id)
 const applied=await downloaded(cdp,until,join(profile,'engineering-offline-applied'));assert.deepEqual(applied.inspection.document.landfill,incoming.document.landfill);assert.deepEqual(applied.inspection.document.gas,incoming.document.gas);assert.notEqual(applied.inspection.document.project.id,incoming.document.project.id)
 await click(cdp,'[data-oe-engineering-revert]');await restored(cdp,until,connected);await shut(cdp,until);await cityMode(cdp,until,originalMode)
 assert.deepEqual(await snapshot(cdp),original);assert.equal(await stored(cdp),initialStorage);assert.equal(await cdp.eval('navigator.onLine'),false)
 pass('PR07 explicit offline new-copy application updates actual landfill and gas controls, re-exports reproducible settings and guarded revert restores all original drafts, modes and provenance without saving records')
}

export async function selfTestEngineeringBrowserContract(){
 const {projection:_landfillProjection,...landfill}=syntheticLandfillScenario(),{projection:_gasProjection,...gas}=syntheticGasDefaults(),project=projectDocumentFromDraft(syntheticProjectDraft('medium','pr07-browser-contract'))
 const original=createEngineeringProject(project,landfill,gas),bytes=await encodeEngineeringArchive(original),inspection=await verifyEngineeringArchiveBytes(bytes)
 assert.deepEqual(await encodeEngineeringArchive(original),bytes,'Deterministic engineering archive');assert.deepEqual(inspection.document,original)
 const modified=importDocument(original),modifiedBytes=await encodeEngineeringArchive(modified),modifiedInspection=await verifyEngineeringArchiveBytes(modifiedBytes)
 assert.equal(modifiedInspection.document.landfill.sizingMode,'automatic');assert.equal(modifiedInspection.document.gas.potentialMode,'buswell')
 for(const [path] of [...flat(original.landfill,'landfill'),...flat(original.gas,'gas')])assert.ok(settingUnit(path))
 const wrong=await rewriteArchivePart(bytes,'results.json',r=>{r.result.tables.gas.rows[1][2]+=1});await assert.rejects(()=>inspectEngineeringArchive(wrong),/stored results do not reproduce/)
 const future=await rewriteArchivePart(bytes,'manifest.json',m=>{m.version=3});await assert.rejects(()=>inspectEngineeringArchive(future),/unsupported format/)
 const damaged=Buffer.from(bytes);damaged[45]^=1;await assert.rejects(()=>inspectEngineeringArchive(damaged))
 const parts=decodeProjectZip(bytes),changed=readProjectJson(parts['project.json']);changed.project.title+=' tampered';parts['project.json']=projectJsonBytes(changed);await assert.rejects(()=>inspectEngineeringArchive(encodeProjectZip(parts)),/SHA-256 or size mismatch/)
 assert.equal(PR07_BROWSER_CHECK_COUNT,8);assert.equal(PR07_ENGINEERING_ONLINE_CHECK_COUNT,6);assert.equal(PR07_ENGINEERING_OFFLINE_CHECK_COUNT,2)
 console.log('PR07 BROWSER CONTRACT SELF-TEST PASS: 8 additive checks; exact archive hashes, independent mass/capacity/gas equations, complete units, automatic/Buswell replay and rehashed false-result rejection')
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)&&process.argv.includes('--self-test'))await selfTestEngineeringBrowserContract()
