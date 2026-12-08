import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {encodeTransportArchive,inspectTransportArchive} from '../../packages/core/src/transportArchive.ts';
import {replayTransportProject,TRANSPORT_MODEL_ID,TRANSPORT_MODEL_FINGERPRINT,TRANSPORT_LOAD_STREAMS,TRANSPORT_INPUT_FIELDS,TRANSPORT_FLOW_FIELDS} from '../../packages/core/src/transportProject.ts';
import {projectJsonBytes,projectResultsAgree} from '../../packages/core/src/projectArchiveFormat.ts';
import {transportVectors,transportBenchmark,transportExample} from './transport_vectors.mjs';
export function transportContract(){return {model:{id:TRANSPORT_MODEL_ID,fingerprint:TRANSPORT_MODEL_FINGERPRINT},loadStreams:TRANSPORT_LOAD_STREAMS,inputFields:TRANSPORT_INPUT_FIELDS,flowFields:TRANSPORT_FLOW_FIELDS};}
async function main(){
 const [command,path]=process.argv.slice(2);assert.ok(path);const folder=resolve(path);
 if(command==='generate'){
  await mkdir(folder,{recursive:true});const expected=transportVectors();assert.deepEqual(JSON.parse(await readFile(new URL('./transport_contract.json',import.meta.url),'utf8')),transportContract());
  for(const {id,expected:status,document} of expected){assert.equal(replayTransportProject(document).status,status,id);await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeTransportArchive(document));}
  console.log(JSON.stringify({status:'PASS',cases:expected.length}));
 }else if(command==='verify'){
  const files=(await readdir(folder)).filter(name=>name.endsWith('.python.openenviro')),expected=transportVectors();assert.equal(files.length,expected.length);
  for(const {id,expected:status,document} of expected){const name=id+'.python.openenviro';assert.ok(files.includes(name));const checked=await inspectTransportArchive(new Uint8Array(await readFile(join(folder,name))));assert.deepEqual(checked.document,document);assert.equal(checked.replay.status,status,id);assert.ok(projectResultsAgree(checked.replay,replayTransportProject(document)),id);}
  console.log(JSON.stringify({status:'PASS',cases:files.length}));
 }else if(command==='examples'){
  await mkdir(folder,{recursive:true});for(const [id,document] of [['transport-teaching',transportExample()],['transport-analytic',transportBenchmark()]]){await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeTransportArchive(document));}
  console.log('TRANSPORT EXAMPLES PASS: two independent teaching cases');
 }else throw new Error('Expected generate, verify or examples');
}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))await main();
