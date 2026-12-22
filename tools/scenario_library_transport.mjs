/** Verify a real scenario export and its one automatic import in a disposable profile. */
import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {completedDownload,downloadTracker,probeDownload} from './studios/download_sync.mjs'

const filename='openenviro-scenario-library.json'
const selector='#oe-library-import'

export async function downloadLibrary(cdp,dir,restore,click){
  await mkdir(dir)
  const path=join(dir,filename), tracker=downloadTracker()
  const stop=cdp.observeDownloadEvents(tracker.observe)
  try{
    await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir})
    await click()
    const {bytes,receipt}=await completedDownload(tracker,filename,path,{timeout:30000})
    tracker.finish()
    console.log('LIBRARY DOWNLOAD RECEIPT: '+JSON.stringify(receipt))
    return {path,bytes,receipt}
  }catch(error){
    throw Error('Library backup download: '+error.message+' '+JSON.stringify(tracker.diagnostics()),{cause:error})
  }finally{
    stop()
    await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:restore})
  }
}

// React starts the real import and clears the input on change. Observe that exact
// File in capture phase without cancelling, dispatching or replaying the event.
function observeImport(){
  const input=document.getElementById('oe-library-import')
  if(!input||input.disabled||input.files.length)throw Error('Library input unavailable')
  const observation={events:0}
  const onChange=async()=>{
    observation.events++
    try{
      if(input.files.length!==1)throw Error('Missing file')
      const file=input.files[0], buffer=await file.arrayBuffer()
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))
      observation.file={filename:file.name,bytes:buffer.byteLength,sha256:Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')}
    }catch(e){observation.error=e.name}
  }
  input.addEventListener('change',onChange,true)
  return {observation,stop:()=>input.removeEventListener('change',onChange,true)}
}
function status(){
  const root=document.getElementById('scenario-manager'),input=document.getElementById('oe-library-import')
  return {...this.observation,busy:input?.disabled??null,selected:input?.files.length??null,
    stale:!!root?.querySelector('[data-oe-library-stale]'),
    alert:root?.querySelector(':scope > [role=alert]')?.textContent?.slice(0,160)??null,
    imported:[...(root?.querySelectorAll(':scope > [role=status]')??[])].some(p=>p.textContent.startsWith('Imported 3 scenario(s)'))}
}
function release(){this.stop()}
export async function importLibrary({cdp,until,store,three,backup}){
  const {path,bytes,receipt}=backup
  // Only this detached read may reselect the same path on NotReadableError.
  const probe=await probeDownload(cdp,path,bytes)
  const doc=await cdp.send('DOM.getDocument')
  const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector})
  assert.ok(nodeId,'Missing scenario library input')
  assert.deepEqual(await store(),three,'Library changed before import')
  assert.equal(three.records.length,3)
  assert.deepEqual(await readFile(path),bytes,'Library backup changed before handoff')
  const handle=await cdp.send('Runtime.evaluate',{expression:'('+observeImport.toString()+')()'})
  const objectId=handle.result?.objectId
  assert.ok(objectId&&!handle.exceptionDetails,'Library import observer unavailable')
  const call=async fn=>{
    const x=await cdp.send('Runtime.callFunctionOn',{objectId,functionDeclaration:fn.toString(),returnByValue:true})
    assert.ok(!x.exceptionDetails,'Library observer failed')
    return x.result.value
  }
  let last
  try{
    await cdp.send('DOM.setFileInputFiles',{nodeId,files:[path]})
    const final=await until(async()=>{
      const state=await call(status), library=await store()
      const count=library.records.length
      last={...state,count}
      if(state.alert||state.error||state.stale||state.events>1||![3,6].includes(count))return {state,library}
      return state.file&&state.imported&&state.busy===false&&count===6?{state,library}:false
    },'library count 6 after one backup import')
    const {state,library}=final
    assert.deepEqual(state,{events:1,file:{filename,bytes:receipt.bytes,sha256:receipt.sha256},
      busy:false,selected:0,stale:false,alert:null,imported:true},'Actual library import failed')
    assert.equal(library.records.length,6)
    assert.deepEqual(library.records.slice(0,3),three.records,'Original records changed')
    assert.equal(new Set(library.records.map(r=>r.id)).size,6,'Duplicate scenario ID')
    assert.deepEqual(library.records.slice(3).map(r=>r.scenario),three.records.map(r=>r.scenario),'Imported scenarios differ')
    assert.deepEqual(await readFile(path),bytes,'Library backup changed during import')
    console.log('LIBRARY IMPORT RECEIPT: '+JSON.stringify({probe,state,before:3,after:6}))
    return library
  }catch(e){
    throw Error('Scenario library import: '+e.message.slice(0,180)+' '+JSON.stringify({probe,last}),{cause:e})
  }finally{
    try{await call(release)}finally{await cdp.send('Runtime.releaseObject',{objectId})}
  }
}
