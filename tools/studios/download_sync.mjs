/** Strict browser download completion and fresh file-selection evidence. */
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

// Page events are used with Page.setDownloadBehavior on the existing page CDP session.
// No filesystem-only success: the actual browser must report completion for this GUID.
export function downloadTracker(){
 const entries=[];let fault=null;
 const observe=({method,params:p})=>{
  if(method==='Page.downloadWillBegin'){
   if(!p||typeof p.guid!=='string'||!p.guid||typeof p.suggestedFilename!=='string'||entries.some(e=>e.guid===p.guid)){fault='Invalid or duplicate download start';return;}
   entries.push({guid:p.guid,name:p.suggestedFilename,state:'inProgress',received:0,total:0});
  }else if(method==='Page.downloadProgress'){
   const e=entries.find(e=>e.guid===p?.guid);
   if(!e||!['inProgress','completed','canceled'].includes(p.state)||!Number.isSafeInteger(p.receivedBytes)||p.receivedBytes<0||!Number.isSafeInteger(p.totalBytes)||p.totalBytes<0){fault='Invalid download progress';return;}
   if(e.state!=='inProgress'){if(e.state!==p.state||e.received!==p.receivedBytes||e.total!==p.totalBytes)fault='Conflicting terminal download state';return;}
   Object.assign(e,{state:p.state,received:p.receivedBytes,total:p.totalBytes});
  }
 };
 let consumed=0;
 const next=name=>{assert.equal(fault,null);const e=entries[consumed];if(!e)return null;assert.equal(e.name,name,'Unexpected browser download filename');assert.notEqual(e.state,'canceled','Browser canceled download '+name);return e.state==='completed'?{...e}:null;};
 const consume=(name,guid)=>{const e=next(name);assert.ok(e&&e.guid===guid,'Download completion changed');consumed++;};
 const finish=()=>{assert.equal(fault,null);assert.equal(consumed,entries.length,'Unverified browser download');};
 return {observe,next,consume,finish,diagnostics:()=>({fault,consumed,entries:entries.map(e=>({...e}))})};
}
export async function completedDownload(tracker,name,path,{timeout=20000,delay=pause,read=readFile,info=stat}={}){
 const end=Date.now()+timeout;let last='No completion event';
 while(Date.now()<end){
  const e=tracker.next(name);
  if(e){
   try{
    const a=await info(path),bytes=await read(path),b=await info(path);
    if(!a.isFile()||!b.isFile()||bytes.length===0||a.size!==bytes.length||b.size!==bytes.length||a.mtimeMs!==b.mtimeMs||a.ctimeMs!==b.ctimeMs){last='File still changing';}
    else if(e.received!==bytes.length||(e.total!==0&&e.total!==bytes.length)){last='Completed browser byte count differs from file';}
    else {tracker.consume(name,e.guid);return {bytes,receipt:{guid:e.guid,filename:name,state:e.state,received:e.received,total:e.total,bytes:bytes.length,sha256:sha(bytes)}};}
   }catch(error){last=String(error.message);}
  }
  await delay(100);
 }
 throw Error('Download not finalized '+name+': '+last);
}

// Read the original selected file, not a reconstructed fixture. A transient
// NotReadableError may follow a Windows file metadata/handle change. Reselect
// the same actual path, never change its bytes, and require the browser SHA.
export async function verifyReadableSelection({select,probe,read=readFile,path,expected,delay=pause,maxAttempts=3}){
 const digest=sha(expected),attempts=[];
 for(let i=0;i<maxAttempts;i++){
  assert.deepEqual(await read(path),expected,'Original downloaded file changed before selection');
  await select(null);await select(path);
  const result=await probe();attempts.push(result);
  if(result?.ok===true){assert.equal(result.bytes,expected.length,'Browser-selected file length differs');assert.equal(result.sha256,digest,'Browser-selected file digest differs');return {attempts,bytes:expected.length,sha256:digest};}
  assert.equal(result?.error,'NotReadableError','Unexpected browser selection failure: '+JSON.stringify(result));
  if(i+1<maxAttempts)await delay(250*(i+1));
 }
 throw Error('Original downloaded file remains unreadable after '+maxAttempts+' real selections: '+JSON.stringify(attempts));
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

export async function probeDownload(cdp,path,expected){
 await cdp.send('DOM.enable')
 const handle=await cdp.send('Runtime.evaluate',{expression:"Object.assign(document.createElement('input'),{type:'file'})"})
 const objectId=handle.result.objectId
 assert.ok(objectId&&!handle.exceptionDetails,'Missing detached file read probe')
 let receipt
 try{
  receipt=await verifyReadableSelection({path,expected,
   select:file=>cdp.send('DOM.setFileInputFiles',{objectId,files:file?[file]:[]}),
   probe:async()=>{
    const response=await cdp.send('Runtime.callFunctionOn',{objectId,functionDeclaration:probeFile.toString(),awaitPromise:true,returnByValue:true})
    assert.ok(!response.exceptionDetails,'File probe failed')
    return response.result.value
   }
  })
 }finally{await cdp.send('Runtime.releaseObject',{objectId})}
 return receipt
}
