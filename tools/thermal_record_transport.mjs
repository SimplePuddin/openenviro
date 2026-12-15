/** Test-only transport for actual thermal record downloads and file selections. */
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {downloadTracker,completedDownload,verifyReadableSelection} from './studios/download_sync.mjs'

const filename='openenviro-thermal-record.json'
const lit=JSON.stringify
export const thermalField='oe-thermal-feed-requestedWetKgPerDay'
export const thermalState=cdp=>cdp.eval(`(()=>({busy:document.querySelector('[data-oe-thermal-workspace]')?.getAttribute('aria-busy')??null,error:document.querySelector('[data-oe-thermal-error]')?.textContent??null,value:document.getElementById(${lit(thermalField)})?.value??null,result:document.querySelector('[data-oe-thermal-result]')?.dataset.oeThermalResult??null,selected:document.getElementById('oe-thermal-file')?.files.length??null}))()`)

export async function downloadThermalRecord({cdp,profile,dir,clickExport}){
 const folder=join(profile,dir),path=join(folder,filename)
 await mkdir(folder,{recursive:true})
 const tracker=downloadTracker()
 // Subscribe on the page session BEFORE the action. Only this download belongs
 // to the tracker; the other accepted browser tasks keep their own behavior.
 const unsubscribe=cdp.observeDownloadEvents(tracker.observe)
 try{
  await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:folder})
  await clickExport()
  const {bytes,receipt}=await completedDownload(tracker,filename,path)
  tracker.finish()
  console.log('THERMAL DOWNLOAD RECEIPT: '+JSON.stringify({phase:dir,...receipt}))
  return {path,bytes,receipt}
 }catch(e){
  throw Error('Thermal download failed: '+e.message+'; '+JSON.stringify(tracker.diagnostics()),{cause:e})
 }finally{unsubscribe()}
}

export async function selectThermalRecord(cdp,{path,bytes}){
 const select=async file=>{
  const doc=await cdp.send('DOM.getDocument'),f=await cdp.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#oe-thermal-file'})
  assert.ok(f.nodeId,'Missing real thermal file input')
  await cdp.send('DOM.setFileInputFiles',{nodeId:f.nodeId,files:file?[file]:[]})
 }
 await cdp.send('DOM.enable')
 return verifyReadableSelection({path,expected:bytes,select,probe:()=>cdp.eval(`(async()=>{try{const f=document.getElementById('oe-thermal-file').files[0];if(!f)throw Error('Missing selected thermal record');const b=await f.arrayBuffer();return {ok:true,bytes:b.byteLength,sha256:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('')};}catch(e){return {ok:false,error:e.name,message:String(e.message)};}})()`)})
}

// A verified transport is not an application pass. The actual application
// open action still must run and produce the expected state, without retry.
export async function openThermalRecord({cdp,until,record,clickOpen,expectedError=null}){
 const phase=expectedError===null?'valid':'corrupt'
 let selection=null,state=null
 try{
  selection=await selectThermalRecord(cdp,record)
  const before=await thermalState(cdp)
  assert.equal(before.busy,'false');assert.equal(before.error,null)
  assert.equal(before.value,expectedError===null?'':'12.01')
  if(expectedError!==null)assert.equal(before.result,'READY')
  await clickOpen()
  state=await until(async()=>{const s=await thermalState(cdp);return s.busy==='false'&&(s.error!==null||(phase==='valid'&&s.value==='12.01'))?s:false},'thermal record open '+phase)
  assert.equal(state.selected,1,'Actual thermal file selection was lost')
  assert.equal(state.error,expectedError,'Actual thermal application error differs')
  assert.equal(state.value,'12.01','Actual thermal record did not restore input')
  assert.equal(state.result,expectedError===null?null:'READY','Thermal result was not correctly restored or preserved')
  console.log('THERMAL SELECTION RECEIPT: '+JSON.stringify({phase,selection,state}))
  return {selection,state}
 }catch(e){
  if(!state){try{state=await thermalState(cdp)}catch{}}
  throw Error('Thermal '+phase+' open failed: '+e.message+'; '+JSON.stringify({selection,state}),{cause:e})
 }
}
