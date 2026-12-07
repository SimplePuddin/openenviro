/** Write five valid legacy V1 JSON examples and machine-readable contracts to a NEW local evidence directory. */
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join, sep } from 'node:path';
import { PROJECT_PARAMETERS, MODEL_CONTRACTS, PROJECT_CONTRACT_VERSION } from '../../packages/core/src/projectContracts.ts';
import { SYNTHETIC_PROFILES, syntheticProjectDraft, blankProjectDraft, previewProjectDraft } from '../../packages/core/src/projectStarter.ts';
import { parseCityScenario, calculateCityScenario } from '../../packages/core/src/cityScenario.ts';
import assert from 'node:assert/strict';
const [rootArg,outArg]=process.argv.slice(2);if(!rootArg||!outArg||process.argv.length!==4)throw Error('Usage: node export_profiles.mjs ROOT NEW_DIRECTORY');
const root=resolve(rootArg),out=resolve(outArg);if(out===root||out.startsWith(root+sep))throw Error('Output must be outside repository');
const examples=SYNTHETIC_PROFILES.map(profile=>{
 const d=syntheticProjectDraft(profile.id,'synthetic-'+profile.id),r=previewProjectDraft(d);if(r.status!=='READY')throw Error('Synthetic preview failed');const s=parseCityScenario(r.scenario),result=calculateCityScenario(s);assert.equal(result.schedule.totalLandfillMass,r.summary.lifetimeLandfill);return {id:profile.id,scenario:s,summary:r.summary};
});
await mkdir(out,{recursive:false});const json=(name,data)=>writeFile(join(out,name),JSON.stringify(data,null,2)+'\n',{encoding:'utf8',flag:'wx'});
await json('model-contracts.json',{schemaVersion:PROJECT_CONTRACT_VERSION,parameters:PROJECT_PARAMETERS,models:MODEL_CONTRACTS});await json('blank-project-draft.json',blankProjectDraft('blank-draft'));
for(const e of examples)await json(e.id+'.city-scenario.json',e.scenario);
await json('synthetic-preview-results.json',examples.map(({id,summary})=>({id,summary})));
await writeFile(join(out,'README.txt'),'SYNTHETIC EXAMPLES ONLY. No measured or regional data.\nImport the five *.city-scenario.json files using the existing scenario library; import creates a saved copy, not an applied project. Load explicitly if desired. blank-project-draft.json is a NEW draft format, not an importable CityScenario V1. Do not import it into the old library. No existing saved records have been modified by this generator.\n',{flag:'wx'});
console.log('GLOBAL PROJECT PROFILES PASS:',examples.length,'V1 scenarios; blank draft remains incomplete');
