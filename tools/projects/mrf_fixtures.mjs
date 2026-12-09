import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {encodeMrfArchive,inspectMrfArchive} from '../../packages/core/src/mrfArchive.ts';
import {replayMrfProject,MRF_PROJECT_MODEL_ID,MRF_PROJECT_MODEL_FINGERPRINT,MRF_COMPONENT_NUMBERS,MRF_STAGE_NUMBERS,MRF_ANNUAL_ASSUMPTION} from '../../packages/core/src/mrfProject.ts';
import {MRF_LIMITS} from '../../packages/core/src/mrf.ts';
import {projectJsonBytes,projectResultsAgree} from '../../packages/core/src/projectArchiveFormat.ts';
import {mrfVectors,mrfExample,mrfAnnualExample,mrfWaterExample} from './mrf_vectors.mjs';
export function mrfContract(){return {model:{id:MRF_PROJECT_MODEL_ID,fingerprint:MRF_PROJECT_MODEL_FINGERPRINT},scope:'connected-city-mrf-v1',limits:MRF_LIMITS,componentNumbers:MRF_COMPONENT_NUMBERS,stageNumbers:MRF_STAGE_NUMBERS,annualAssumption:MRF_ANNUAL_ASSUMPTION};}
async function main(){
 const [command,path]=process.argv.slice(2);assert.ok(path);const folder=resolve(path);
 if(command==='generate'){
  await mkdir(folder,{recursive:true});const expected=mrfVectors();assert.deepEqual(JSON.parse(await readFile(new URL('./mrf_contract.json',import.meta.url),'utf8')),mrfContract());
  for(const {id,expected:status,document} of expected){assert.equal(replayMrfProject(document).status,status,id);await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeMrfArchive(document));}
  console.log(JSON.stringify({status:'PASS',cases:expected.length}));
 }else if(command==='verify'){
  const files=(await readdir(folder)).filter(name=>name.endsWith('.python.openenviro')),expected=mrfVectors();assert.equal(files.length,expected.length);
  for(const {id,expected:status,document} of expected){const name=id+'.python.openenviro';assert.ok(files.includes(name));const checked=await inspectMrfArchive(new Uint8Array(await readFile(join(folder,name))));assert.deepEqual(checked.document,document);assert.equal(checked.replay.status,status,id);assert.ok(projectResultsAgree(checked.replay,replayMrfProject(document)),id);}
  console.log(JSON.stringify({status:'PASS',cases:files.length}));
 }else if(command==='examples'){
  await mkdir(folder,{recursive:true});for(const [id,document] of [['mrf-teaching',mrfExample()],['mrf-annual',mrfAnnualExample()],['mrf-with-water',mrfWaterExample()]]){await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeMrfArchive(document));}
  console.log('MRF EXAMPLES PASS: three explicit synthetic cases');
 }else throw new Error('Expected generate, verify or examples');
}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))await main();
