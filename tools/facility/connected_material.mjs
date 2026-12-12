/** V5 design-day material ownership graph. Uses the accepted routing and MRF engines. */
import {open,lstat,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {previewRouting} from '../studios/material-routing.mjs';
import {readProjectJson,projectSha256} from '../../packages/core/src/projectArchiveFormat.ts';
import {calculateMrf} from '../../packages/core/src/mrf.ts';
import {MRF_PROJECT_MODEL_FINGERPRINT} from '../../packages/core/src/mrfProjectIdentity.ts';
import {createConnectedMaterialEngine} from '../studios/connected-material-engine.mjs';
export const {inspectConnected,previewConnected}=createConnectedMaterialEngine({previewRouting,readProjectJson,projectSha256,calculateMrf,MRF_PROJECT_MODEL_FINGERPRINT});
const LIMIT=512*1024,OUTPUT_LIMIT=4*1024*1024;
const need=(ok,msg)=>{if(!ok)throw new RangeError(msg);};
async function inputFile(path,max){const s=await lstat(path);need(s.isFile()&&!s.isSymbolicLink()&&s.size<=max,'Invalid input file or size');const f=await open(path,'r');try{const b=Buffer.alloc(max+1);let n=0;while(n<b.length){const {bytesRead}=await f.read(b,n,b.length-n,null);if(!bytesRead)break;n+=bytesRead;}need(n<=max,'Input grew beyond size limit');return b.subarray(0,n);}finally{await f.close();}}
async function main(){const [cmd,archivePath,routingPath,...args]=process.argv.slice(2);need(['inspect','preview'].includes(cmd)&&archivePath&&routingPath,'Usage: connected_material.mjs inspect ARCHIVE ROUTING [--out FILE] | preview ARCHIVE ROUTING CONNECTED [--out FILE]');let plan;if(cmd==='preview'){need(args.length&&args[0]!=='--out','Connected plan required');plan=await inputFile(args.shift(),LIMIT);}need(args.length===0||(args.length===2&&args[0]==='--out'),'Unexpected CLI arguments');const a=await inputFile(archivePath,1024*1024),r=await inputFile(routingPath,LIMIT),result=cmd==='preview'?await previewConnected(a,r,plan):await inspectConnected(a,r);const bytes=Buffer.from(JSON.stringify(result)+'\n');need(bytes.length<=OUTPUT_LIMIT,'Report size limit');if(args.length)await writeFile(args[1],bytes,{flag:'wx'});else process.stdout.write(bytes);}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))try{await main();}catch(e){console.error('CONNECTED MATERIAL STOP:',e.message);process.exitCode=1;}
