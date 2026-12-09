import assert from 'node:assert/strict';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {wteProjectVectors} from './wte_project_vectors.mjs';
import {encodeWteArchive,inspectWteArchive} from '../../packages/core/src/wteArchive.ts';
import {parseWteProject,replayWteProject} from '../../packages/core/src/wteProject.ts';
import {projectJsonBytes,projectResultsAgree} from '../../packages/core/src/projectArchiveFormat.ts';
const [command,path]=process.argv.slice(2);assert.ok(path);const folder=resolve(path),vectors=wteProjectVectors();
if(command==='generate'){
 await mkdir(folder,{recursive:true});
 for(const {id,status,document} of vectors){assert.equal(replayWteProject(document).status,status,id);await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeWteArchive(document));}
}else if(command==='verify'){
 assert.equal((await readdir(folder)).filter(n=>n.endsWith('.python.openenviro')).length,vectors.length);
 for(const {id,status,document} of vectors){const x=await inspectWteArchive(new Uint8Array(await readFile(join(folder,id+'.python.openenviro'))));assert.equal(x.replay.status,status,id);assert.ok(projectResultsAgree(x.document,parseWteProject(document)),id);assert.ok(projectResultsAgree(x.replay,replayWteProject(document)),id);}
}else throw new Error('Expected generate or verify');
console.log(JSON.stringify({status:'PASS',cases:vectors.length}));
