import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {downloadProject,pickProject} from './project_archive_transport.mjs'

const filename='openenviro-project.openenviro'
const bytes=Buffer.alloc(50)
bytes.writeUInt32LE(0x06054b50,bytes.length-22)
const expected={ok:true,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}
const locked={ok:false,error:'NotReadableError'}

async function setup(t){
 const root=await mkdtemp(join(tmpdir(),'oe project QA-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const path=join(root,filename)
 await writeFile(path,bytes)
 return {path,dir:join(root,'new')}
}

function transport(probes=[],opts={}){
 const calls={probes:[],imports:[],released:0}
 const cdp={
  async eval(){return opts.busy??false},
  async send(method,p){
   switch(method){
    case 'DOM.enable':return
    case 'Runtime.evaluate':return {result:{objectId:'probe'}}
    case 'DOM.getDocument':return {root:{nodeId:1}}
    case 'DOM.querySelector':return {nodeId:2}
    case 'DOM.setFileInputFiles':
     if(p.objectId==='probe'){calls.probes.push(p.files);return}
     assert.equal(p.nodeId,2);assert.equal(calls.released,1)
     calls.imports.push(p.files)
     if(opts.failed)throw Error('Import failed')
     return
    case 'Runtime.callFunctionOn':return {result:{value:probes.shift()??expected}}
    case 'Runtime.releaseObject':
     assert.equal(p.objectId,'probe')
     calls.released++
     if(opts.mutate)await opts.mutate()
     return
    default:throw Error('Unexpected command '+method)
   }
  }
 }
 return {calls,cdp}
}

test('download needs its own completion and exact bytes before selection',async t=>{
 const {dir}=await setup(t)
 let observe,detached=false
 const cdp={observeDownloadEvents(fn){observe=fn;return ()=>{detached=true}},
  async send(method,p){assert.equal(method,'Page.setDownloadBehavior');assert.equal(p.downloadPath,dir)}}
 const record=await downloadProject(cdp,dir,async()=>{
  observe({method:'Page.downloadWillBegin',params:{guid:'a',suggestedFilename:filename}})
  await writeFile(join(dir,filename),bytes)
  observe({method:'Page.downloadProgress',params:{guid:'a',state:'completed',receivedBytes:50,totalBytes:50}})
 })
 assert.deepEqual(record,{path:join(dir,filename),bytes})
 assert.ok(detached)
 await assert.rejects(downloadProject(cdp,dir,()=>assert.fail('stale folder used')),/EEXIST/)
})

test('a canceled download cannot be accepted from an apparently complete ZIP',async t=>{
 const {dir}=await setup(t)
 let observe,detached=false
 const cdp={observeDownloadEvents(fn){observe=fn;return ()=>{detached=true}},async send(){}}
 await assert.rejects(downloadProject(cdp,dir,async()=>{
  await writeFile(join(dir,filename),bytes)
  observe({method:'Page.downloadWillBegin',params:{guid:'b',suggestedFilename:filename}})
  observe({method:'Page.downloadProgress',params:{guid:'b',state:'canceled',receivedBytes:50,totalBytes:50}})
 }),/canceled download/)
 assert.ok(detached)
})

test('retry only a transient detached read, then perform one original import',async t=>{
 const {path}=await setup(t), {cdp,calls}=transport([locked])
 await pickProject(cdp,path,bytes)
 assert.deepEqual(calls,{probes:[[],[path],[],[path]],imports:[[path]],released:1})
 assert.deepEqual(await readFile(path),bytes)
})

test('persistent read failures and non-transient errors never reach the editor',async t=>{
 const {path}=await setup(t)
 for(const probes of [[locked,locked,locked],[{ok:false,error:'SecurityError'}]]){
  const count=probes.length
  const {cdp,calls}=transport(probes)
  await assert.rejects(pickProject(cdp,path,bytes),/unreadable|Unexpected browser selection/)
  assert.equal(calls.probes.length,count*2)
  assert.equal(calls.released,1)
  assert.deepEqual(calls.imports,[])
 }
})

test('browser length, hash or last-moment disk drift blocks import',async t=>{
 const {path}=await setup(t)
 for(const changed of [{bytes:49},{sha256:'f'.repeat(64)}]){
  const {cdp,calls}=transport([{...expected,...changed}])
  await assert.rejects(pickProject(cdp,path,bytes),/differs/)
  assert.deepEqual(calls.imports,[])
 }
 const {cdp,calls}=transport([],{mutate:()=>writeFile(path,Buffer.alloc(50))})
 await assert.rejects(pickProject(cdp,path,bytes),/changed before editor/)
 assert.deepEqual(calls.imports,[])
})

test('busy editor cannot consume a selection and a real import failure is never retried',async t=>{
 const {path}=await setup(t)
 const a=transport([],{busy:true}),b=transport([],{failed:true})
 await assert.rejects(pickProject(a.cdp,path,bytes),/still busy/)
 assert.equal(a.calls.imports.length,0)
 await assert.rejects(pickProject(b.cdp,path,bytes),/Import failed/)
 assert.deepEqual(b.calls.imports,[[path]])
})
