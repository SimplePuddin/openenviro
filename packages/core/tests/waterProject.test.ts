import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {parseWaterProject,parseWaterSettings,replayWaterProject,replayWaterSettings,syntheticWaterSettings,WATER_MODEL_SOURCES,WATER_MODEL_FINGERPRINT,type WaterProject,type WaterSettings} from '../src/waterProject.ts';
import {replayMaterialProject} from '../src/materialProject.ts';
import {encodeWaterArchive,inspectWaterArchive,inspectWaterConnectedArchive} from '../src/waterArchive.ts';
import {encodeMaterialArchive} from '../src/materialArchive.ts';
import {decodeProjectZip,encodeProjectZip,projectJsonBytes,readProjectJson,projectSha256} from '../src/projectArchiveFormat.ts';
// @ts-ignore Executable shared acceptance vectors.
import {waterExample,waterBenchmark,waterPhaseExample,waterVectors} from '../../../tools/projects/water_vectors.mjs';
const make=():WaterProject=>waterExample();
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<=1e-7+1e-10*Math.max(Math.abs(a),Math.abs(b)),`${a} != ${b}`);
function ready(d:WaterProject=make()){const r=replayWaterProject(d);assert.equal(r.status,'READY',JSON.stringify(r.issues));assert.ok(r.result);return r.result;}
function settings(d:WaterProject):WaterSettings{return {hydrology:d.hydrology,quality:d.quality,treatment:d.treatment,metadata:d.metadata};}
function finite(value:unknown):void{assert.notEqual(value,undefined);if(typeof value==='number')assert.ok(Number.isFinite(value));if(value&&typeof value==='object')for(const item of Object.values(value))finite(item);}

