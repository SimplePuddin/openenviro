/** PR06 actual shared-project files, explicit commits, revision history and cached use. */
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {downloadProject,pickProject} from './project_archive_transport.mjs'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join,resolve,basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import {encodeProjectArchive,inspectProjectArchive} from '../packages/core/src/projectArchive.ts'
import {decodeProjectZip,encodeProjectZip,projectJsonBytes,readProjectJson,projectSha256} from '../packages/core/src/projectArchiveFormat.ts'
import {projectDocumentFromDraft,editProjectDocument} from '../packages/core/src/projectDocument.ts'
import {syntheticProjectDraft} from '../packages/core/src/projectStarter.ts'
import {newGuidedDraft} from '../apps/web/src/guidedProject.ts'
import {EXPERT_LABS,PR06_EXPERT_BROWSER_CHECK_COUNT,checkExpertStatuses} from './expert_defaults_browser_checks.mjs'

export const PR06_PROJECT_ONLINE_CHECK_COUNT=8
export const PR06_PROJECT_OFFLINE_CHECK_COUNT=2
export const PR06_BROWSER_CHECK_COUNT=PR06_EXPERT_BROWSER_CHECK_COUNT+PR06_PROJECT_ONLINE_CHECK_COUNT+PR06_PROJECT_OFFLINE_CHECK_COUNT
const lit=JSON.stringify
const root='[data-oe-project-workspace]'
const archiveFilename='openenviro-project.openenviro'
const checkpointKey='openenviro.shared-project.v1'
const guidedCheckpointKey='openenviro.guided-draft.v1'
const revisioned=value=>JSON.stringify({kind:'openenviro-local-checkpoint',schemaVersion:2,revision:randomUUID(),value})
function checkpoint(raw){
 const envelope=JSON.parse(raw)
 assert.equal(envelope.kind,'openenviro-local-checkpoint');assert.equal(envelope.schemaVersion,2)
 assert.match(envelope.revision,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
 assert.deepEqual(Object.keys(envelope).sort(),['kind','revision','schemaVersion','value'])
 return envelope
}
function renewed(before,after){
 const old=checkpoint(before),next=checkpoint(after)
 assert.notEqual(next.revision,old.revision);assert.deepEqual(next.value,old.value)
}
// A distinct same-origin Window uses the native lock manager and shared storage.
// No network, no mocked application state, and no unlocked writer in this fixture.
async function holdCheckpoint(cdp,key,raw){
 await cdp.eval(`(async()=>{const frame=document.createElement('iframe');frame.hidden=true;document.body.append(frame);const other=frame.contentWindow;let release,entered;const gate=new Promise(r=>release=r),ready=new Promise(r=>entered=r);const task=other.navigator.locks.request(${lit(key)},async()=>{entered();await gate;other.localStorage.setItem(${lit(key)},${lit(raw)})});window.__oeCheckpointRelease=async()=>{release();try{await task}finally{frame.remove();delete window.__oeCheckpointRelease}};await Promise.race([ready,task.then(()=>{throw Error('Competing lock finished before release')})]);return true})()`)
}
const releaseCheckpoint=cdp=>cdp.eval(`(async()=>{await window.__oeCheckpointRelease();return true})()`)
const saveReady=(cdp,until,selector)=>until(()=>cdp.eval(`!document.querySelector(${lit(selector)}).disabled`),'checkpoint save settled')
const projectSaved=(cdp,until)=>until(()=>cdp.eval(`!document.querySelector('[data-oe-project-save]').disabled&&Array.from(document.querySelectorAll('[data-oe-project-workspace] [role="status"]')).some(e=>e.textContent==='Preview saved in this browser.')`),'actual project save notice')
const parameterKeys=['baseYear','basePopulation','annualPopulationGrowth','startYear','endYear','designYear','baseWasteRate','annualWasteRateGrowth','recyclingFraction','compostFractionOfResidual','compostRejectFraction','daysInYear']
const parameterUnits={baseYear:'year',basePopulation:'person',annualPopulationGrowth:'fraction/year',startYear:'year',endYear:'year',designYear:'year',baseWasteRate:'kg/person/day',annualWasteRateGrowth:'fraction/year',recyclingFraction:'fraction',compostFractionOfResidual:'fraction',compostRejectFraction:'fraction',daysInYear:'day/year'}
const summaryKeys=['population','dailyGenerated','annualGenerated','annualLandfill','lifetimeLandfill','operatingYears']
const click=(cdp,selector)=>cdp.eval(`(()=>{const b=document.querySelector(${lit(selector)});if(!b||b.disabled)throw Error('Unavailable PR06 action '+${lit(selector)});b.click();return true})()`)
const value=(cdp,id)=>cdp.eval(`document.getElementById(${lit(id)})?.value`)
const stored=cdp=>cdp.eval(`JSON.stringify(Object.fromEntries(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])))`)
const independent=cdp=>cdp.eval(`JSON.stringify([...document.querySelectorAll(':is(#population-lab,#waste-lab,#waste-characterization,#fleet-lab,#compost-lab,#landfill-lab,#gas-lab) :is(input,textarea,select)')].map(e=>[e.id,e.name,e.getAttribute('aria-label'),e.type,e.value,e.checked]))`)
const active=cdp=>cdp.eval(`({name:document.querySelector('.oe-library-active strong')?.textContent,city:document.querySelector('.oe-library-active span')?.textContent,country:document.getElementById('city-country')?.value,population:document.getElementById('city-basePopulation')?.value,rate:document.getElementById('city-baseWasteRate')?.value,library:localStorage.getItem('openenviro.city-scenarios.v1')})`)
const project=cdp=>cdp.eval(`(()=>{const p=document.querySelector(${lit(root)});if(!p)return null;const preview=p.querySelector('[data-oe-project-preview]'),incoming=p.querySelector('[data-oe-project-import-preview]');return {revision:Number(p.getAttribute('data-oe-project-revision')??p.querySelector('[data-oe-project-revision]')?.getAttribute('data-oe-project-revision')),status:preview?.dataset.oeProjectPreview,dirty:p.dataset.oeProjectDirty,fields:Object.fromEntries([...p.querySelectorAll('[data-oe-project-field]')].map(e=>[e.dataset.oeProjectField,e.value])),sources:Object.fromEntries([...p.querySelectorAll('[data-oe-project-source]')].map(e=>[e.dataset.oeProjectSource,e.textContent.trim()])),results:Object.fromEntries([...p.querySelectorAll('[data-oe-project-result]')].map(e=>[e.dataset.oeProjectResult,Number(e.dataset.value)])),applyDisabled:p.querySelector('[data-oe-project-apply]')?.disabled,exportDisabled:p.querySelector('[data-oe-project-export]')?.disabled,error:p.querySelector('[data-oe-project-error]')?.textContent??null,incoming:incoming?{status:incoming.dataset.oeProjectImportPreview,integrity:incoming.dataset.integrity,resultStatus:incoming.dataset.resultStatus,liveStatus:incoming.dataset.liveStatus,id:incoming.dataset.projectId,revision:Number(incoming.dataset.projectRevision)}:null}})()`)
const close=(a,b,label='number')=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=1e-7+1e-10*Math.max(Math.abs(a),Math.abs(b)),`${label}: ${a} != ${b}`)
const confirmClick=(cdp,selector,choice)=>cdp.eval(`(()=>{const old=window.confirm;try{window.confirm=()=>${choice};const e=document.querySelector(${lit(selector)});if(!e||e.disabled)throw Error('Unavailable PR06 confirm action');e.click();return true}finally{window.confirm=old}})()`)
// The same approved online file is selected again after the offline reload.
const originalDownloads=new Map()
async function pick(cdp,path){
 const original=originalDownloads.get(path)
 if(basename(path)===archiveFilename)
  assert.ok(original,'Missing original project download')
 await pickProject(cdp,path,original??await readFile(path))
}
async function open(cdp,until){
 if(!await cdp.eval(`!!document.querySelector(${lit(root)})?.getClientRects().length`))await click(cdp,'[data-oe-project-open]')
 await until(()=>cdp.eval(`document.querySelector(${lit(root)})?.dataset.oeProjectWorkspace==='READY'&&!!document.querySelector(${lit(root)})?.getClientRects().length`),'lazy shared project workspace ready')
}
async function waitProject(cdp,until,status='READY') {return until(async()=>{const p=await project(cdp);return p?.status===status?p:false},'shared project preview '+status)}
async function downloaded(cdp,until,dir,expectedStatus='READY'){
 const {bytes,path}=await downloadProject(cdp,dir,()=>click(cdp,'[data-oe-project-export]'))
 const inspection=await verifyArchiveBytes(bytes,expectedStatus)
 originalDownloads.set(path,Buffer.from(bytes))
 return {bytes,inspection,path}
}

