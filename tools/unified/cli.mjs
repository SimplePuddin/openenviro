import {readFileSync,statSync} from 'node:fs'
import {captured,create,recover} from './session.mjs'
import {readProjectJson} from '../../packages/core/src/projectArchiveFormat.ts'
import {check} from './engine.ts'
function read(path,max){
  const s=statSync(path)
  check(s.isFile()&&s.size<=max,'input limit')
  const data=readFileSync(path);check(data.length===s.size,'input changed')
  return data
}
try{
  const [path,facts,...more]=process.argv.slice(2)
  check(path&&!more.length,'usage: node tools/unified/cli.mjs project.openenviro [facts.json] | journal.oejournal')
  const data=read(path,1048576)
  const owner=path.endsWith('.oejournal')&&!facts?await recover(new TextDecoder('utf-8',{fatal:true}).decode(data)):
    await create((await captured(data)).document,{facts:facts?readProjectJson(read(facts,16384)):{}})
  const {document,digest,outputs,replay,executed,reused}=owner.read()
  console.log(JSON.stringify({schema:'oe-run/1',tip:owner.tip(),document,digest,outputs,summary:replay.summary,executed,reused}))
}catch(e){console.error('Rejected:',e.message);process.exitCode=1}
