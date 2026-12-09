import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';import {fileURLToPath} from 'node:url';
import {encodeMaterialArchive,inspectMaterialArchive} from '../../packages/core/src/materialArchive.ts';
import {replayMaterialProject,MATERIAL_MODEL_ID,MATERIAL_MODEL_FINGERPRINT,MATERIAL_LOAD_STREAMS,MATERIAL_MAX_COMPONENTS,ELEMENTS} from '../../packages/core/src/materialProject.ts';
import {ATOMIC_MASSES} from '../../packages/core/src/elementalComposition.ts';
import {projectJsonBytes,projectResultsAgree} from '../../packages/core/src/projectArchiveFormat.ts';
import {materialVectors,materialBenchmark,materialExample} from './material_vectors.mjs';
export function materialContract(){return {model:{id:MATERIAL_MODEL_ID,fingerprint:MATERIAL_MODEL_FINGERPRINT},loadStreams:MATERIAL_LOAD_STREAMS,maximumComponents:MATERIAL_MAX_COMPONENTS,elements:ELEMENTS,atomicMasses:ATOMIC_MASSES};}
async function main(){const [command,path]=process.argv.slice(2);assert.ok(path);const folder=resolve(path);
 if(command==='generate'){await mkdir(folder,{recursive:true});const expected=materialVectors();assert.deepEqual(JSON.parse(await readFile(new URL('./material_contract.json',import.meta.url),'utf8')),materialContract());for(const {id,expected:status,document} of expected){assert.equal(replayMaterialProject(document).status,status,id);await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeMaterialArchive(document));}console.log(JSON.stringify({status:'PASS',cases:expected.length}));}
 else if(command==='verify'){const files=(await readdir(folder)).filter(name=>name.endsWith('.python.openenviro')),expected=materialVectors();assert.equal(files.length,expected.length);for(const {id,expected:status,document} of expected){const name=id+'.python.openenviro';assert.ok(files.includes(name));const checked=await inspectMaterialArchive(new Uint8Array(await readFile(join(folder,name))));assert.deepEqual(checked.document,document);assert.equal(checked.replay.status,status,id);assert.ok(projectResultsAgree(checked.replay,replayMaterialProject(document)),id);}console.log(JSON.stringify({status:'PASS',cases:files.length}));}
 else if(command==='examples'){await mkdir(folder,{recursive:true});for(const [id,document] of [['material-teaching',materialExample()],['material-analytic',materialBenchmark()]]){await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeMaterialArchive(document));}console.log('MATERIAL EXAMPLES PASS: two selected-stream teaching cases');}
 else throw new Error('Expected generate, verify or examples');
}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))await main();
