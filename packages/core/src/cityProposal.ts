/** Untrusted, read-only external city proposal V1. Not an archive or an approval. */
import {editProjectDocument,parseProjectDocument,type ProjectDocument} from './projectSchema.ts'
import {PROJECT_PARAMETERS,type ProjectParameter} from './projectContracts.ts'
import {projectJsonBytes,projectSha256,readProjectJson} from './projectArchiveFormat.ts'
import {replayKernelProject} from './projectDependency.ts'
import {parseCanonicalEngineeringNumber} from './localizedNumber.ts'

export async function inspectCityProposal(bytes:Uint8Array,active:ProjectDocument){
 const base=parseProjectDocument(active)
 if(bytes.length>8192)throw new RangeError('Oversized city proposal')
 const p=readProjectJson(bytes) as {kind:string;schemaVersion:number;baseSha256:string;edits:Record<string,unknown>}
 if(p?.kind!=='openenviro-city-proposal'||p.schemaVersion!==1||Object.keys(p).length!==4||p.baseSha256!==await projectSha256(projectJsonBytes(base))||!p.edits||typeof p.edits!=='object'||Array.isArray(p.edits))throw new RangeError('Invalid or stale city proposal')
 const edits:Partial<Record<ProjectParameter,number>>={}
 for(const [key,raw] of Object.entries(p.edits)){
  if(!Object.hasOwn(PROJECT_PARAMETERS,key)||typeof raw!=='string')throw new RangeError('Unknown or invalid proposal parameter')
  const k=key as ProjectParameter,value=parseCanonicalEngineeringNumber(raw)
  if(!Number.isFinite(value)||value===base.parameters[k].value)throw new RangeError('Invalid or unchanged proposal value')
  edits[k]=value
 }
 if(!Object.keys(edits).length)throw new RangeError('Empty city proposal')
 const document=editProjectDocument(base,edits),replay=replayKernelProject(document)
 return {document,base,replay,integrity:'PROPOSAL' as const,resultStatus:replay.status==='READY'?'COMPUTED' as const:'NOT_READY' as const}
}
