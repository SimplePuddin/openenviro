/** Read-only current V1 archive replay. The example must be explicitly requested. */
import {readFileSync} from 'node:fs'
import {captured} from '../../unified/session.mjs'
import {compute,check,exact} from '../../unified/engine.ts'
import {blankProjectDraft} from '../../../packages/core/src/projectTemplateBase.ts'
import {projectDocumentFromDraft} from '../../../packages/core/src/projectSchema.ts'
import {encodeProjectArchive} from '../../../packages/core/src/projectArchive.ts'
import {parseProjectJson} from '../../../packages/core/src/projectArchiveFormat.ts'
const archiveMode=process.argv[2]==='archive'
let bytes
if(archiveMode){
 bytes=readFileSync(0);check(bytes.length>=22&&bytes.length<=1048576,'V1 archive byte limit')
}else{
 check(process.argv.length===2,'unknown mode')
 const job=parseProjectJson(readFileSync(0,'utf8'))
 exact(job,['mode','parameters']);check(job.mode==='example','explicit example required')
 const draft=blankProjectDraft('si-250k')
 exact(job.parameters,Object.keys(draft.parameters))
 Object.assign(draft,{name:'Scientific Intelligence (synthetic)',city:'SI',country:'Synthetic teaching case'})
 for(const [key,value] of Object.entries(job.parameters))draft.parameters[key]={value,source:'synthetic'}
 bytes=await encodeProjectArchive(projectDocumentFromDraft(draft))
}
const source=await captured(bytes),run=await compute(source.document)
check(run.replay.annual&&run.replay.annual.length<=50,'one to fifty service years required')
process.stdout.write(JSON.stringify({status:'READY',scope:'READ_ONLY_V1_GENERATED_WASTE',...(!archiveMode?{archive:Buffer.from(bytes).toString('base64')}:{}),archiveSha256:source.archive,document:run.document,documentSha256:source.base,run:run.digest,models:run.executed,rows:run.replay.annual}))
