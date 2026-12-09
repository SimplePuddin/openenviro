/** Shared deterministic STORE envelope. Each version retains its own document,
 * replay, record validator and error vocabulary. No workspace state is touched. */
import {decodeProjectZip,encodeProjectZip,projectJsonBytes,readProjectJson,projectSha256} from './projectArchiveFormat.ts';

export async function encodeProjectArchiveEnvelope(project:Uint8Array,results:Uint8Array,version:number,scope:string):Promise<Uint8Array>{
 const manifest={format:'openenviro-project-archive',version,scope,encoding:'UTF-8',compression:'STORE',resultPolicy:{absoluteTolerance:1e-7,relativeTolerance:1e-10},entries:[
  {name:'project.json',bytes:project.length,sha256:await projectSha256(project)},
  {name:'results.json',bytes:results.length,sha256:await projectSha256(results)},
 ]};
 return encodeProjectZip({'manifest.json':projectJsonBytes(manifest),'project.json':project,'results.json':results});
}

type RecordReader=(value:unknown,keys:string[],label:string)=>Record<string,unknown>;
type Check=(condition:unknown,message:string)=>void;
export async function readProjectArchiveEnvelope(input:Uint8Array,version:number,scope:string,record:RecordReader,check:Check,legacyMessages=false){
 const parts=decodeProjectZip(input);
 const manifest=record(readProjectJson(parts['manifest.json']),['format','version','scope','encoding','compression','resultPolicy','entries'],'Manifest');
 check(manifest.format==='openenviro-project-archive'&&manifest.version===version&&manifest.scope===scope&&manifest.encoding==='UTF-8'&&manifest.compression==='STORE',legacyMessages?'unsupported format, version or scope':'unsupported format/version/scope');
 const policy=record(manifest.resultPolicy,['absoluteTolerance','relativeTolerance'],'Replay policy');
 check(policy.absoluteTolerance===1e-7&&policy.relativeTolerance===1e-10,legacyMessages?'unsupported replay tolerance':'unsupported tolerances');
 check(Array.isArray(manifest.entries)&&manifest.entries.length===2,legacyMessages?'manifest entry list':'entry list');
 for(const [index,name] of (['project.json','results.json'] as const).entries()){
  const entry=record((manifest.entries as unknown[])[index],['name','bytes','sha256'],'Entry');
  check(entry.name===name&&entry.bytes===parts[name].length&&typeof entry.sha256==='string'&&/^[0-9a-f]{64}$/.test(entry.sha256)&&entry.sha256===await projectSha256(parts[name]),'SHA-256 or size mismatch'+(legacyMessages?': '+name:''));
 }
 return parts;
}