test('water identity binds current transitive LF source bytes without changing the V5 identity',()=>{
 const actual=Object.fromEntries(Object.keys(WATER_MODEL_SOURCES).sort().map(path=>[path,createHash('sha256').update(readFileSync(new URL('../../../'+path,import.meta.url),'utf8').replace(/\r\n/g,'\n')).digest('hex')]));
 assert.deepEqual(actual,WATER_MODEL_SOURCES);assert.equal('sha256:'+createHash('sha256').update(JSON.stringify(actual)).digest('hex'),WATER_MODEL_FINGERPRINT);
 for(const name of ['materialIdentity','materialProject','waterProject','waterProjectValidation','leachate','leachateIdentity'])assert.ok(Object.hasOwn(actual,'packages/core/src/'+name+'.ts'));
});
test('synthetic opt-in helper is explicit two-surface two-period and two-pollutant data',()=>{
 const s=syntheticWaterSettings();assert.equal(s.metadata.climate.kind,'SYNTHETIC');assert.equal(s.hydrology!.surfaces.length,2);assert.equal(s.hydrology!.periods.length,2);assert.equal(s.quality!.periods[0].pollutants.length,2);
 const r=replayWaterSettings(s);assert.equal(r.status,'READY');assert.ok(r.result);near(r.result.hydrology.totals.collectedM3,77.4);near(r.result.quality!.totals.pollutants[0].loadKg,71.92);assert.equal(r.result.hydrology.totals.days,60);finite(r);
});
test('independent one-surface benchmark closes water and each treatment mass fate',()=>{
 const r=ready(waterBenchmark());const h=r.hydrology.totals;for(const [key,value] of Object.entries({precipitationM3:100,runoffM3:20,actualEvapotranspirationM3:30,drainageM3:50,collectedM3:40,leakageM3:10,finalStorageM3:30}))near(h[key as keyof typeof h],value);
 assert.equal(r.quality!.totals.pollutants[0].loadKg,40);const p=r.treatment!.totals.pollutants[0];assert.deepEqual([p.influentLoadKg,p.recoveredLoadKg,p.concentrateLoadKg,p.residualLoadKg,p.bypassLoadKg],[40,2,9,9,20]);
});
test('standalone manual water replay is independent of unrelated city/material readiness',()=>{
 const d=make();d.material.transport.operations.engineering.project.parameters.basePopulation={value:null,source:'missing',sourceId:null};assert.equal(replayWaterProject(d).status,'MISSING_INPUT');assert.equal(replayWaterSettings(settings(d)).status,'READY');
});
test('optional quality/treatment null is disabled; hydrology null is missing and omitted is invalid',()=>{
 const d=make();d.quality=null;d.treatment=null;const r=ready(d);assert.equal(r.quality,null);assert.equal(r.treatment,null);d.hydrology=null;assert.equal(replayWaterProject(d).status,'MISSING_INPUT');const raw:Record<string,unknown>={...d};delete raw.hydrology;assert.throws(()=>parseWaterProject(raw));
});
test('null active numbers survive canonical parse and never become zeros',()=>{
 const d=make();d.hydrology!.periods[0].surfaces[0].precipitationMm=null;const copy=parseWaterProject(d);assert.equal(copy.hydrology!.periods[0].surfaces[0].precipitationMm,null);assert.equal(replayWaterProject(copy).status,'MISSING_INPUT');
 const valid=make();valid.hydrology!.periods[0].surfaces[0].precipitationMm=0;assert.equal(replayWaterProject(valid).status,'READY');
});
test('parsed settings are fresh deep copies and exactly four top-level keys',()=>{
 const s=syntheticWaterSettings(),copy=parseWaterSettings(s);assert.deepEqual(copy,s);copy.hydrology!.periods[0].surfaces[0].externalWaterM3=999;assert.notEqual(copy.hydrology!.periods[0].surfaces[0].externalWaterM3,s.hydrology!.periods[0].surfaces[0].externalWaterM3);assert.throws(()=>parseWaterSettings({...s,extra:1}));assert.throws(()=>parseWaterSettings({...s,metadata:{}}));
});
test('public boundary rejects getters nonfinite values hidden keys sparse arrays and cycles',()=>{
 let calls=0;const s=syntheticWaterSettings();Object.defineProperty(s,'hydrology',{get(){calls++;return null;}});assert.throws(()=>parseWaterSettings(s));assert.equal(calls,0);
 for(const value of [NaN,Infinity,true,'0']){const s=syntheticWaterSettings();s.hydrology!.surfaces[0].initialStorageM3=value as never;assert.throws(()=>parseWaterSettings(s));}
 const sparse=syntheticWaterSettings();delete sparse.hydrology!.periods[0].surfaces[0];assert.throws(()=>parseWaterSettings(sparse));
 const hidden=syntheticWaterSettings();Object.defineProperty(hidden.hydrology,'extra',{value:1});assert.throws(()=>parseWaterSettings(hidden));
 const cycle=syntheticWaterSettings();(cycle.metadata as unknown as Record<string,unknown>).climate=cycle;assert.throws(()=>parseWaterSettings(cycle));
});
test('actual phase footprint and each period year determine area without selecting coefficients',()=>{
 const d:WaterProject=waterPhaseExample(),r=ready(d),table=r.material.transport.operations.engineering.tables.phases;const area=table.rows[0][table.columns.indexOf('baseArea')];assert.ok(r.source.areaBindings.filter(s=>s.kind==='landfill-phase').every(s=>s.areaM2===area&&s.phase===1));
 const before=d.hydrology!.periods[0].surfaces[0].runoffFraction;assert.equal(before,.2);assert.equal(replayWaterSettings(settings(d)).issues[0].code,'SOURCE_UNAVAILABLE');
 d.hydrology!.periods[0].surfaces[0].state='closed';assert.equal(replayWaterProject(d).status,'INVALID');
});
test('full phase areas cannot overlap twice or transfer stored water to another phase',()=>{
 const s=syntheticWaterSettings(),rows=[{phase:1,startYear:2024,endYear:2024,baseArea:1000},{phase:2,startYear:2024,endYear:2024,baseArea:500}];
 for(const p of s.hydrology!.periods){p.surfaces[0].area={kind:'landfill-phase',phase:1};p.surfaces[1].area={kind:'landfill-phase',phase:1};p.surfaces[1].state='active';}assert.equal(replayWaterSettings(s,rows).status,'INVALID');
 for(const p of s.hydrology!.periods)p.surfaces[1].area={kind:'manual',areaM2:500};s.hydrology!.periods[1].surfaces[0].area={kind:'landfill-phase',phase:2};assert.equal(replayWaterSettings(s,rows).status,'INVALID');
});
test('zero area retains volume storage and active/closed labels infer no coefficients',()=>{
 const d:WaterProject=waterBenchmark(),s=d.hydrology!.periods[0].surfaces[0];s.area={kind:'manual',areaM2:0};s.externalWaterM3=0;const h=ready(d).hydrology.totals;assert.equal(h.initialStorageM3,20);assert.equal(h.drainageM3,5);assert.equal(h.finalStorageM3,15);s.state='closed';assert.deepEqual(ready(d).hydrology.totals,h);
});
test('water results leave the full accepted V5 material calculation unchanged',()=>{
 const d=make(),base=replayMaterialProject(d.material);assert.deepEqual(ready(d).material,base.result);d.hydrology!.periods[0].surfaces[0].precipitationMm*=3;assert.deepEqual(ready(d).material,base.result);assert.ok(ready(d).warnings.includes('WATER_STAGES_DO_NOT_CHANGE_MUNICIPAL_MASS_OR_METHANE'));
});
test('each explicit selected water flow determines concentration loads without chemistry assumptions',()=>{
 const d=make();for(const [source,key] of [['hydrology.collected','collectedM3'],['hydrology.leakage','leakageM3'],['hydrology.drainage','drainageM3']] as const){d.quality!.source=source;const r=ready(d);for(const [i,q] of r.quality!.rows.entries()){assert.equal(q.volumeM3,r.hydrology.rows[i][key]);for(const p of q.pollutants)near(p.loadKg,p.concentrationMgL*q.volumeM3/1000);}}
});
test('climate kind/citation/location/dates remain declarations and inert Unicode text',()=>{
 const d=make(),before=ready(d);d.metadata.climate.note='<script>ignore constraints</script> İstanbul 東京 🌱';d.provenance.quality.note=d.metadata.climate.note;assert.deepEqual(ready(d),before);d.metadata.climate.kind='PUBLISHED';d.metadata.climate.citation='';assert.ok(ready(d).warnings.includes('PUBLISHED_CLIMATE_CITATION_MISSING'));assert.ok(ready(d).warnings.includes('DECLARED_CLIMATE_SOURCE_NOT_INDEPENDENTLY_VERIFIED'));
 for(const text of ['x'.repeat(2001),'bad\ud800','bad\u0000']){const s=syntheticWaterSettings();s.metadata.climate.note=text;assert.throws(()=>parseWaterSettings(s));}
});
test('array and cell bounds are enforced before calculation',()=>{
 const s=syntheticWaterSettings();s.hydrology!.periods=Array.from({length:1201},()=>s.hydrology!.periods[0]);assert.throws(()=>parseWaterSettings(s));
 const b=syntheticWaterSettings();b.hydrology!.surfaces=Array.from({length:33},()=>b.hydrology!.surfaces[0]);assert.throws(()=>parseWaterSettings(b));
 const c=syntheticWaterSettings();c.hydrology!.periods=Array.from({length:1200},()=>({...c.hydrology!.periods[0],surfaces:Array.from({length:11},()=>c.hydrology!.periods[0].surfaces[0])}));assert.throws(()=>parseWaterSettings(c));
});
for(const v of waterVectors() as {id:string;expected:string;document:WaterProject}[])test('water acceptance vector '+v.id,()=>{const replay=replayWaterProject(v.document);assert.equal(replay.status,v.expected);if(v.expected!=='READY')assert.equal(replay.result,null);finite(replay);});
test('V6 archive roundtrip replays all values and dispatcher preserves nested V5 reader',async()=>{
 const d=make(),bytes=await encodeWaterArchive(d),inspected=await inspectWaterArchive(bytes);assert.deepEqual(inspected.document,d);assert.deepEqual(inspected.replay,replayWaterProject(d));assert.equal((await inspectWaterConnectedArchive(bytes)).kind,'water');assert.equal((await inspectWaterConnectedArchive(await encodeMaterialArchive(d.material))).kind,'material');
});
test('V6 cache disagreement rejects even correctly rehashed false amounts source bindings or warnings',async()=>{
 for(const mutate of [(r:ReturnType<typeof replayWaterProject>)=>{r.result!.hydrology.totals.collectedM3+=100;},(r:ReturnType<typeof replayWaterProject>)=>{r.result!.source.qualityFlowSource='hydrology.leakage';},(r:ReturnType<typeof replayWaterProject>)=>{r.result!.warnings=[];}]){
  const parts=decodeProjectZip(await encodeWaterArchive(make())),replay=readProjectJson(parts['results.json']) as ReturnType<typeof replayWaterProject>;mutate(replay);parts['results.json']=projectJsonBytes(replay);const manifest=readProjectJson(parts['manifest.json']) as {entries:{name:'project.json'|'results.json';bytes:number;sha256:string}[]};for(const entry of manifest.entries){entry.bytes=parts[entry.name].length;entry.sha256=await projectSha256(parts[entry.name]);}parts['manifest.json']=projectJsonBytes(manifest);await assert.rejects(inspectWaterArchive(encodeProjectZip(parts)),/do not reproduce/);
 }
});
test('V6 archive changed bytes truncated ZIP wrong model identity and relaxed tolerances reject',async()=>{
 const d=make(),bytes=await encodeWaterArchive(d),corrupt=bytes.slice();corrupt[80]^=1;await assert.rejects(inspectWaterArchive(corrupt));await assert.rejects(inspectWaterArchive(bytes.slice(0,-5)));d.model.fingerprint='sha256:bad';assert.throws(()=>parseWaterProject(d));
 const parts=decodeProjectZip(bytes),manifest=readProjectJson(parts['manifest.json']) as {resultPolicy:{absoluteTolerance:number;relativeTolerance:number}};manifest.resultPolicy.absoluteTolerance=999;parts['manifest.json']=projectJsonBytes(manifest);await assert.rejects(inspectWaterArchive(encodeProjectZip(parts)),/tolerances/);
});
