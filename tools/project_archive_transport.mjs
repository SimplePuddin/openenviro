/** Transfer the real browser download to the auto-importing project editor. */
import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {join,basename} from 'node:path'
import {downloadTracker,completedDownload,probeDownload} from './studios/download_sync.mjs'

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

export async function pickProject(cdp,path,expected){
 const phase=basename(path)
 const receipt=await probeDownload(cdp,path,expected)
 const tree=await cdp.send('DOM.getDocument')
 const found=await cdp.send('DOM.querySelector',{nodeId:tree.root.nodeId,selector:input})
 assert.ok(found.nodeId,'Real project file input')
 assert.equal(await cdp.eval("document.querySelector('[data-oe-project-import-file]')?.disabled"),false,'Project file input still busy')
 assert.deepEqual(await readFile(path),expected,'Project archive changed before editor handoff')
 console.log('PROJECT SELECTION RECEIPT: '+JSON.stringify({phase,...receipt}))
 await cdp.send('DOM.setFileInputFiles',{nodeId:found.nodeId,files:[path]})
}
