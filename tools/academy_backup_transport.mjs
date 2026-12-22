/** Academy release test in a disposable browser profile. Never write to storage here. */
import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {completedDownload,downloadTracker,probeDownload} from './studios/download_sync.mjs'

const filename='openenviro-academy-progress.json'
const selector='#oe-ac-backup'

async function backupFile(cdp,profile,act,original){
  const dir=join(profile,'oe-academy-downloads')
  await mkdir(dir)
  const path=join(dir,filename), tracker=downloadTracker()
  const stop=cdp.observeDownloadEvents(tracker.observe)
  try{
    await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:dir})
    await act('backup')
    const {bytes,receipt}=await completedDownload(tracker,filename,path,{timeout:30000})
    tracker.finish()
    assert.deepEqual(JSON.parse(bytes.toString('utf8')),original,'Academy download differs from saved attempts')
    console.log('ACADEMY DOWNLOAD RECEIPT: '+JSON.stringify(receipt))
    return {path,bytes,receipt}
  }catch(error){
    throw Error('Academy export: '+error.message.slice(0,180)+' '+JSON.stringify(tracker.diagnostics()),{cause:error})
  }finally{
    stop()
    await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:profile})
  }
}

// Read the same File as React before its change handler clears the control.
// No synthetic change, input replacement or intervention in the app's reader.
function observeAcademy(){
  const input=document.getElementById('oe-ac-backup')
  if(!input||input.disabled||input.files.length)throw Error('Academy file input unavailable')
  const event={events:0}
  const onChange=async()=>{
    event.events++
    try{
      if(input.files.length!==1)throw Error('Expected one Academy file')
      const file=input.files[0],buffer=await file.arrayBuffer()
      const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))
      event.file={filename:file.name,bytes:buffer.byteLength,sha256:Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')}
    }catch(error){event.error=error.name}
  }
  input.addEventListener('change',onChange,true)
  return {event,stop:()=>input.removeEventListener('change',onChange,true)}
}
function readEvent(){return this.event}
function release(){this.stop()}

// This function runs inside the page. Do not include records in diagnostics.
function view(){
  const root=document.getElementById('engineering-academy')
  const input=root?.querySelector('#oe-ac-backup'),panel=input?.closest('.oe-ac-panel')
  const action=name=>panel?.querySelector('[data-oe-ac-action="'+name+'"]')
  const confirm=action('restore')
  return {ready:input?.disabled===false,selected:input?.files.length??null,
    resetting:!!action('reset-confirm'),confirmation:confirm?(confirm.disabled?'disabled':'enabled'):'absent',
    restored:!!panel?.querySelector('.oe-ac-success[role="status"]')?.textContent.startsWith('Backup restored.'),
    rows:root?.querySelectorAll('[data-oe-ac-attempt]').length??null,
    alert:panel?.querySelector('[role="alert"]')?.textContent.slice(0,140)??null,
    stale:!!root?.querySelector(':scope > .oe-ac-warning')}
}

export async function verifyAcademyBackup({cdp,profile,act,store,city,original,until}){
  assert.equal(original.attempts.length,2)
  const {path,bytes,receipt}=await backupFile(cdp,profile,act,original)
  // Only a detached probe can retry NotReadableError, before clearing any progress.
  const probe=await probeDownload(cdp,path,bytes)
  const unchanged=async()=>assert.deepEqual(await readFile(path),bytes,'Academy backup changed')
  const checkCity=async()=>assert.equal(await cdp.eval("localStorage.getItem('openenviro.city-scenarios.v1')"),city,'City library changed')
  await unchanged()
  await checkCity()
  assert.deepEqual(await store(),original)
  let phase='reset',last,objectId
  const call=async fn=>{
    const response=await cdp.send('Runtime.callFunctionOn',{objectId,functionDeclaration:fn.toString(),returnByValue:true})
    assert.ok(!response.exceptionDetails,'Academy event observation failed')
    return response.result.value
  }
  const waitFor=async(label,ready)=>{
    const result=await until(async()=>{
      const state=await cdp.eval('('+view.toString()+')()')
      const data=await store(),event=objectId?await call(readEvent):null
      last={...state,attempts:data.attempts.length,event}
      const terminal=state.alert!==null||state.stale||event?.error||event?.events>1
      if(terminal||ready(last))return {state:last,data,terminal}
      return false
    },label)
    assert.ok(!result.terminal,'Academy rejected or interrupted '+phase)
    return result
  }
  try{
    await act('reset-request')
    assert.deepEqual(await store(),original,'Reset request changed the saved attempts')
    await act('reset-confirm')
    const reset=await waitFor('Academy reset and enabled file input',s=>
      s.ready&&!s.resetting&&s.selected===0&&s.confirmation==='absent'&&s.attempts===0&&s.rows===0)
    await checkCity()
    phase='selection'
    const tree=await cdp.send('DOM.getDocument')
    const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:tree.root.nodeId,selector})
    assert.ok(nodeId,'Missing Academy backup input')
    const h=await cdp.send('Runtime.evaluate',{expression:'('+observeAcademy.toString()+')()'})
    assert.ok(h.result?.objectId&&!h.exceptionDetails,'Cannot observe Academy file input')
    objectId=h.result.objectId
    await unchanged()
    await cdp.send('DOM.setFileInputFiles',{nodeId,files:[path]})
    phase='backup validation and confirmation'
    const pending=await waitFor(phase,s=>s.attempts!==0||(s.ready&&s.confirmation==='enabled'&&s.event.file))
    const expected={events:1,file:{filename,bytes:receipt.bytes,sha256:receipt.sha256}}
    assert.deepEqual(pending.state.event,expected,'Academy did not receive exactly one matching file')
    assert.deepEqual(pending.data,reset.data,'Storage changed before confirmation')
    assert.ok(!pending.state.resetting&&!pending.state.restored&&pending.state.rows===0&&pending.state.selected===0)
    await checkCity()
    await unchanged()
    phase='confirmed restore'
    await act('restore')
    const restored=await waitFor(phase,s=>s.ready&&s.restored&&s.confirmation==='absent'&&s.rows===2&&s.attempts===2)
    assert.deepEqual(restored.state.event,expected,'Unexpected second file event')
    assert.deepEqual(restored.data,original,'Restored attempts differ')
    await checkCity()
    await unchanged()
    const report={probe,event:restored.state.event,attempts:[original,reset.data,pending.data,restored.data].map(v=>v.attempts.length),
      confirmation:pending.state.confirmation,restored:restored.state.restored,cityUnchanged:true}
    console.log('ACADEMY RESTORE RECEIPT: '+JSON.stringify(report))
    return report
  }catch(error){
    throw Error('Academy '+phase+': '+error.message.slice(0,170)+' '+JSON.stringify({probe,last}),{cause:error})
  }finally{
    if(objectId)try{await call(release)}finally{await cdp.send('Runtime.releaseObject',{objectId})}
  }
}
