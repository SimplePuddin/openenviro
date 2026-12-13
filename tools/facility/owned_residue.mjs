/** Replay exact upstream files before secondary storage preview or standalone workspace creation. */
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {lstat,open,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {previewOwnedDisposal} from './owned_disposal.mjs';
import {decodePlan,ownMaterialBytes} from '../studios/material-routing.mjs';
import {createResidueContext,previewResiduePlan,residueTemplate} from './residue_ledger.mjs';
const LIMIT=524288,FILES=['residue_ledger.mjs','owned_residue.py','owned_residue.mjs'];
const sha=b=>createHash('sha256').update(b).digest('hex');
export const RESIDUE_MODEL_FINGERPRINT='sha256:'+sha(FILES.map(p=>p+':'+sha(readFileSync(new URL(p,import.meta.url),'utf8').replace(/\r\n/g,'\n'))+'\n').join(''));
const need=(ok,message)=>{if(!ok)throw new RangeError(message);};
export async function inspectOwnedResidue(...sources){need(sources.length===7,'Seven exact upstream files required');const f=sources.map((x,j)=>ownMaterialBytes(x,j===0?1048576:LIMIT));const replay=await previewOwnedDisposal(...f);const context=createResidueContext(replay,decodePlan(f[3]),RESIDUE_MODEL_FINGERPRINT);return {context,planTemplate:residueTemplate(context)};}
export async function previewOwnedResidue(...sources){need(sources.length===8,'Seven upstream files and residue plan required');const p=ownMaterialBytes(sources.pop(),LIMIT);const {context}=await inspectOwnedResidue(...sources);return {...previewResiduePlan(context,decodePlan(p)),residuePlanSha256:sha(p)};}
async function bounded(path,max){const s=await lstat(path);need(s.isFile()&&!s.isSymbolicLink()&&s.size<=max,'Invalid file or size');const f=await open(path,'r');try{const b=Buffer.alloc(max+1);let n=0;while(n<b.length){const {bytesRead}=await f.read(b,n,b.length-n,null);if(!bytesRead)break;n+=bytesRead;}need(n>0&&n<=max,'Invalid input length');return b.subarray(0,n);}finally{await f.close();}}
async function main(){const [cmd,...args]=process.argv.slice(2);need(['inspect','preview','workspace'].includes(cmd),'Usage: owned_residue.mjs inspect|preview|workspace ARCHIVE ROUTING CONNECTED INTAKE DISPOSAL AD COMPOST [RESIDUE_PLAN] [--out FILE]');const n=cmd==='inspect'?7:8;need(args.length===n||(args.length===n+2&&args[n]==='--out'),'Invalid arguments');const f=await Promise.all(args.slice(0,n).map((p,j)=>bounded(p,j===0?1048576:LIMIT)));let data;if(cmd==='workspace'){const {renderResidueWorkspace}=await import('../studios/residue_workspace.mjs');const {context}=await inspectOwnedResidue(...f.slice(0,7));const p=decodePlan(f[7]);previewResiduePlan(context,p);data=Buffer.from(renderResidueWorkspace(context,p));need(data.length<=262144,'Standalone workspace budget exceeded');}else{const r=cmd==='inspect'?await inspectOwnedResidue(...f):await previewOwnedResidue(...f);data=Buffer.from(JSON.stringify(r)+'\n');need(data.length<=4*1024*1024,'Report size limit');}if(args.length>n)await writeFile(args[n+1],data,{flag:'wx'});else process.stdout.write(data);}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))try{await main();}catch(error){console.error('OWNED RESIDUE STOP:',error.message);process.exitCode=1;}
