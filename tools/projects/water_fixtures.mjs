import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {encodeWaterArchive,inspectWaterArchive} from '../../packages/core/src/waterArchive.ts';
import {replayWaterProject,WATER_MODEL_ID,WATER_MODEL_FINGERPRINT,WATER_HYDROLOGY_NUMBERS,WATER_QUALITY_SOURCES} from '../../packages/core/src/waterProject.ts';
import {LEACHATE_LIMITS} from '../../packages/core/src/leachate.ts';
import {projectJsonBytes,projectResultsAgree} from '../../packages/core/src/projectArchiveFormat.ts';
import {waterVectors,waterExample,waterBenchmark,waterPhaseExample} from './water_vectors.mjs';
export function waterContract(){return {model:{id:WATER_MODEL_ID,fingerprint:WATER_MODEL_FINGERPRINT},scope:'connected-city-water-v1',limits:LEACHATE_LIMITS,hydrologyNumbers:WATER_HYDROLOGY_NUMBERS,qualitySources:WATER_QUALITY_SOURCES};}
async function main(){
 const [command,path]=process.argv.slice(2);assert.ok(path);const folder=resolve(path);
 if(command==='generate'){
  await mkdir(folder,{recursive:true});const expected=waterVectors();assert.deepEqual(JSON.parse(await readFile(new URL('./water_contract.json',import.meta.url),'utf8')),waterContract());
  for(const {id,expected:status,document} of expected){assert.equal(replayWaterProject(document).status,status,id);await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeWaterArchive(document));}
  console.log(JSON.stringify({status:'PASS',cases:expected.length}));
 }else if(command==='verify'){
  const files=(await readdir(folder)).filter(name=>name.endsWith('.python.openenviro')),expected=waterVectors();assert.equal(files.length,expected.length);
  for(const {id,expected:status,document} of expected){const name=id+'.python.openenviro';assert.ok(files.includes(name));const checked=await inspectWaterArchive(new Uint8Array(await readFile(join(folder,name))));assert.deepEqual(checked.document,document);assert.equal(checked.replay.status,status,id);assert.ok(projectResultsAgree(checked.replay,replayWaterProject(document)),id);}
  console.log(JSON.stringify({status:'PASS',cases:files.length}));
 }else if(command==='examples'){
  await mkdir(folder,{recursive:true});for(const [id,document] of [['water-teaching',waterExample()],['water-analytic',waterBenchmark()],['water-phase',waterPhaseExample()]]){await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeWaterArchive(document));}
  console.log('WATER EXAMPLES PASS: three explicit synthetic cases');
 }else throw new Error('Expected generate, verify or examples');
}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))await main();
