/** Transfer the real browser download to the auto-importing project editor. */
import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {join,basename} from 'node:path'
import {downloadTracker,completedDownload,verifyReadableSelection} from './studios/download_sync.mjs'

const filename='openenviro-project.openenviro'
const input='[data-oe-project-import-file]'

export async function downloadProject(cdp,dir,clickExport){
 const path=join(dir,filename)
 await mkdir(dir)
 const tracker=downloadTracker()
 const stop=cdp.observeDownloadEvents(tracker.observe)
 try{
  await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir})
  await clickExport()
  const {bytes,receipt}=await completedDownload(tracker,filename,path,{timeout:30000})
  tracker.finish()
  assert.ok(bytes.length>22&&bytes.readUInt32LE(bytes.length-22)===0x06054b50,'Missing project ZIP end record')
  console.log('PROJECT DOWNLOAD RECEIPT: '+JSON.stringify({phase:basename(dir),...receipt}))
  return {path,bytes}
 }catch(error){
  throw Error('Project download '+basename(dir)+': '+error.message+' '+JSON.stringify(tracker.diagnostics()),{cause:error})
 }finally{stop()}
}

// The real input clears itself and starts inspection immediately on change.
// Probe the original path in a detached file control, never in the editor.
// A transient browser read can be retried here only, before any application action.
async function probeFile(){
 try{
  const f=this.files[0]
  const b=await f.arrayBuffer()
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',b))
  return {ok:true,bytes:b.byteLength,sha256:Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')}
 }catch(error){return {ok:false,error:error.name}}
}

export async function pickProject(cdp,path,expected){
 const phase=basename(path)
 await cdp.send('DOM.enable')
 const handle=await cdp.send('Runtime.evaluate',{expression:"Object.assign(document.createElement('input'),{type:'file'})"})
 const objectId=handle.result.objectId
 assert.ok(objectId&&!handle.exceptionDetails,'Missing project file read probe')
 let receipt
 try{
  receipt=await verifyReadableSelection({path,expected,
   select:file=>cdp.send('DOM.setFileInputFiles',{objectId,files:file?[file]:[]}),
   probe:async()=>{
    const response=await cdp.send('Runtime.callFunctionOn',{objectId,functionDeclaration:probeFile.toString(),awaitPromise:true,returnByValue:true})
    assert.ok(!response.exceptionDetails,'Project file probe failed')
    return response.result.value
   }
  })
 }finally{await cdp.send('Runtime.releaseObject',{objectId})}
 const tree=await cdp.send('DOM.getDocument')
 const found=await cdp.send('DOM.querySelector',{nodeId:tree.root.nodeId,selector:input})
 assert.ok(found.nodeId,'Real project file input')
 assert.equal(await cdp.eval("document.querySelector('[data-oe-project-import-file]')?.disabled"),false,'Project file input still busy')
 assert.deepEqual(await readFile(path),expected,'Project archive changed before editor handoff')
 console.log('PROJECT SELECTION RECEIPT: '+JSON.stringify({phase,...receipt}))
 await cdp.send('DOM.setFileInputFiles',{nodeId:found.nodeId,files:[path]})
}
