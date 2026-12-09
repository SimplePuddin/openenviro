import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import Ajv2020 from 'ajv/dist/2020.js';
import {executeTool,listTools} from '../src/facade.mjs';
import {projectDocumentFromDraft} from '../../core/src/projectSchema.ts';
import {syntheticProjectDraft,blankProjectDraft} from '../../core/src/projectStarter.ts';
import {replayProjectDocument} from '../../core/src/projectReplay.ts';
import {replayEngineeringProject} from '../../core/src/engineeringProject.ts';
import {replayOperationsProject} from '../../core/src/operationsProject.ts';
import {replayTransportProject} from '../../core/src/transportProject.ts';
import {replayMaterialProject} from '../../core/src/materialProject.ts';
import {replayWaterProject} from '../../core/src/waterProject.ts';
import {replayMrfProject} from '../../core/src/mrfProject.ts';
import {mrfExample,mrfVectors} from '../../../tools/projects/mrf_vectors.mjs';
import {engineeringBenchmark,engineeringVectors} from '../../../tools/projects/engineering_vectors.mjs';
import {operationsBenchmark,operationsVectors} from '../../../tools/projects/operations_vectors.mjs';
import {transportBenchmark,transportVectors} from '../../../tools/projects/transport_vectors.mjs';
import {materialBenchmark,materialVectors} from '../../../tools/projects/material_vectors.mjs';
import {waterBenchmark,waterVectors} from '../../../tools/projects/water_vectors.mjs';

const ajv=new Ajv2020({allErrors:true,strict:true,allowUnionTypes:true,validateFormats:false});
const validators=new Map(listTools().map(t=>[t.name,ajv.compile(t.outputSchema)]));
const verify=result=>assert.ok(validators.get(result.tool)(result),JSON.stringify({tool:result.tool,status:result.status,errors:validators.get(result.tool).errors}));

test('V1 original fifteen archive vectors pass through published tool schemas',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'openenviro-connect-contract-'));
  try{
    const generator=fileURLToPath(new URL('../../../tools/projects/archive_fixtures.mjs',import.meta.url));
    const run=spawnSync(process.execPath,[generator,'generate',dir],{encoding:'utf8',timeout:30000});
    assert.equal(run.status,0,run.stderr);assert.equal(JSON.parse(run.stdout).generated,15);
    const files=readdirSync(dir).filter(name=>name.endsWith('.json'));assert.equal(files.length,15);
    for(const name of files){const project=JSON.parse(readFileSync(join(dir,name),'utf8'));const expected=replayProjectDocument(project);const result=await executeTool('replay_project',{project});verify(result);assert.equal(result.status,expected.status,name);assert.deepEqual(result.data.replay,expected,name);}
  }finally{rmSync(dir,{recursive:true,force:true});}
});

for(const [version,vectors,replay] of [[2,engineeringVectors,replayEngineeringProject],[3,operationsVectors,replayOperationsProject],[4,transportVectors,replayTransportProject],[5,materialVectors,replayMaterialProject],[6,waterVectors,replayWaterProject],[7,mrfVectors,replayMrfProject]])test(`V${version} all existing vectors pass through published tool schemas`,async()=>{
  for(const vector of vectors()){const expected=replay(vector.document);const result=await executeTool('replay_project',{project:vector.document});verify(result);assert.equal(result.status,expected.status,vector.id);assert.deepEqual(result.data.replay,expected,vector.id);}
});

for(const [version,make] of [[1,()=>projectDocumentFromDraft(syntheticProjectDraft('medium','facade-contract'))],[2,engineeringBenchmark],[3,operationsBenchmark],[4,transportBenchmark],[5,materialBenchmark],[6,waterBenchmark],[7,mrfExample]])test(`V${version} all project tool envelopes preserve actual model and data contracts`,async()=>{
  const project=make();
  for(const tool of ['validate_scenario','inspect_project','replay_project','generate_report','export_project']){const result=await executeTool(tool,{project,locale:'tr',...(tool==='generate_report'?{format:'html'}:{})});verify(result);assert.equal(result.status,'READY',JSON.stringify(result));assert.equal(result.model.id,project.model.id);assert.equal(result.model.fingerprint,project.model.fingerprint);}
  const comparison=await executeTool('compare_scenarios',{scenarios:[{project},{project:structuredClone(project)}]});verify(comparison);assert.equal(comparison.status,'READY');assert.equal(comparison.model.id,project.model.id);assert.equal(comparison.model.fingerprint,project.model.fingerprint);
});

test('all published tool schemas reject a READY envelope with null data',async()=>{
  for(const tool of listTools()){const result=await executeTool(tool.name,{});result.status='READY';result.data=null;assert.equal(validators.get(tool.name)(result),false,tool.name);}
});

test('valid unfinished export keeps structured draft data and missing-input status',async()=>{
  const result=await executeTool('export_project',{project:projectDocumentFromDraft(blankProjectDraft('contract-draft'))});verify(result);assert.equal(result.status,'MISSING_INPUT');assert.ok(result.data.archiveBase64);assert.equal(result.data.metadata.integrity.resultStatus,'FRESH_REPLAY');
});
