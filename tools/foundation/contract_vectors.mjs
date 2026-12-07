/** Compare the real existing TS and Python engines through a common subset, not a new solver. */
import { projectPopulation } from '../../packages/core/src/population.ts';
import { dailyWaste } from '../../packages/core/src/waste.ts';
import { MODEL_CONTRACTS, PROJECT_PARAMETERS } from '../../packages/core/src/projectContracts.ts';
import { SYNTHETIC_PROFILES, syntheticProjectDraft, previewProjectDraft } from '../../packages/core/src/projectStarter.ts';
const population=[[2020,10000,2025,12000,2030],[2020,50000,2030,50000,2040],[2000,100000,2010,90000,2020]];
const waste=[[0,1],[100000,1.1],[5000,.65],[250000,.95]];
const profiles=SYNTHETIC_PROFILES.map(p=>{const r=previewProjectDraft(syntheticProjectDraft(p.id,'vector-'+p.id));if(r.status!=='READY')throw Error(p.id+' not ready');return {scenario:r.scenario,summary:r.summary};});
console.log(JSON.stringify({schemaVersion:1,models:MODEL_CONTRACTS,parameters:PROJECT_PARAMETERS,population:population.map(input=>({input,result:projectPopulation(...input)})),waste:waste.map(input=>({input,result:dailyWaste(...input)})),profiles}));
