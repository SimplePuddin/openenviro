#!/usr/bin/env node
/** V9 local CLI; no network, extraction or overwrite. */
import {open,lstat,writeFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {createWteProject,parseWteProject,replayWteProject} from '../../packages/core/src/wteProject.ts';
import {encodeWteArchive,inspectWteConnectedArchive} from '../../packages/core/src/wteArchive.ts';
import {inspectAdConnectedArchive} from '../../packages/core/src/adArchive.ts';
import {mrfObject} from '../../packages/core/src/mrfProjectValidation.ts';
import {projectJsonBytes,readProjectJson,projectSha256,PROJECT_ARCHIVE_MAX_BYTES,PROJECT_ARCHIVE_PART_MAX_BYTES} from '../../packages/core/src/projectArchiveFormat.ts';
const check=(condition,message)=>{if(!condition)throw new RangeError(message);};
async function boundedFile(path,limit){
 const info=await lstat(path);check(info.isFile()&&!info.isSymbolicLink()&&info.size<=limit,'Invalid local input file or size');
 const handle=await open(path,'r');try{const stat=await handle.stat();check(stat.isFile()&&stat.size<=limit,'Invalid opened input');const bytes=Buffer.alloc(limit+1);let offset=0;while(offset<bytes.length){const {bytesRead}=await handle.read(bytes,offset,bytes.length-offset,null);if(bytesRead===0)break;offset+=bytesRead;}check(offset<=limit,'Input grew beyond size limit');return new Uint8Array(bytes.subarray(0,offset));}finally{await handle.close();}
}
try{
 const [command,input,...args]=process.argv.slice(2);check(input&&['inspect','replay','pack','attach','validate'].includes(command),'Usage: wte_project_cli.mjs COMMAND INPUT [--settings FILE] [--out NEW_FILE] [--allow-draft]');
 const opts=new Map();for(let i=0;i<args.length;i++){const flag=args[i];check(['--settings','--out','--allow-draft'].includes(flag)&&!opts.has(flag),'Unknown or repeated option');if(flag==='--allow-draft')opts.set(flag,true);else{check(i+1<args.length&&!args[i+1].startsWith('--'),'Missing option value');opts.set(flag,args[++i]);}}
 check((command==='attach')===opts.has('--settings'),'Attach requires exactly one settings file');const packing=['pack','attach'].includes(command);check(packing||!opts.has('--allow-draft'),'Draft flag only for pack/attach');let bytes;
 if(packing){
  check(opts.has('--out')&&extname(opts.get('--out'))==='.openenviro','Pack/attach requires explicit new .openenviro output');let doc;
  if(command==='attach'){
   const base=await inspectAdConnectedArchive(await boundedFile(input,PROJECT_ARCHIVE_MAX_BYTES));check(['mrf','ad'].includes(base.kind),'V7 or V8 attachment only');
   const settings=mrfObject(readProjectJson(await boundedFile(opts.get('--settings'),PROJECT_ARCHIVE_PART_MAX_BYTES)),['wte','provenance'],'WtE attachment');doc=createWteProject({kind:base.kind,document:base.document},settings.wte,settings.provenance);
  }else doc=parseWteProject(readProjectJson(await boundedFile(input,PROJECT_ARCHIVE_PART_MAX_BYTES)));
  const replay=replayWteProject(doc);check(replay.status==='READY'||(opts.has('--allow-draft')&&replay.status==='MISSING_INPUT'),'Project is not ready; invalid projects cannot be exported by CLI');bytes=await encodeWteArchive(doc);
 }else if(command==='validate'){
  const {status,scopes,issues}=replayWteProject(parseWteProject(readProjectJson(await boundedFile(input,PROJECT_ARCHIVE_PART_MAX_BYTES))));bytes=projectJsonBytes({status,scopes,issues});
 }else{const item=await inspectWteConnectedArchive(await boundedFile(input,PROJECT_ARCHIVE_MAX_BYTES));bytes=projectJsonBytes(command==='inspect'?item:item.replay);}
 if(opts.has('--out')){await writeFile(opts.get('--out'),bytes,{flag:'wx'});console.log(JSON.stringify({status:'WRITTEN',bytes:bytes.length,sha256:await projectSha256(bytes)}));}else process.stdout.write(bytes);
}catch(error){console.error(JSON.stringify({status:'ERROR',error:String(error?.message??error).slice(0,1000)}));process.exitCode=2;}
