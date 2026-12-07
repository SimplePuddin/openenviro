/** Run against the real repository, not replacement or mocked scenario engines. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCityScenario, parseCityScenario, sakaryaCityScenario } from '../src/cityScenario.ts';
import { applyCityScenario, createCityWorkspace, setCityWorkspaceMode } from '../src/cityWorkspace.ts';
import { emptyScenarioLibrary, saveCityScenario, exportCityScenario, importCityScenarios, loadSavedCityScenario, encodeScenarioLibrary, decodeScenarioLibrary } from '../src/scenarioLibrary.ts';
import { encodeShareFragment, decodeShareFragment } from '../../../apps/web/src/scenarioShare.ts';
import { SYNTHETIC_PROFILES, syntheticProjectDraft, previewProjectDraft, blankProjectDraft } from '../src/projectStarter.ts';
const now='2026-12-07T00:00:00.000Z';
for(const profile of SYNTHETIC_PROFILES)test(profile.id+' real V1 parser, calculation, saved copy and share roundtrip',()=>{
 const p=previewProjectDraft(syntheticProjectDraft(profile.id,'new-'+profile.id));assert.equal(p.status,'READY');if(p.status!=='READY')throw Error('not ready');
 const parsed=parseCityScenario(JSON.parse(exportCityScenario(p.scenario)));assert.deepEqual(parsed,p.scenario);
 const r=calculateCityScenario(parsed);assert.equal(r.design.dailyGenerated,p.summary.dailyGenerated);assert.equal(r.schedule.totalLandfillMass,p.summary.lifetimeLandfill);
 const legacy=sakaryaCityScenario(), library=saveCityScenario(emptyScenarioLibrary(),legacy,'historical','Historical reference',now), before=encodeScenarioLibrary(library);
 const next=importCityScenarios(library,exportCityScenario(parsed),()=> 'new-copy',now);assert.equal(next.records.length,2);assert.deepEqual(loadSavedCityScenario(next,'historical'),legacy);assert.deepEqual(loadSavedCityScenario(decodeScenarioLibrary(encodeScenarioLibrary(next)),'new-copy'),parsed);assert.equal(encodeScenarioLibrary(library),before);
 assert.deepEqual(decodeShareFragment(encodeShareFragment(parsed)),parsed);assert.deepEqual(decodeShareFragment(encodeShareFragment(legacy)),legacy);
 const old=setCityWorkspaceMode(createCityWorkspace(legacy),'connected'),nextState=applyCityScenario(old,parsed);assert.equal(nextState.mode,'connected');assert.deepEqual(old.result.scenario,legacy);assert.deepEqual(nextState.result.scenario,parsed);
});
test('blank draft is not a valid V1 applied scenario and cannot replace an existing one',()=>{const old=createCityWorkspace(sakaryaCityScenario()), before=JSON.stringify(old);const draft=blankProjectDraft('blank');assert.equal(previewProjectDraft(draft).scenario,null);assert.throws(()=>parseCityScenario(draft));assert.equal(JSON.stringify(old),before);});
