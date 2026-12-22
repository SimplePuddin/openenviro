import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {verifyAcademyBackup} from './academy_backup_transport.mjs'
import {selectWorkspaceFile} from './workspace_file_transport.mjs'

const filename='openenviro-academy-progress.json'
const original={attempts:[{id:1,hintLevel:0},{id:2,hintLevel:3}]}
const bytes=Buffer.from(JSON.stringify(original))
const identity={bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}
const valid={ok:true,...identity}
const locked={ok:false,error:'NotReadableError'}

async function fixture(t,options={}){
  const profile=await mkdtemp(join(tmpdir(),'academy QA-'))
  t.after(()=>rm(profile,{recursive:true,force:true}))
  const dir=join(profile,'oe-academy-downloads'),path=join(dir,filename)
  const actions=[],targets=[],selections=[],probes=[...(options.probes??[])]
  const event={events:1,file:{filename,...identity},...options.event}
  let data=original,stage='initial',observe,city='city',stops=0,resets=0
  const cdp={
    observeDownloadEvents(fn){observe=fn;return ()=>{stops++}},
    async send(method,p){
      switch(method){
        case 'Page.setDownloadBehavior':targets.push(p.downloadPath);return
        case 'DOM.enable':return
        case 'Runtime.evaluate':return {result:{objectId:p.expression.includes('observeAcademy')?'observation':'probe'}}
        case 'DOM.getDocument':return {root:{nodeId:1}}
        case 'DOM.querySelector':assert.equal(p.selector,'#oe-ac-backup');return {nodeId:5}
        case 'Runtime.releaseObject':return
        case 'DOM.setFileInputFiles':
          if(p.objectId==='probe')return
          assert.equal(p.nodeId,5)
          assert.deepEqual(p.files,[path])
          assert.equal(stage,'empty')
          selections.push(path)
          if(options.earlyWrite)data=original
          if(options.changed)await writeFile(path,'{}')
          if(options.changedCity)city='different'
          stage='pending'
          return
        case 'Runtime.callFunctionOn':
          if(p.objectId==='probe')return {result:{value:probes.shift()??valid}}
          return {result:{value:event}}
        default:throw Error(method)
      }
    },
    async eval(expression){
      if(expression.includes('city-scenarios'))return city
      if(stage==='empty')resets++
      const settling=stage==='empty'&&resets===1
      return {ready:!settling,selected:0,resetting:settling,stale:false,alert:null,rows:data.attempts.length,
        confirmation:stage==='pending'?'enabled':'absent',restored:stage==='restored',
        ...(stage==='pending'?options.view:{})}
    }
  }
  const act=async action=>{
    actions.push(action)
    if(action==='backup'){
      assert.deepEqual(targets,[dir])
      const payload=options.payload??bytes
      await writeFile(path,payload)
      observe({method:'Page.downloadWillBegin',params:{guid:'a',suggestedFilename:options.filename??filename}})
      observe({method:'Page.downloadProgress',params:{guid:'a',state:options.download??'completed',receivedBytes:payload.length,totalBytes:payload.length}})
    }
    if(action==='reset-request'&&options.earlyReset)data={attempts:[]}
    if(action==='reset-confirm'){data={attempts:[]};stage='empty'}
    if(action==='restore'){data=options.restored??original;stage='restored'}
  }
  const until=async(fn,label)=>{
    for(let i=0;i<4;i++){const result=await fn();if(result)return result}
    throw Error('Timed out: '+label)
  }
  return {profile,dir,path,actions,selections,targets,cdp,stops:()=>stops,resets:()=>resets,
    run:()=>verifyAcademyBackup({cdp,profile,act,store:async()=>data,city:'city',original,until})}
}

