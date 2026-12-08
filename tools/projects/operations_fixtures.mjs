import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {encodeOperationsArchive,inspectOperationsArchive} from '../../packages/core/src/operationsArchive.ts';
import {replayOperationsProject,OPERATIONS_MODEL_ID,OPERATIONS_MODEL_FINGERPRINT,canonicalFleetAssumptions,OPERATIONS_FLOW_BASIS,OPERATIONS_FLOW_UNITS} from '../../packages/core/src/operationsProject.ts';
import {projectJsonBytes,projectResultsAgree} from '../../packages/core/src/projectArchiveFormat.ts';
import {operationsVectors,operationsBenchmark,operationsExample} from './operations_vectors.mjs';

async function main(){
  const [command,path]=process.argv.slice(2);assert.ok(path);const folder=resolve(path);
  if(command==='generate'){
    await mkdir(folder,{recursive:true});const expected=operationsVectors();assert.equal(expected.length,43);
    const contract={model:{id:OPERATIONS_MODEL_ID,fingerprint:OPERATIONS_MODEL_FINGERPRINT},fleetBases:{synthetic:canonicalFleetAssumptions('synthetic'),historical:canonicalFleetAssumptions('historical')},flowBasis:OPERATIONS_FLOW_BASIS,flowUnits:OPERATIONS_FLOW_UNITS};
    assert.deepEqual(JSON.parse(await readFile(new URL('./operations_contract.json',import.meta.url),'utf8')),contract);
    for(const {id,expected:status,document} of expected){assert.equal(replayOperationsProject(document).status,status,id);await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeOperationsArchive(document));}
    console.log(JSON.stringify({status:'PASS',cases:expected.length}));
  }else if(command==='verify'){
    const files=(await readdir(folder)).filter(name=>name.endsWith('.python.openenviro')),expected=operationsVectors();assert.equal(files.length,expected.length);
    for(const {id,expected:status,document} of expected){const name=id+'.python.openenviro';assert.ok(files.includes(name));const checked=await inspectOperationsArchive(new Uint8Array(await readFile(join(folder,name))));assert.deepEqual(checked.document,document);assert.equal(checked.replay.status,status,id);assert.ok(projectResultsAgree(checked.replay,replayOperationsProject(document)),id);}
    console.log(JSON.stringify({status:'PASS',cases:files.length}));
  }else if(command==='examples'){
    await mkdir(folder,{recursive:true});
    for(const [id,document] of [['operations-teaching',operationsExample()],['operations-analytic',operationsBenchmark()]]){await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeOperationsArchive(document));}
    console.log('OPERATIONS EXAMPLES PASS: two original teaching cases');
  }else throw new Error('Expected generate, verify or examples');
}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))await main();
