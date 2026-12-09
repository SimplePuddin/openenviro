import assert from 'node:assert/strict';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {adProjectVectors} from './ad_project_vectors.mjs';
import {encodeAdArchive,inspectAdArchive} from '../../packages/core/src/adArchive.ts';
import {parseAdProject,replayAdProject} from '../../packages/core/src/adProject.ts';
import {projectJsonBytes,projectResultsAgree} from '../../packages/core/src/projectArchiveFormat.ts';
const [command,path]=process.argv.slice(2);assert.ok(path);const folder=resolve(path),vectors=adProjectVectors();
if(command==='generate'){
 await mkdir(folder,{recursive:true});
 for(const {id,status,document} of vectors){assert.equal(replayAdProject(document).status,status,id);await writeFile(join(folder,id+'.json'),projectJsonBytes(document));await writeFile(join(folder,id+'.openenviro'),await encodeAdArchive(document));}
}else if(command==='verify'){
 assert.equal((await readdir(folder)).filter(n=>n.endsWith('.python.openenviro')).length,vectors.length);
 for(const {id,status,document} of vectors){const x=await inspectAdArchive(new Uint8Array(await readFile(join(folder,id+'.python.openenviro'))));assert.equal(x.replay.status,status,id);assert.ok(projectResultsAgree(x.document,parseAdProject(document)),id);assert.ok(projectResultsAgree(x.replay,replayAdProject(document)),id);}
}else throw new Error('Expected generate or verify');
console.log(JSON.stringify({status:'PASS',cases:vectors.length}));
