/** Source CLI for the shared portable project-bound material routing engine. */
import {open, lstat, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inspectRouting,previewRouting,encodePlan} from '../studios/material-routing.mjs';
export {inspectRouting,previewRouting};
const need=(ok,message)=>{if(!ok)throw new RangeError(message);};
async function inputFile(path,max){const stat=await lstat(path);need(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=max,'Invalid input file or size');const f=await open(path,'r');try{const b=Buffer.alloc(max+1);let count=0;while(count<b.length){const {bytesRead}=await f.read(b,count,b.length-count,null);if(!bytesRead)break;count+=bytesRead;}need(count<=max,'Input grew beyond size limit');return b.subarray(0,count);}finally{await f.close();}}
async function main(){const [command,archivePath,...args]=process.argv.slice(2);need(['inspect','template','preview'].includes(command)&&archivePath,'Usage: material_routing.mjs inspect|template ARCHIVE [--out FILE] | preview ARCHIVE PLAN [--out FILE]');let plan;if(command==='preview'){need(args.length>0&&args[0]!=='--out','Plan path required');plan=await inputFile(args.shift(),512*1024);}need(args.length===0||(args.length===2&&args[0]==='--out'),'Unexpected CLI arguments');const archive=await inputFile(archivePath,1024*1024);const result=command==='preview'?await previewRouting(archive,plan):await inspectRouting(archive);const output=encodePlan(command==='template'?result.planTemplate:result);if(args.length)await writeFile(args[1],output,{flag:'wx'});else process.stdout.write(output);}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))try{await main();}catch(error){console.error('MATERIAL ROUTING STOP:',error.message);process.exitCode=1;}
