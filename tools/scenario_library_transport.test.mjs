import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {downloadLibrary,importLibrary} from './scenario_library_transport.mjs'

const filename='openenviro-scenario-library.json'
const three={records:[1,2,3].map(id=>({id,scenario:{value:id}}))}
const six={records:[...three.records,...three.records.map(r=>({...r,id:r.id+3}))]}
const bytes=Buffer.from(JSON.stringify(three))
const identity={bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}
const valid={ok:true,...identity}
const locked={ok:false,error:'NotReadableError'}

async function session(t,options={}){
  const restore=await mkdtemp(join(tmpdir(),'library import QA-')), dir=join(restore,'new')
  t.after(()=>rm(restore,{recursive:true,force:true}))
  const path=join(dir,filename)
  const calls={targets:[],probes:0,changes:0,downloads:0,stops:0,releases:[]}
  const probes=[...(options.probes??[])]
  let observe
  const state={events:1,file:{filename,...identity},busy:false,selected:0,stale:false,alert:null,imported:true,...options.state}
  const cdp={
    observeDownloadEvents(fn){observe=fn;return ()=>{calls.stops++}},
    async send(method,p){
      switch(method){
        case 'Page.setDownloadBehavior':calls.targets.push(p.downloadPath);return
        case 'DOM.enable':return
        case 'Runtime.evaluate':return {result:{objectId:p.expression.includes('observeImport')?'read':'detached'}}
        case 'DOM.getDocument':return {root:{nodeId:1}}
        case 'DOM.querySelector':assert.equal(p.selector,'#oe-library-import');return {nodeId:3}
        case 'Runtime.releaseObject':calls.releases.push(p.objectId);return
        case 'DOM.setFileInputFiles':
          if(p.objectId){assert.equal(p.objectId,'detached');if(p.files.length)calls.probes++}
          else{assert.equal(p.nodeId,3);assert.deepEqual(p.files,[path]);calls.changes++}
          return
        case 'Runtime.callFunctionOn':
          if(p.objectId==='detached')return {result:{value:probes.shift()??valid}}
          assert.equal(p.objectId,'read')
          return {result:{value:p.functionDeclaration.includes('function status')?state:null}}
        default:assert.fail(method)
      }
    }
  }
  async function backup(){
    return downloadLibrary(cdp,dir,restore,async()=>{
      calls.downloads++
      observe({method:'Page.downloadWillBegin',params:{guid:'scenario',suggestedFilename:filename}})
      await writeFile(path,bytes)
      observe({method:'Page.downloadProgress',params:{guid:'scenario',receivedBytes:bytes.length,totalBytes:bytes.length,state:options.download??'completed'}})
    })
  }
  const store=async()=>calls.changes?(options.persisted??six):three
  const until=async(fn,label)=>{const v=await fn();if(!v)throw Error('Timed out: '+label);return v}
  return {dir,path,restore,calls,backup,run:backup=>importLibrary({cdp,backup,store,three,until})}
}

test('a transient detached read precedes exactly one automatic scenario import',async t=>{
  const x=await session(t,{probes:[locked]})
  const saved=await x.backup()
  assert.deepEqual(await x.run(saved),six)
  assert.deepEqual(x.calls,{targets:[x.dir,x.restore],probes:2,changes:1,downloads:1,stops:1,releases:['detached','read']})
})
test('an occupied scenario directory is preserved without another click',async t=>{
  const x=await session(t)
  await mkdir(x.dir)
  await assert.rejects(x.backup(),/EEXIST/)
  assert.equal(x.calls.downloads,0)
})
test('a cancelled browser transfer cannot be accepted as a JSON backup',async t=>{
  const x=await session(t,{download:'canceled'})
  await assert.rejects(x.backup(),/canceled download/)
  assert.equal(x.calls.stops,1)
  assert.deepEqual(x.calls.targets,[x.dir,x.restore])
})
test('three blocked reads or one unrecognized error prevent any application import',async t=>{
  for(const probes of [[locked,locked,locked],[{ok:false,error:'SecurityError'}],[{...valid,bytes:1}]]){
    const x=await session(t,{probes})
    await assert.rejects(x.run(await x.backup()),/unreadable|Unexpected browser selection|length differs/)
    assert.equal(x.calls.probes,probes.length)
    assert.equal(x.calls.changes,0)
  }
})
test('changed backup bytes prevent selection',async t=>{
  const x=await session(t), saved=await x.backup()
  await writeFile(x.path,'{}')
  await assert.rejects(x.run(saved),/changed before selection/)
  assert.equal(x.calls.changes,0)
})
test('timeout at three records preserves diagnostics and never retries the application',async t=>{
  const x=await session(t,{persisted:three,state:{imported:false}})
  await assert.rejects(x.run(await x.backup()),/Timed out: library count 6.*"count":3/)
  assert.equal(x.calls.changes,1)
  assert.deepEqual(x.calls.releases,['detached','read'])
})
test('input errors, stale writes and mismatched file events are terminal',async t=>{
  for(const state of [{alert:'failed'},{stale:true},{error:'NotReadableError'},{events:2},{file:{...identity,filename,sha256:'0'.repeat(64)}}]){
    const x=await session(t,{state})
    await assert.rejects(x.run(await x.backup()),/Actual library import failed/)
    assert.equal(x.calls.changes,1)
  }
})
test('six records alone cannot establish scenario fidelity',async t=>{
  for(const mutate of [v=>v.records[0].id=17,v=>v.records[5].id=1,v=>v.records[5].scenario={value:100}]){
    const persisted=structuredClone(six)
    mutate(persisted)
    const x=await session(t,{persisted})
    await assert.rejects(x.run(await x.backup()),/Original records changed|Duplicate scenario ID|Imported scenarios differ/)
    assert.equal(x.calls.changes,1)
  }
})