/** Independent digest verification over the exact downloaded UTF-8 member bytes. */
export async function verifyArchiveBytes(bytes,expectedStatus='READY'){
 const parts=decodeProjectZip(bytes),names=Object.keys(parts)
 assert.deepEqual(names,['manifest.json','project.json','results.json'])
 const manifest=readProjectJson(parts['manifest.json'])
 assert.equal(manifest.format,'openenviro-project-archive');assert.equal(manifest.scope,'shared-city-parameters-v1');assert.equal(manifest.compression,'STORE');assert.equal(manifest.version,1)
 assert.deepEqual(manifest.entries.map(e=>e.name),['project.json','results.json'])
 for(const entry of manifest.entries){assert.equal(entry.bytes,parts[entry.name].length);assert.equal(entry.sha256,createHash('sha256').update(parts[entry.name]).digest('hex'))}
 const inspected=await inspectProjectArchive(bytes)
 assert.equal(inspected.integrity,'CHECKED');assert.equal(inspected.resultStatus,'REPRODUCED')
 assert.deepEqual(Object.keys(inspected.document.parameters).sort(),[...parameterKeys].sort())
 assert.equal(inspected.document.kind,'openenviro-project');assert.equal(inspected.document.schemaVersion,1)
 assert.equal(inspected.replay.status,expectedStatus)
 if(expectedStatus==='READY')assert.equal(inspected.replay.annual.length,inspected.replay.summary.operatingYears)
 else{assert.equal(inspected.replay.summary,null);assert.equal(inspected.replay.annual,null);assert.equal(inspected.replay.labInputs,null)}
 return inspected
}

/** Deliberately recompute integrity after changing results: replay must still fail. */
export async function rewriteArchivePart(bytes,name,edit){
 const parts=decodeProjectZip(bytes),value=readProjectJson(parts[name]);edit(value);parts[name]=projectJsonBytes(value)
 if(name!=='manifest.json'){
  const manifest=readProjectJson(parts['manifest.json']),entry=manifest.entries.find(e=>e.name===name)
  entry.bytes=parts[name].length;entry.sha256=await projectSha256(parts[name]);parts['manifest.json']=projectJsonBytes(manifest)
 }
 return encodeProjectZip(parts)
}

export function independentSharedSummary(document){
 const v=Object.fromEntries(Object.entries(document.parameters).map(([key,p])=>[key,p.value]))
 const row=year=>{const population=v.basePopulation*(1+v.annualPopulationGrowth)**(year-v.baseYear),rate=v.baseWasteRate*(1+v.annualWasteRateGrowth)**(year-v.baseYear),dailyGenerated=population*rate/1000,annualGenerated=dailyGenerated*v.daysInYear,annualLandfill=annualGenerated*(1-v.recyclingFraction)*(1-v.compostFractionOfResidual+v.compostFractionOfResidual*v.compostRejectFraction);return {population,dailyGenerated,annualGenerated,annualLandfill}}
 const selected=row(v.designYear),annual=Array.from({length:v.endYear-v.startYear+1},(_,i)=>row(v.startYear+i))
 return {...selected,lifetimeLandfill:annual.reduce((s,r)=>s+r.annualLandfill,0),operatingYears:annual.length}
}
function matchesSummary(actual,document){const expected=independentSharedSummary(document);assert.deepEqual(Object.keys(actual).sort(),[...summaryKeys].sort());for(const key of summaryKeys)close(actual[key],expected[key],key)}

