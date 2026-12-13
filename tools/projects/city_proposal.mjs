/** Read-only proposal producer: no live writes, network, provider or approval. */
import {open,writeFile} from 'node:fs/promises'
import {inspectProjectArchive,PROJECT_ARCHIVE_MAX_BYTES} from '../../packages/core/src/projectArchive.ts'
import {projectJsonBytes,projectSha256,readProjectJson} from '../../packages/core/src/projectArchiveFormat.ts'
import {inspectCityProposal} from '../../packages/core/src/cityProposal.ts'
async function bounded(path,limit){
 const f=await open(path,'r')
 try{
  const stat=await f.stat();if(!stat.isFile()||stat.size>limit)throw new RangeError('Expected bounded input file')
  const bytes=Buffer.alloc(limit+1),{bytesRead}=await f.read(bytes,0,bytes.length,0)
  if(bytesRead!==stat.size)throw new RangeError('Input changed during read')
  return bytes.subarray(0,bytesRead)
 }finally{await f.close()}
}
try{
 const [base,edits,out,...rest]=process.argv.slice(2)
 if(!base||!edits||!out?.endsWith('.oeproposal')||rest.length)throw new Error('Usage: node tools/projects/city_proposal.mjs ACTIVE.openenviro EDITS.json OUTPUT.oeproposal')
 const {document}=await inspectProjectArchive(await bounded(base,PROJECT_ARCHIVE_MAX_BYTES))
 const bytes=projectJsonBytes({kind:'openenviro-city-proposal',schemaVersion:1,baseSha256:await projectSha256(projectJsonBytes(document)),edits:readProjectJson(await bounded(edits,8192))})
 const proposal=await inspectCityProposal(bytes,document),replay=proposal.replay
 if(replay.status!=='READY')throw new RangeError('Proposal does not produce a valid live calculation')
 await writeFile(out,bytes,{flag:'wx'})
 process.stdout.write(JSON.stringify({status:'PREVIEW_ONLY',baseRevision:document.revision,proposedRevision:proposal.document.revision,summary:replay.summary})+'\n')
}catch(error){process.stderr.write('City proposal refused: '+(error instanceof Error?error.message:String(error))+'\n');process.exitCode=1}