test('completed backup, settled reset, exactly one import and a separate consent',async t=>{
  const f=await fixture(t)
  const result=await f.run()
  assert.deepEqual(result.attempts,[2,0,0,2])
  assert.deepEqual(result.event.file,{filename,...identity})
  assert.deepEqual(f.actions,['backup','reset-request','reset-confirm','restore'])
  assert.deepEqual(f.selections,[f.path])
  assert.equal(f.resets(),2)
  assert.deepEqual(f.targets,[f.dir,f.profile])
  assert.equal(f.stops(),1)
})
test('only the detached selection retries a transient read',async t=>{
  const f=await fixture(t,{probes:[locked,valid]})
  assert.deepEqual((await f.run()).probe.attempts,[locked,valid])
  assert.equal(f.selections.length,1)
})
test('a stale directory cannot be overwritten or reused',async t=>{
  const f=await fixture(t)
  await mkdir(f.dir)
  await writeFile(f.path,'keep')
  await assert.rejects(f.run(),/EEXIST/)
  assert.equal(await readFile(f.path,'utf8'),'keep')
  assert.deepEqual(f.actions,[])
})
test('cancelled, misnamed, incomplete or different backups never reset progress',async t=>{
  for(const options of [{download:'canceled'},{filename:'old.json'},{payload:Buffer.from('{')},{payload:Buffer.from('{"attempts":[{},{}]}')}]){
    const f=await fixture(t,options)
    await assert.rejects(f.run(),/Academy export/)
    assert.deepEqual(f.actions,['backup'])
    assert.deepEqual(f.targets,[f.dir,f.profile])
    assert.equal(f.stops(),1)
  }
})
test('permanent locks, security errors and probe mismatch stop before reset',async t=>{
  for(const probes of [[locked,locked,locked],[{ok:false,error:'SecurityError'}],[{...valid,sha256:'0'.repeat(64)}]]){
    const f=await fixture(t,{probes})
    await assert.rejects(f.run(),/unreadable|selection failure|digest differs/)
    assert.deepEqual(f.actions,['backup'])
  }
})
test('no confirmation on timeout and no second application selection',async t=>{
  const f=await fixture(t,{view:{confirmation:'absent'}})
  await assert.rejects(f.run(),/Timed out: backup validation and confirmation.*"confirmation":"absent"/)
  assert.equal(f.selections.length,1)
  assert.ok(!f.actions.includes('restore'))
})
test('stale view, application error, disabled restore and observer failures cannot trigger consent',async t=>{
  for(const options of [{view:{stale:true}},{view:{alert:'Backup rejected'}},{view:{confirmation:'disabled'}},
      {event:{events:2}},{event:{error:'NotReadableError'}},{event:{file:{filename,...identity,bytes:1}}}]){
    const f=await fixture(t,options)
    await assert.rejects(f.run(),/Academy backup validation and confirmation/)
    assert.equal(f.selections.length,1)
    assert.ok(!f.actions.includes('restore'))
  }
})
test('detect changes to the source, history or city before confirmation',async t=>{
  for(const options of [{earlyReset:true},{earlyWrite:true},{changedCity:true},{changed:true}]){
    const f=await fixture(t,options)
    await assert.rejects(f.run(),/Academy (reset|backup validation and confirmation)/)
    assert.ok(!f.actions.includes('restore'))
  }
})
test('two incorrect attempts cannot establish restoration',async t=>{
  const f=await fixture(t,{restored:{attempts:[{id:2},{id:1}]}})
  await assert.rejects(f.run(),/Restored attempts differ/)
  assert.equal(f.actions.filter(x=>x==='restore').length,1)
})
test('readable invalid workspace bytes still reach the real file selection exactly once',async t=>{
  const f=await fixture(t,{probes:[locked,valid]})
  const path=join(f.profile,'broken.openenviro')
  await writeFile(path,bytes)
  let calls=0
  const result=await selectWorkspaceFile(f.cdp,path,async()=>{calls++})
  assert.equal(calls,1)
  assert.equal(result.attempts.length,2)
})
test('workspace failures are terminal and cannot be converted into application retries',async t=>{
  for(const mode of ['probe','change','application']){
    const f=await fixture(t,{probes:mode==='probe'?[{...valid,bytes:1}]:[]})
    const path=join(f.profile,'sample.openenviro')
    await writeFile(path,bytes)
    let calls=0
    await assert.rejects(selectWorkspaceFile(f.cdp,path,async()=>{
      calls++
      if(mode==='change')await writeFile(path,'{}')
      if(mode==='application')throw Error('application failed')
    }),/length differs|changed during selection|application failed/)
    assert.equal(calls,mode==='probe'?0:1)
  }
})
test('all ten workspace selectors probe the real path before exactly one assignment',async()=>{
  const names=['ad','engineering','material','mrf','operations','transport','water','wte'].map(n=>n+'_workspace')
  for(const name of [...names,'landfill_replay','policy_comparison']){
    const source=await readFile(new URL('./'+name+'_browser_checks.mjs',import.meta.url),'utf8')
    assert.equal(source.match(/await selectWorkspaceFile\(cdp,(path|file),\(\)=>cdp\.send\('DOM\.setFileInputFiles'/g)?.length,1,name)
    assert.equal(source.match(/cdp\.send\('DOM\.setFileInputFiles'/g)?.length,1,name)
  }
})