// The online/offline runners below use the actual UI contract, not injected application state.
const withoutCheckpoint=raw=>Object.fromEntries(Object.entries(JSON.parse(raw)).filter(([key])=>key!==checkpointKey))
async function edit(cdp,setInput,until,key,text){const id=['title','city','country'].includes(key)?'oe-project-identity-'+key:'oe-project-'+key;await setInput(id,text);await until(async()=>await value(cdp,id)===text,'project draft '+key+' = '+text)}
async function shut(cdp,until){await click(cdp,'[data-oe-project-close]');await until(()=>cdp.eval(`!document.querySelector(${lit(root)})?.getClientRects().length`),'project workspace closed')}
async function incoming(cdp,until){
 let last
 try{
  const state=await until(async()=>{
   const p=await project(cdp)
   last={error:p?.error,integrity:p?.incoming?.integrity,result:p?.incoming?.resultStatus}
   return p?.error||(p?.incoming?.integrity==='CHECKED'&&p.incoming.resultStatus==='REPRODUCED')?p:false
  },'archive file independently inspected')
  assert.equal(state.error,null,'Editor rejected the selected archive')
  return state.incoming
 }catch(error){
  throw Error(error.message+' · project import '+JSON.stringify(last),{cause:error})
 }
}
async function checkIncomingParameters(cdp,document){
 await cdp.eval(`(()=>{const d=document.querySelector('[data-oe-project-import-details]');if(!d)throw Error('Missing incoming parameter review');d.open=true;return true})()`)
 const rows=await cdp.eval(`([...document.querySelectorAll('[data-oe-project-import-parameter]')].map(e=>({key:e.dataset.oeProjectImportParameter,value:e.dataset.value==='null'?null:Number(e.dataset.value),source:e.dataset.source,label:e.querySelector('dt')?.textContent,valueText:e.querySelector('dd')?.textContent})))`)
 assert.deepEqual(rows.map(r=>r.key).sort(),[...parameterKeys].sort(),'All incoming values are reviewable before Apply')
 for(const row of rows){const p=document.parameters[row.key];assert.equal(row.value,p.value,row.key+' incoming value');assert.equal(row.source,p.source,row.key+' incoming source');assert.ok(row.label.includes('('+parameterUnits[row.key]+')'),row.key+' explicit canonical unit');assert.ok(row.valueText.includes(p.sourceId??'—'),row.key+' traceable incoming source declaration')}
}
async function rejected(cdp,until){return until(async()=>{const p=await project(cdp);return p?.error&&!p.incoming?p:false},'archive error without stale preview')}
async function changeTheme(cdp,until,theme){await cdp.eval(`(()=>{const s=document.getElementById('oe-theme-select');s.value=${lit(theme)};s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);await until(()=>cdp.eval(`document.documentElement.dataset.oeTheme===${lit(theme)}`),'project theme '+theme)}
async function screenshot(cdp,name){const dir=process.env.OPENENVIRO_DESIGN_SCREENSHOTS;if(!dir)return;await mkdir(resolve(dir),{recursive:true});await cdp.eval(`(()=>{const p=document.querySelector(${lit(root)});(p.closest('dialog')||p).scrollTop=0;return true})()`);const shot=await cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await writeFile(join(resolve(dir),name),Buffer.from(shot.data,'base64'))}
async function projectLayout({cdp,viewport,language,until,delay}){
 let checked=0
 for(const theme of ['dark','light']){
  await changeTheme(cdp,until,theme)
  for(const lang of ['en','tr','de']){
   await language(lang)
   for(const width of [320,390,768,1440]){
    await viewport(width);await delay(60)
    for(const state of ['closed','open','sources']){
     if(state==='closed')await shut(cdp,until)
     else{
      await open(cdp,until)
      await cdp.eval(`(()=>{for(const selector of ['[data-oe-project-provenance]','[data-oe-project-import-details]']){const d=document.querySelector(selector);if(!d)throw Error('Missing source disclosure '+selector);d.open=${state==='sources'}}return true})()`)
     }
     const sizes=await cdp.eval(`(()=>{
      const page=document.documentElement,p=document.querySelector(${lit(root)}),dialog=p?.closest('dialog')||p;
      const bounds=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,w:r.width,h:r.height}};
      const visible=e=>{if(!e.getClientRects().length)return false;for(let a=e.parentElement;a;a=a.parentElement)if(a.tagName==='DETAILS'&&!a.open&&!a.querySelector(':scope>summary')?.contains(e))return false;return true};
      const controls=[...p.querySelectorAll('button,input,select,summary,a')].filter(visible).map(e=>{const r=bounds(e),target=e.type==='file'&&r.h<44?e.labels?.[0]:e;return {name:e.id||e.textContent.slice(0,50),...bounds(target||e)}});
      return {width:page.clientWidth,scroll:page.scrollWidth,visible:visible(p),dialog:bounds(dialog),client:dialog.clientWidth,inside:dialog.scrollWidth,controls,entry:bounds(document.querySelector('[data-oe-project-open]')),sourceOpen:p.querySelector('[data-oe-project-provenance]')?.open,incomingOpen:p.querySelector('[data-oe-project-import-details]')?.open,fields:p.querySelectorAll('[data-oe-project-field]').length,incomingFields:p.querySelectorAll('[data-oe-project-import-parameter]').length}
     })()`)
     const label=theme+'/'+lang+'/'+width+'/'+state
     assert.ok(sizes.width>0&&sizes.scroll<=sizes.width+2,label+': '+JSON.stringify(sizes))
     if(state==='closed'){
      assert.equal(sizes.visible,false,label+' hidden modal');assert.ok(sizes.entry.w>=44&&sizes.entry.h>=44,label+' entry target')
     }else{
      assert.equal(sizes.visible,true);assert.equal(sizes.fields,12);assert.equal(sizes.incomingFields,12);assert.equal(sizes.sourceOpen,state==='sources');assert.equal(sizes.incomingOpen,state==='sources')
      assert.ok(sizes.dialog.left>=-2&&sizes.dialog.right<=sizes.width+2&&sizes.inside<=sizes.client+2,label+' contained dialog: '+JSON.stringify(sizes))
      assert.ok(sizes.controls.length>=18&&sizes.controls.every(e=>e.w>=43.99&&e.h>=43.99&&e.left>=-2&&e.right<=sizes.width+2),label+' 44px contained controls: '+JSON.stringify(sizes.controls))
     }
     if(theme==='dark'&&lang==='en'&&width===1440&&state==='open')await screenshot(cdp,'project-workspace-en.png')
     if(theme==='light'&&lang==='tr'&&width===390&&state==='sources')await screenshot(cdp,'project-preview-tr-mobile.png')
     checked++
    }
   }
  }
 }
 assert.equal(checked,72)
}

export async function verifyProjectWorkspace({cdp,viewport,language,setInput,until,pass,delay,profile}){
 await language('en')
 const originalView=await cdp.eval(`({width:innerWidth,theme:document.getElementById('oe-theme-select').value})`)
 // Establish the selected theme through its real UI before the storage baseline;
 // the later theme matrix legitimately persists the user's selected preference.
 await changeTheme(cdp,until,originalView.theme)
 const original=await active(cdp),labs=await independent(cdp),initialStorage=await stored(cdp)
 assert.equal(original.name,'Medium City (synthetic)')
 await open(cdp,until);await click(cdp,'[data-oe-project-capture]')
 let initial=await waitProject(cdp,until)
 assert.ok(Number.isSafeInteger(initial.revision)&&initial.revision>=1)
 assert.equal(initial.dirty,'false')
 assert.deepEqual(Object.keys(initial.fields).sort(),[...parameterKeys].sort())
 assert.deepEqual(Object.keys(initial.sources).sort(),[...parameterKeys].sort())
 assert.ok(Object.values(initial.sources).every(s=>s==='synthetic'))
 // OE-130 external proposal: actual export supplies the complete active-document digest.
 const proposalBase=await downloaded(cdp,until,join(profile,'oe-pr37e-base'))
 const base=proposalBase.inspection.document,baseRevision=base.revision
 const proposedPath=join(profile,'oe-pr37e-base','change.oeproposal')
 const proposal={kind:'openenviro-city-proposal',schemaVersion:1,baseSha256:createHash('sha256').update(decodeProjectZip(proposalBase.bytes)['project.json']).digest('hex'),edits:{baseWasteRate:'1.2'}}
 await writeFile(proposedPath,JSON.stringify(proposal));await pick(cdp,proposedPath)
 const proposalReady=()=>until(async()=>{const p=await project(cdp);return p?.incoming?.integrity==='PROPOSAL'&&p.incoming.resultStatus==='COMPUTED'&&p.incoming.liveStatus==='READY'?p.incoming:false},'external proposal independently calculated')
 const firstProposal=await proposalReady();assert.equal(firstProposal.id,base.id);assert.equal(firstProposal.revision,baseRevision+1)
 assert.equal(await cdp.eval(`document.querySelector('[data-oe-project-import-details]').open`),true)
 assert.match(await cdp.eval(`document.querySelector('[data-oe-project-import-parameter="baseWasteRate"] dd').textContent`),/0\.95 → 1\.2/)
 const independentDaily=base.parameters.basePopulation.value*(1+base.parameters.annualPopulationGrowth.value)**(base.parameters.designYear.value-base.parameters.baseYear.value)*1.2/1000
 close(await cdp.eval(`Number(document.querySelector('[data-oe-proposal-daily]').dataset.oeProposalDaily)`),independentDaily,'external proposal independent daily result')
 assert.deepEqual(await active(cdp),original);assert.equal(await independent(cdp),labs);assert.equal(await stored(cdp),initialStorage)
 // Existing unsaved project edits are preserved; the proposal cannot overwrite them.
 await edit(cdp,setInput,until,'baseWasteRate','1.4');await waitProject(cdp,until)
 assert.equal(await cdp.eval(`document.querySelector('[data-oe-project-import-apply]').disabled`),true)
 assert.equal((await project(cdp)).fields.baseWasteRate,'1.4')
 await click(cdp,'[data-oe-project-capture]');await waitProject(cdp,until)
 await pick(cdp,proposedPath);await proposalReady()
 await setInput('oe-city-scenario-name','Unsaved external proposal test')
 await confirmClick(cdp,'[data-oe-project-import-apply]',false);assert.deepEqual(await active(cdp),original)
 assert.equal(await value(cdp,'oe-city-scenario-name'),'Unsaved external proposal test')
 await confirmClick(cdp,'[data-oe-project-import-apply]',true)
 await until(async()=>{const a=await active(cdp);return a.rate==='1.2'},'external proposal explicitly applied')
 const proposalApplied=await downloaded(cdp,until,join(profile,'oe-pr37e-applied'))
 assert.equal(proposalApplied.inspection.document.id,base.id);assert.equal(proposalApplied.inspection.document.revision,baseRevision+1)
 assert.equal(proposalApplied.inspection.document.parameters.baseWasteRate.source,'user')
 assert.deepEqual(proposalApplied.inspection.document.parameters.basePopulation,base.parameters.basePopulation)
 await click(cdp,'[data-oe-project-undo]');await until(async()=>{const a=await active(cdp);return a.rate===original.rate},'external proposal undo')
 await pick(cdp,proposedPath);await rejected(cdp,until)
 assert.deepEqual(await active(cdp),original);assert.equal(await independent(cdp),labs);assert.equal(await stored(cdp),initialStorage)
 await click(cdp,'[data-oe-project-capture]');initial=await waitProject(cdp,until)
 // OE-120 numeric contract: exercise the real editor and exact archive bytes before the existing flow.
 await edit(cdp,setInput,until,'recyclingFraction','30.000000000000004');await waitProject(cdp,until)
 const precise=await downloaded(cdp,until,join(profile,'oe-pr36b-precision'))
 assert.equal(precise.inspection.document.parameters.recyclingFraction.value,0.30000000000000004)
 assert.equal(precise.inspection.document.parameters.recyclingFraction.source,'user')
 await edit(cdp,setInput,until,'recyclingFraction','5e-324')
 const underflow=await waitProject(cdp,until,'INVALID');assert.equal(underflow.applyDisabled,true);assert.equal(underflow.exportDisabled,true);assert.deepEqual(underflow.results,{})
 await click(cdp,'[data-oe-project-capture]');const recovered=await waitProject(cdp,until)
 assert.deepEqual(recovered.fields,initial.fields);assert.deepEqual(recovered.sources,initial.sources);assert.deepEqual(recovered.results,initial.results)
 // A representable input may still lose a positive flow inside the historical solver.
 await edit(cdp,setInput,until,'baseWasteRate','5e-324')
 const lost=await waitProject(cdp,until,'INVALID');assert.equal(lost.applyDisabled,true);assert.equal(lost.exportDisabled,true);assert.deepEqual(lost.results,{})
 await click(cdp,'[data-oe-project-capture]');await waitProject(cdp,until)
 // Old V1 files remain inspectable but cannot activate a rejected live result.
 const legacyLost=editProjectDocument(projectDocumentFromDraft(syntheticProjectDraft('medium','oe36c-legacy-loss')),{baseWasteRate:Number.MIN_VALUE})
 const lostPath=join(profile,'oe-pr36b-precision','legacy-lost.openenviro')
 const lostBytes=await encodeProjectArchive(legacyLost);assert.equal((await verifyArchiveBytes(lostBytes)).replay.summary.dailyGenerated,0)
 await writeFile(lostPath,lostBytes);await pick(cdp,lostPath);const oldFile=await incoming(cdp,until);assert.equal(oldFile.liveStatus,'INVALID')
 assert.equal(await cdp.eval(`document.querySelector('[data-oe-project-import-apply]').disabled`),true)
 await click(cdp,'[data-oe-project-import-edit]');const oldDraft=await waitProject(cdp,until,'INVALID');assert.equal(oldDraft.exportDisabled,true);assert.deepEqual(oldDraft.results,{})
 await click(cdp,'[data-oe-project-capture]');await waitProject(cdp,until)
 assert.deepEqual(await active(cdp),original);assert.equal(await stored(cdp),initialStorage)
 await edit(cdp,setInput,until,'title','PR06 QA Örnek München')
 await edit(cdp,setInput,until,'baseWasteRate','1.25')
 const draft=await waitProject(cdp,until)
 assert.equal(draft.dirty,'true');assert.equal(draft.revision,initial.revision)
 assert.equal(draft.sources.baseWasteRate,'user');assert.equal(draft.sources.basePopulation,'synthetic')
 close(draft.results.dailyGenerated,250000*1.01**20*1.25/1000)
 assert.deepEqual(await active(cdp),original);assert.equal(await independent(cdp),labs);assert.equal(await stored(cdp),initialStorage)
 pass('PR06 twelve typed project parameters retain granular source declarations; edited preview recomputes without changing the city, expert drafts or storage')

 await edit(cdp,setInput,until,'baseWasteRate','')
 const missing=await waitProject(cdp,until,'MISSING_INPUT')
 assert.equal(missing.sources.baseWasteRate,'missing');assert.equal(missing.applyDisabled,true);assert.deepEqual(missing.results,{})
 const blank=await downloaded(cdp,until,join(profile,'oe-pr06-missing'),'MISSING_INPUT')
 assert.equal(blank.inspection.document.parameters.baseWasteRate.value,null);assert.equal(blank.inspection.document.parameters.baseWasteRate.source,'missing')
 await pick(cdp,blank.path);await incoming(cdp,until);await checkIncomingParameters(cdp,blank.inspection.document)
 assert.ok(await cdp.eval(`document.querySelector('[data-oe-project-import-apply]').disabled`),'An incomplete incoming file cannot be applied')
 await click(cdp,'[data-oe-project-import-edit]')
 const editableMissing=await waitProject(cdp,until,'MISSING_INPUT')
 assert.equal(editableMissing.incoming,null);assert.equal(editableMissing.fields.baseWasteRate,'');assert.equal(editableMissing.sources.baseWasteRate,'missing');assert.equal(editableMissing.applyDisabled,true)
 assert.deepEqual(await active(cdp),original);assert.equal(await independent(cdp),labs);assert.equal(await stored(cdp),initialStorage)
 await edit(cdp,setInput,until,'baseWasteRate','1.25');await waitProject(cdp,until)
 const completed=await downloaded(cdp,until,join(profile,'oe-pr06-completed'))
 assert.notEqual(completed.inspection.document.id,blank.inspection.document.id,'Editing a partial import creates a separate project identity')
 assert.equal(completed.inspection.document.parameters.baseWasteRate.value,1.25);assert.equal(completed.inspection.document.parameters.baseWasteRate.source,'user')
 for(const key of parameterKeys.filter(k=>k!=='baseWasteRate'))assert.deepEqual(completed.inspection.document.parameters[key],blank.inspection.document.parameters[key],key+' partial-import source/value preservation')
 for(const source of blank.inspection.document.sources)assert.deepEqual(completed.inspection.document.sources.find(s=>s.id===source.id),source,'Original source declaration retained')
 assert.deepEqual(await active(cdp),original);assert.equal(await independent(cdp),labs);assert.equal(await stored(cdp),initialStorage)
 await edit(cdp,setInput,until,'baseWasteRate','-1')
 const invalid=await waitProject(cdp,until,'INVALID');assert.equal(invalid.applyDisabled,true);assert.equal(invalid.exportDisabled,true);assert.deepEqual(invalid.results,{})
 await edit(cdp,setInput,until,'baseWasteRate','0')
 const zero=await waitProject(cdp,until);assert.equal(zero.results.dailyGenerated,0);assert.equal(zero.results.lifetimeLandfill,0)
 await edit(cdp,setInput,until,'baseWasteRate','1.25');await waitProject(cdp,until)
 assert.deepEqual(await active(cdp),original);assert.equal(await stored(cdp),initialStorage)
 pass('PR06 missing archives become editable new copies without implicit apply; null, invalid and zero remain distinct and untouched source values survive completion')

 await setInput('oe-city-scenario-name','Keep unapplied city draft')
 await confirmClick(cdp,'[data-oe-project-apply]',false)
 assert.equal(await value(cdp,'oe-city-scenario-name'),'Keep unapplied city draft');assert.deepEqual(await active(cdp),original)
 await confirmClick(cdp,'[data-oe-project-apply]',true)
 await until(async()=>{const a=await active(cdp);return a.name==='PR06 QA Örnek München'&&a.rate==='1.25'},'explicit project apply')
 const appliedRevision=(await project(cdp)).revision;assert.ok(appliedRevision>initial.revision)
 await click(cdp,'[data-oe-project-undo]');await until(async()=>{const a=await active(cdp);return a.name===original.name&&a.rate===original.rate},'undo shared commit')
 const undoRevision=(await project(cdp)).revision;assert.ok(undoRevision>appliedRevision)
 await click(cdp,'[data-oe-project-redo]');await until(async()=>{const a=await active(cdp);return a.name==='PR06 QA Örnek München'&&a.rate==='1.25'},'redo shared commit')
 assert.ok((await project(cdp)).revision>undoRevision);assert.equal(await independent(cdp),labs)
 // OE-130: a real edit in the expert form must invalidate the older preview.
 await edit(cdp,setInput,until,'baseWasteRate','1.75');await waitProject(cdp,until)
 await pick(cdp,precise.path);await incoming(cdp,until)
 assert.equal(await cdp.eval(`document.querySelector('[data-oe-project-import-apply]').disabled`),false)
 await shut(cdp,until)
 await setInput('city-baseWasteRate','1.35')
 await click(cdp,'#city-scenario form button[type=submit]')
 await until(async()=>{const a=await active(cdp);return a.rate==='1.35'},'newer expert revision')
 await open(cdp,until);const stale=await waitProject(cdp,until)
 assert.equal(stale.fields.baseWasteRate,'1.75');assert.equal(stale.applyDisabled,true)
 assert.equal(await cdp.eval(`document.querySelector('[data-oe-project-import-apply]').disabled`),true)
 await click(cdp,'[data-oe-project-capture]');const fresh=await waitProject(cdp,until);assert.equal(fresh.fields.baseWasteRate,'1.35');assert.equal(fresh.applyDisabled,false)
 await click(cdp,'[data-oe-project-undo]');await until(async()=>{const a=await active(cdp);return a.rate==='1.25'},'undo newer expert revision')
 assert.equal(await independent(cdp),labs);assert.equal(await stored(cdp),initialStorage)
 pass('PR06 city dirty-edit guard declines safely; explicit apply, undo and redo change the shared result with monotonic revisions and preserve expert inputs')

 await click(cdp,'[data-oe-project-capture]');await waitProject(cdp,until)
 await edit(cdp,setInput,until,'baseWasteRate','1.5');await waitProject(cdp,until)
 const archive=await downloaded(cdp,until,join(profile,'oe-pr06-online'))
 const document=archive.inspection.document
 assert.equal(document.title,'PR06 QA Örnek München');assert.equal(document.parameters.baseWasteRate.value,1.5);assert.equal(document.parameters.baseWasteRate.source,'user')
 assert.equal(document.parameters.basePopulation.source,'synthetic');matchesSummary((await project(cdp)).results,document);matchesSummary(archive.inspection.replay.summary,document)
 assert.equal((await active(cdp)).rate,'1.25','Export preview must not implicitly apply its 1.5 rate')
 assert.equal(await independent(cdp),labs);assert.equal(await stored(cdp),initialStorage)
 pass('PR06 actual preview archive has exactly three bounded files, exact SHA-256 bytes, source/model identity and independently reproduced annual mass results without implicit apply')

 const beforeImport=await active(cdp),beforeImportStorage=await stored(cdp)
 await pick(cdp,archive.path);const valid=await incoming(cdp,until)
 assert.equal(valid.id,document.id);assert.equal(valid.revision,document.revision)
 await checkIncomingParameters(cdp,document)
 assert.deepEqual(await active(cdp),beforeImport);assert.equal(await independent(cdp),labs);assert.equal(await stored(cdp),beforeImportStorage)
 const falseFile=join(profile,'oe-pr06-online','false-results.openenviro')
 await writeFile(falseFile,await rewriteArchivePart(archive.bytes,'results.json',r=>{r.summary.dailyGenerated+=1}))
 await pick(cdp,falseFile);await rejected(cdp,until)
 const futureFile=join(profile,'oe-pr06-online','future.openenviro')
 await writeFile(futureFile,await rewriteArchivePart(archive.bytes,'manifest.json',m=>{m.version=2}))
 await pick(cdp,futureFile);await rejected(cdp,until)
 assert.deepEqual(await active(cdp),beforeImport);assert.equal(await independent(cdp),labs);assert.equal(await stored(cdp),beforeImportStorage)
 await pick(cdp,archive.path);await incoming(cdp,until)
 pass('PR06 actual file import is read-only; rehashed false results and unknown versions are rejected and clear the previous preview without changing any workspace')

 await setInput('oe-city-scenario-name','Keep city draft during import')
 await confirmClick(cdp,'[data-oe-project-import-apply]',false)
 assert.equal(await value(cdp,'oe-city-scenario-name'),'Keep city draft during import');assert.deepEqual(await active(cdp),beforeImport);assert.ok((await project(cdp)).incoming)
 await confirmClick(cdp,'[data-oe-project-import-apply]',true)
 await until(async()=>{const a=await active(cdp);return a.name===document.title&&a.rate==='1.5'},'explicit import as new project copy')
 await click(cdp,'[data-oe-project-capture]');await waitProject(cdp,until)
 const imported=await downloaded(cdp,until,join(profile,'oe-pr06-imported'))
 assert.notEqual(imported.inspection.document.id,document.id,'Import must fork a new project identity')
 assert.deepEqual(imported.inspection.document.parameters,document.parameters)
 await click(cdp,'[data-oe-project-save]')
 let savedRaw=await until(()=>cdp.eval(`localStorage.getItem(${lit(checkpointKey)})`),'explicit local project checkpoint')
 await projectSaved(cdp,until)
 assert.deepEqual(checkpoint(savedRaw).value,imported.inspection.document)
 const competingValue={...checkpoint(savedRaw).value,title:'PR37B competing preview'}
 let competingRaw=revisioned(competingValue)
 await holdCheckpoint(cdp,checkpointKey,competingRaw)
 try{
  await click(cdp,'[data-oe-project-save]');await until(async()=>{const p=await project(cdp);return p.error?.startsWith('Not saved')},'busy native checkpoint lock refuses actual UI save')
  await saveReady(cdp,until,'[data-oe-project-save]');assert.equal(await cdp.eval(`localStorage.getItem(${lit(checkpointKey)})`),savedRaw)
 }finally{await releaseCheckpoint(cdp)}
 assert.equal(await cdp.eval(`localStorage.getItem(${lit(checkpointKey)})`),competingRaw)
 await click(cdp,'[data-oe-project-save]');await saveReady(cdp,until,'[data-oe-project-save]')
 await until(async()=>{const p=await project(cdp);return p.error?.startsWith('Not saved')},'stale checkpoint refuses save after competing lock released')
 assert.equal(await value(cdp,'oe-project-identity-title'),imported.inspection.document.title);assert.equal(await cdp.eval(`localStorage.getItem(${lit(checkpointKey)})`),competingRaw)
 // A-B-A: the other participating writer restores exactly the old document,
 // but its newly issued checkpoint revision must prevent the stale UI save.
 const restoredRaw=revisioned(checkpoint(savedRaw).value)
 renewed(savedRaw,restoredRaw)
 await holdCheckpoint(cdp,checkpointKey,restoredRaw);await releaseCheckpoint(cdp)
 await click(cdp,'[data-oe-project-save]');await saveReady(cdp,until,'[data-oe-project-save]')
 await until(async()=>{const p=await project(cdp);return p.error?.startsWith('Not saved')},'same-content ABA still refuses stale save')
 assert.equal(await cdp.eval(`localStorage.getItem(${lit(checkpointKey)})`),restoredRaw)
 competingRaw=revisioned(competingValue)
 await holdCheckpoint(cdp,checkpointKey,competingRaw);await releaseCheckpoint(cdp)
 await click(cdp,'[data-oe-project-resume]');await until(async()=>await value(cdp,'oe-project-identity-title')==='PR37B competing preview','explicit resume of competing preview')
 assert.equal((await active(cdp)).name,imported.inspection.document.title)
 await click(cdp,'[data-oe-project-save]');await projectSaved(cdp,until);assert.equal((await project(cdp)).error,null)
 renewed(competingRaw,await cdp.eval(`localStorage.getItem(${lit(checkpointKey)})`))
 // Restore original historical test fixture with a fresh storage revision.
 savedRaw=revisioned(checkpoint(savedRaw).value)
 await holdCheckpoint(cdp,checkpointKey,savedRaw);await releaseCheckpoint(cdp)
 await click(cdp,'[data-oe-project-resume]');await until(async()=>await value(cdp,'oe-project-identity-title')===imported.inspection.document.title,'restore original checkpoint preview only')
 assert.deepEqual(withoutCheckpoint(await stored(cdp)),withoutCheckpoint(initialStorage));assert.equal((await active(cdp)).library,original.library);assert.equal(await independent(cdp),labs)
 await writeFile(join(profile,'oe-pr06-online','saved-document.json'),JSON.stringify(imported.inspection.document),'utf8')
 await writeFile(join(profile,'oe-pr06-online','saved-checkpoint.txt'),savedRaw,'utf8')
 pass('PR06 import apply respects dirty drafts, creates a new project identity, and explicitly saves a separate resumable checkpoint without altering the legacy library')

 await pick(cdp,archive.path);await incoming(cdp,until)
 await projectLayout({cdp,viewport,language,until,delay})
 await language('en');await viewport(originalView.width);await changeTheme(cdp,until,originalView.theme)
 await click(cdp,'[data-oe-project-import-cancel]')
 assert.equal((await project(cdp)).incoming,null)
 pass('PR06 72 project dialog, source disclosure, language, theme and viewport states keep controls at least 44px and content inside the screen')

 await edit(cdp,setInput,until,'baseWasteRate','1.75');await waitProject(cdp,until)
 await cdp.eval(`(()=>{const p=document.querySelector(${lit(root)}),controls=[...p.querySelectorAll('button,input,select,summary,a')].filter(e=>!e.disabled&&e.getClientRects().length);controls.at(-1).focus();return true})()`)
 // Native Chromium may move Tab focus to browser chrome. That produces an
 // unfocused BODY, not a focusable background application control. Permit only
 // that state, require re-entry, and directly verify the background is inert.
 const modalFocus=()=>cdp.eval(`(()=>{const p=document.querySelector(${lit(root)});return {open:p.open,modal:p.matches(':modal'),contained:p.contains(document.activeElement),focused:document.hasFocus(),active:document.activeElement?.tagName}})()`)
 for(let n=0;n<3;n++){
  await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,nativeVirtualKeyCode:9});await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,nativeVirtualKeyCode:9})
  const f=await modalFocus();assert.ok(f.open&&f.modal&&(f.contained||(!f.focused&&f.active==='BODY')),'No Tab focus may reach a background application control: '+JSON.stringify(f))
 }
 assert.ok((await modalFocus()).contained,'Repeated Tab re-enters the project modal')
 await cdp.eval(`document.getElementById('waste-rate').focus();true`)
 assert.ok((await modalFocus()).contained,'Native modal prevents focus of a background engineering input')
 await cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});await cdp.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27})
 await until(()=>cdp.eval(`!document.querySelector(${lit(root)})?.getClientRects().length&&document.activeElement?.hasAttribute('data-oe-project-open')`),'project Escape and focus return')
 await open(cdp,until);assert.equal(await value(cdp,'oe-project-baseWasteRate'),'1.75')
 assert.equal((await active(cdp)).rate,'1.5');assert.equal(await cdp.eval(`localStorage.getItem(${lit(checkpointKey)})`),savedRaw)
 await confirmClick(cdp,'[data-oe-project-capture]',true);await waitProject(cdp,until)
 for(let n=0;n<3&&(await active(cdp)).name!==original.name;n++){
  const revision=(await project(cdp)).revision
  await confirmClick(cdp,'[data-oe-project-undo]',true)
  await until(async()=>{const p=await project(cdp);return p.revision>revision},'restore initial shared city via history')
 }
 assert.deepEqual(await active(cdp),original);assert.equal(await value(cdp,'oe-city-scenario-name'),original.name);assert.equal(await independent(cdp),labs)
 await shut(cdp,until)
 assert.deepEqual(withoutCheckpoint(await stored(cdp)),withoutCheckpoint(initialStorage))
 // The guided checkpoint is intentionally a raw unfinished draft, separate from
 // the typed project document and from the six-record historical city library.
 const beforeGuideStorage=JSON.parse(await stored(cdp))
 await click(cdp,'[data-oe-guided-open]');await until(()=>cdp.eval(`!!document.querySelector('#oe-guided-project[open] [data-oe-guided-blank]')`),'fresh lazy guided chooser')
 await click(cdp,'[data-oe-guided-blank]');await until(()=>cdp.eval(`!!document.querySelector('#oe-guided-project [data-oe-guided-step="1"]')`),'unfinished guide identity')
 await setInput('oe-guide-name','PR06 unfinished draft')
 await click(cdp,'[data-oe-guided-next]');await until(()=>cdp.eval(`!!document.querySelector('#oe-guided-project [data-oe-guided-step="2"]')`),'unfinished guide schedule')
 await setInput('oe-guide-basePopulation','12345');await setInput('oe-guide-baseYear','20e')
 await until(()=>cdp.eval(`document.getElementById('oe-guide-baseYear').value==='20e'&&document.getElementById('oe-guide-baseYear').getAttribute('aria-invalid')==='true'`),'invalid raw guided text retained')
 // A newer draft arrives after this guide was opened, before its first Save.
 const competingGuide={kind:'openenviro-guided-draft',schemaVersion:1,step:2,draft:newGuidedDraft('pr37b-other-guide')}
 competingGuide.draft.identity.name='PR06 unfinished draft'
 const otherGuideRaw=JSON.stringify(competingGuide)
 await holdCheckpoint(cdp,guidedCheckpointKey,otherGuideRaw);await releaseCheckpoint(cdp)
 await click(cdp,'[data-oe-guided-save]');await saveReady(cdp,until,'[data-oe-guided-save]')
 await until(()=>cdp.eval(`Array.from(document.querySelectorAll('#oe-guided-project [role="status"]')).some(e=>e.textContent.startsWith('Not saved'))`),'stale first guided save refuses competing draft')
 assert.equal(await cdp.eval(`localStorage.getItem(${lit(guidedCheckpointKey)})`),otherGuideRaw);assert.equal(await value(cdp,'oe-guide-baseYear'),'20e')
 await click(cdp,'[data-oe-guided-resume-saved]');await until(async()=>await value(cdp,'oe-guide-basePopulation')==='','explicit competing guided resume')
 await setInput('oe-guide-basePopulation','12345');await setInput('oe-guide-baseYear','20e')
 await until(()=>cdp.eval(`document.getElementById('oe-guide-baseYear').value==='20e'&&document.getElementById('oe-guide-baseYear').getAttribute('aria-invalid')==='true'`),'recover original raw guided draft')
 await click(cdp,'[data-oe-guided-save]')
 const guidedRaw=await until(async()=>{const raw=await cdp.eval(`localStorage.getItem(${lit(guidedCheckpointKey)})`);return raw!==otherGuideRaw&&raw},'explicit unfinished guided checkpoint')
 await saveReady(cdp,until,'[data-oe-guided-save]')
 const savedGuide=checkpoint(guidedRaw).value;assert.equal(savedGuide.step,2);assert.equal(savedGuide.draft.raw.baseYear,'20e');assert.equal(savedGuide.draft.raw.basePopulation,'12345');assert.equal(savedGuide.draft.identity.name,'PR06 unfinished draft')
 const afterGuideStorage=JSON.parse(await stored(cdp));delete afterGuideStorage[guidedCheckpointKey];delete beforeGuideStorage[guidedCheckpointKey];assert.deepEqual(afterGuideStorage,beforeGuideStorage)
 await writeFile(join(profile,'oe-pr06-online','guided-checkpoint.txt'),guidedRaw,'utf8')
 await confirmClick(cdp,'[data-oe-guided-restart]',true);await until(()=>cdp.eval(`!!document.querySelector('#oe-guided-project[open] [data-oe-guided-blank]')`),'original guided chooser restored')
 await click(cdp,'[data-oe-guided-close]');await until(()=>cdp.eval(`!document.getElementById('oe-guided-project').open`),'guided checkpoint dialog closed')
 assert.deepEqual(await active(cdp),original);assert.equal(await independent(cdp),labs)
 pass('PR06 native modal focus, Escape, unfinished preview resume and explicit raw guided checkpoint work; original city and expert inputs return intact for historical regressions')
}

export async function verifyProjectWorkspaceOffline({cdp,viewport,language,until,pass,profile}){
 assert.equal(await cdp.eval('navigator.onLine'),false)
 const savedDocument=JSON.parse(await readFile(join(profile,'oe-pr06-online','saved-document.json'),'utf8'))
 const savedRaw=await readFile(join(profile,'oe-pr06-online','saved-checkpoint.txt'),'utf8')
 const guidedRaw=await readFile(join(profile,'oe-pr06-online','guided-checkpoint.txt'),'utf8')
 await cdp.eval(`history.replaceState(null,'',location.pathname+location.search);window.dispatchEvent(new Event('hashchange'));window.__oePr06Reload=1;true`)
 await cdp.send('Page.reload',{ignoreCache:false})
 await until(()=>cdp.eval(`!window.__oePr06Reload&&!navigator.onLine&&!!navigator.serviceWorker.controller&&!!document.querySelector('[data-oe-project-open]')`),'real offline project document reload')
 await language('en');await viewport(1280);await click(cdp,'[data-oe-view="all"]')
 await until(()=>cdp.eval(`document.querySelector('.oe-workspace').dataset.oeViewMode==='all'`),'offline project all-lab view')
 const initial=await active(cdp),labs=await independent(cdp),raw=await stored(cdp)
 assert.equal(initial.name,'Medium City (synthetic)');assert.equal(initial.rate,'0.95');assert.equal(JSON.parse(initial.library).records.length,6)
 checkExpertStatuses(await cdp.eval(`([...document.querySelectorAll('[data-oe-expert-provenance]')].map(e=>({id:e.dataset.oeExpertProvenance,status:e.dataset.status,text:e.textContent})))`),'SYNTHETIC')
 assert.equal(await cdp.eval(`localStorage.getItem(${lit(checkpointKey)})`),savedRaw)
 await open(cdp,until);await click(cdp,'[data-oe-project-resume]')
 const resumed=await waitProject(cdp,until);assert.equal(Number(resumed.fields.baseWasteRate),1.5);matchesSummary(resumed.results,savedDocument)
 await click(cdp,'[data-oe-project-save]');await projectSaved(cdp,until);assert.equal((await project(cdp)).error,null)
 const offlineProjectRaw=await cdp.eval(`localStorage.getItem(${lit(checkpointKey)})`);renewed(savedRaw,offlineProjectRaw)
 const expectedStorage=JSON.parse(raw);expectedStorage[checkpointKey]=offlineProjectRaw
 assert.deepEqual(await active(cdp),initial);assert.equal(await independent(cdp),labs);assert.deepEqual(JSON.parse(await stored(cdp)),expectedStorage)
 const output=await downloaded(cdp,until,join(profile,'oe-pr06-offline-resume'))
 assert.deepEqual(output.inspection.document,savedDocument)
 await shut(cdp,until)
 await click(cdp,'[data-oe-guided-open]');await until(()=>cdp.eval(`!!document.querySelector('#oe-guided-project[open] [data-oe-guided-blank]')`),'offline guide does not auto-resume its saved raw draft')
 await click(cdp,'[data-oe-guided-resume-saved]');await until(()=>cdp.eval(`!!document.querySelector('#oe-guided-project [data-oe-guided-step="2"]')`),'offline explicit guided resume')
 assert.equal(await value(cdp,'oe-guide-baseYear'),'20e');assert.equal(await value(cdp,'oe-guide-basePopulation'),'12345')
 await click(cdp,'[data-oe-guided-save]');await saveReady(cdp,until,'[data-oe-guided-save]');await until(()=>cdp.eval(`Array.from(document.querySelectorAll('#oe-guided-project [role="status"]')).some(e=>e.textContent.includes('Unfinished draft saved'))`),'native offline guided save');const offlineGuideRaw=await cdp.eval(`localStorage.getItem(${lit(guidedCheckpointKey)})`);renewed(guidedRaw,offlineGuideRaw);expectedStorage[guidedCheckpointKey]=offlineGuideRaw
 await click(cdp,'[data-oe-guided-next]');await until(()=>cdp.eval(`!!document.querySelector('#oe-guided-project [data-oe-guided-step="3"]')`),'resumed raw draft waste step')
 await click(cdp,'[data-oe-guided-next]');await until(()=>cdp.eval(`document.querySelector('#oe-guided-project [data-oe-guided-preview]')?.dataset.oeGuidedPreview==='INVALID'`),'invalid saved raw draft remains blocked')
 assert.ok(await cdp.eval(`document.querySelector('[data-oe-guided-apply]').disabled&&!document.querySelector('[data-oe-guide-result]')`))
 assert.equal(await cdp.eval(`localStorage.getItem(${lit(guidedCheckpointKey)})`),offlineGuideRaw);assert.deepEqual(await active(cdp),initial);assert.equal(await independent(cdp),labs);assert.deepEqual(JSON.parse(await stored(cdp)),expectedStorage)
 await click(cdp,'[data-oe-guided-close]');await until(()=>cdp.eval(`!document.getElementById('oe-guided-project').open`),'offline guide closed');await open(cdp,until)
 pass('PR06 real offline reload does not auto-apply saved data; explicit typed-project and unfinished guided-draft resume preserve sources, invalid raw text and all six legacy records')

 await pick(cdp,join(profile,'oe-pr06-online',archiveFilename));const importedPreview=await incoming(cdp,until)
 await checkIncomingParameters(cdp,savedDocument)
 assert.deepEqual(await active(cdp),initial);assert.deepEqual(JSON.parse(await stored(cdp)),expectedStorage)
 await confirmClick(cdp,'[data-oe-project-import-apply]',true)
 await until(async()=>{const a=await active(cdp);return a.name===savedDocument.title&&a.rate==='1.5'},'offline explicit new-copy apply')
 const applied=await downloaded(cdp,until,join(profile,'oe-pr06-offline-applied'))
 assert.notEqual(applied.inspection.document.id,importedPreview.id,'Offline apply forks the actual incoming identity');assert.notEqual(applied.inspection.document.id,savedDocument.id);matchesSummary(applied.inspection.replay.summary,savedDocument)
 assert.equal(await cdp.eval('navigator.onLine'),false);assert.equal(await independent(cdp),labs);assert.deepEqual(JSON.parse(await stored(cdp)),expectedStorage)
 await confirmClick(cdp,'[data-oe-project-undo]',true);await until(async()=>{const a=await active(cdp);return a.name===initial.name&&a.rate===initial.rate},'offline project undo')
 await shut(cdp,until)
 assert.deepEqual(await active(cdp),initial);assert.equal(await independent(cdp),labs);assert.deepEqual(JSON.parse(await stored(cdp)),expectedStorage)
 pass('PR06 cached archive reader, numerical replay, explicit new-copy apply, real export and undo all work offline without changing expert inputs or saved records')
}

export async function selfTestProjectBrowserContract(){
 const d=projectDocumentFromDraft(syntheticProjectDraft('medium','pr06-browser-contract'))
 const bytes=await encodeProjectArchive(d),inspection=await verifyArchiveBytes(bytes)
 assert.deepEqual(await encodeProjectArchive(d),bytes,'Archive bytes are deterministic')
 matchesSummary(inspection.replay.summary,d)
 const falseResult=await rewriteArchivePart(bytes,'results.json',r=>{r.summary.dailyGenerated+=1})
 await assert.rejects(()=>inspectProjectArchive(falseResult),/stored results do not reproduce/)
 const future=await rewriteArchivePart(bytes,'manifest.json',m=>{m.version=2})
 await assert.rejects(()=>inspectProjectArchive(future),/unsupported format/)
 const damaged=Buffer.from(bytes);damaged[45]^=1
 await assert.rejects(()=>inspectProjectArchive(damaged))
 checkExpertStatuses(EXPERT_LABS.map(id=>({id,status:'SYNTHETIC',text:'Invented teaching assumptions'})),'SYNTHETIC')
 assert.throws(()=>checkExpertStatuses(EXPERT_LABS.map(()=>({id:'waste',status:'SYNTHETIC',text:'Duplicate'})),'SYNTHETIC'))
 assert.equal(PR06_BROWSER_CHECK_COUNT,12)
 console.log('PR06 BROWSER CONTRACT SELF-TEST PASS: 12 additive checks; deterministic archive, independent mass equations, rehashed false-result rejection and complete expert source scopes')
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)&&process.argv.includes('--self-test'))await selfTestProjectBrowserContract()
