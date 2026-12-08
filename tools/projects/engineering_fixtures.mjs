import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {encodeEngineeringArchive,inspectEngineeringArchive} from '../../packages/core/src/engineeringArchive.ts';
import {replayEngineeringProject,ENGINEERING_TABLES} from '../../packages/core/src/engineeringProject.ts';
import {projectJsonBytes,projectResultsAgree} from '../../packages/core/src/projectArchiveFormat.ts';
import {engineeringVectors,engineeringBenchmark,engineeringExample} from './engineering_vectors.mjs';

async function main(){
  const [command,path]=process.argv.slice(2);assert.ok(path);const folder=resolve(path);
  if(command==='generate'){
    await mkdir(folder,{recursive:true});const expected=engineeringVectors();assert.equal(expected.length,24);
    assert.deepEqual(JSON.parse(await readFile(new URL('./engineering_tables.json',import.meta.url),'utf8')),ENGINEERING_TABLES);
    for(const {id,document} of expected){await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeEngineeringArchive(document));}
    console.log(JSON.stringify({status:'PASS',cases:expected.length}));
  }else if(command==='verify'){
    const files=(await readdir(folder)).filter(name=>name.endsWith('.python.openenviro'));assert.equal(files.length,24);
    for(const name of files){const id=name.slice(0,-'.python.openenviro'.length),checked=await inspectEngineeringArchive(new Uint8Array(await readFile(join(folder,name))));const original=JSON.parse(await readFile(join(folder,id+'.json'),'utf8'));assert.deepEqual(checked.document,original);assert.ok(projectResultsAgree(checked.replay,replayEngineeringProject(original)));}
    console.log(JSON.stringify({status:'PASS',cases:files.length}));
  }else if(command==='examples'){
    await mkdir(folder,{recursive:true});
    for(const [id,document] of [['connected-teaching',engineeringExample()],['connected-analytic',engineeringBenchmark()]]){await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeEngineeringArchive(document));}
    console.log('ENGINEERING EXAMPLES PASS: two original teaching cases');
  }else throw new Error('Expected generate, verify or examples');
}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))await main();
