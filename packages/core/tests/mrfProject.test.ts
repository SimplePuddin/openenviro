import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createMrfProject,parseMrfProject,parseMrfSettings,replayMrfProject,replayMrfSettings,syntheticMrfSettings,MRF_PROJECT_MODEL_FINGERPRINT,MRF_PROJECT_MODEL_SOURCES} from '../src/mrfProject.ts';
import {encodeMrfArchive,inspectMrfArchive,inspectMrfConnectedArchive} from '../src/mrfArchive.ts';
import {decodeProjectZip,encodeProjectZip,readProjectJson,projectJsonBytes,projectSha256,projectResultsAgree} from '../src/projectArchiveFormat.ts';
import {replayMaterialProject} from '../src/materialProject.ts';
import {replayWaterProject} from '../src/waterProject.ts';
import {calculateLandfillCapacitySchedule} from '../src/landfillCapacity.ts';
import {mrfVectors,mrfExample,mrfAnnualExample,mrfWaterExample,mrfLinkedExample,mrfPricing,mrfMaximumExample} from '../../../tools/projects/mrf_vectors.mjs';

const close=(a:number,b:number)=>assert.ok(Math.abs(a-b)<=1e-7+1e-10*Math.max(Math.abs(a),Math.abs(b)),`${a} != ${b}`);
const root=resolve(fileURLToPath(new URL('../../..',import.meta.url)));
const sha=(data:string|Uint8Array)=>createHash('sha256').update(data).digest('hex');
const freeze=(value:unknown):unknown=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};

for(const item of mrfVectors())test('V7 fresh replay: '+item.id,()=>{
 const result=replayMrfProject(item.document);assert.equal(result.status,item.expected);assert.equal(result.result===null,item.expected!=='READY');
 if(result.result)assert.equal(projectResultsAgree(result,replayMrfProject(item.document)),true);
});

test('independent two-stage analytic output, purity and explicit price arithmetic',()=>{
 const settings=syntheticMrfSettings();settings.pricing=mrfPricing();const replay=replayMrfSettings(settings);assert.equal(replay.status,'READY');
 const r=replay.result!;close(r.process.totals.input.wetMass,100);close(r.process.totals.products.wetMass,77.18);close(r.process.totals.otherOutflows.wetMass,3.056);close(r.process.totals.finalReject.wetMass,19.764);
 close(r.process.stages[0].products[0].purityFraction!,48/52);close(r.process.stages[0].products[0].targetRecoveryFraction!,0.8);
 close(r.process.stages[1].products[0].targetRecoveryFraction!,24.64/40);close(r.revenue!.totals.potentialRevenue,52*0.8*50+25.18*0.5*20);
 assert.equal(r.source.sourceUnit,'t/period');assert.equal(r.source.stream,null);assert.equal(r.landfill,null);
});
test('manual replay needs no city, gas or water context',()=>{
 assert.equal(replayMrfSettings(syntheticMrfSettings()).status,'READY');
 const d=mrfExample();d.material.transport.operations.engineering.gas.decayRate=-1;
 const result=replayMrfProject(d);assert.equal(result.status,'INVALID');assert.equal(result.scopes.mrf,'READY');assert.equal(result.scopes.water,'EXCLUDED');
});
test('linked feed converts each physical ledger from t/day to an explicit period',()=>{
 const d=mrfLinkedExample();d.mrf.periodDays=2;const material=replayMaterialProject(d.material).result!;
 const result=replayMrfSettings(d.mrf,{material,designYear:2027,representedDays:365});assert.equal(result.status,'READY');
 close(result.result!.process.totals.input.wetMass,200);close(result.result!.process.totals.input.waterMass,64);close(result.result!.process.totals.input.dryMass,136);
 assert.equal(result.result!.source.sourceUnit,'t/day');assert.equal(result.result!.source.periodDays,2);assert.equal(result.result!.source.designYear,2027);
});
test('a linked source that is unavailable is missing even if a manual example exists',()=>{
 const d=mrfLinkedExample();const result=replayMrfSettings(d.mrf);assert.equal(result.status,'MISSING_INPUT');assert.equal(result.result,null);assert.equal(result.issues[0].code,'SOURCE_UNAVAILABLE');
});
test('renamed or reordered linked components do not inherit another row matrix',()=>{
 const d=mrfLinkedExample(),material=replayMaterialProject(d.material).result!;material.streams.reverse();
 assert.equal(replayMrfSettings(d.mrf,{material}).issues[0].code,'SOURCE_MISMATCH');
});
test('annual independent municipal ledger replaces the selected share exactly once',()=>{
 const d=mrfAnnualExample(),before=JSON.stringify(d),result=replayMrfProject(d);assert.equal(result.status,'READY');
 const alt=result.result!.landfill!;assert.equal(alt.rows.length,2);
 for(const row of alt.rows){close(row.annualGenerated,36500);close(row.baselineLandfill,16060);close(row.selectedInput,10950);close(row.productOutput,8451.21);close(row.landfillOutput,2498.79);close(row.alternativeLandfill,7608.79);close(row.municipalBalanceError,0);}
 close(alt.totals.baselineLandfill,32120);close(alt.totals.alternativeLandfill,15217.58);close(alt.delta.landfillMass,-16902.42);
 const expected=calculateLandfillCapacitySchedule([{year:2026,annualLandfill:7608.79,compactedDensity:0.8,coverFractionOfWasteVolume:0.2},{year:2027,annualLandfill:7608.79,compactedDensity:0.8,coverFractionOfWasteVolume:0.2}],{reserveFraction:0.2,availableAirspace:80000});
 close(alt.alternative.capacity.occupiedVolume,expected.occupiedVolume);close(alt.alternative.capacity.targetAirspace,expected.targetAirspace);
 assert.equal(alt.alternative.plan!.rows.length,2);assert.equal(JSON.stringify(d),before);
 assert.deepEqual(result.result!.material,replayMaterialProject(d.material).result);
});
test('annual partial range preserves other years and does not reuse the design-year total',()=>{
 const d=mrfAnnualExample();d.mrf.landfill.startYear=2027;d.mrf.stages[0].capacityTonnesPerHour=1;
 const result=replayMrfProject(d);assert.equal(result.status,'READY');const rows=result.result!.landfill!.rows;
 assert.equal(rows[0].applied,false);close(rows[0].selectedInput,0);close(rows[0].alternativeLandfill,16060);assert.ok(rows[0].terminalMasses.every(m=>m===0));
 assert.equal(rows[1].applied,true);assert.ok(rows[1].bypassOutput>0);close(rows[1].selectedInput,10950);assert.ok(rows[1].alternativeLandfill>7608.79);
});
test('annual output is bounded aggregate accounting, with no repeated stage/component snapshots',()=>{
 const result=replayMrfProject(mrfAnnualExample()).result!.landfill!;
 for(const row of result.rows){assert.equal('stages' in row,false);assert.equal('components' in row,false);assert.equal(row.terminalMasses.length,result.terminalKeys.length);}
});
test('included water and material baseline remain unchanged and separately replayed',()=>{
 const d=mrfWaterExample(),before=JSON.stringify(d.water),r=replayMrfProject(d);assert.equal(r.status,'READY');assert.equal(r.scopes.water,'READY');assert.deepEqual(r.result!.water,replayWaterProject(d.water).result);assert.equal(JSON.stringify(d.water),before);
});
test('optional water null excludes that scope; active missing hydrology blocks only complete project readiness',()=>{
 const d=mrfWaterExample();d.water.hydrology=null;const r=replayMrfProject(d);assert.equal(r.status,'MISSING_INPUT');assert.equal(r.scopes.mrf,'READY');assert.equal(r.scopes.water,'MISSING_INPUT');
 d.water=null;assert.equal(replayMrfProject(d).status,'READY');
});
test('conflicting included water/material documents cannot be merged silently',()=>{
 const d=mrfWaterExample();d.water.material.physical.load.share=0.5;assert.throws(()=>parseMrfProject(d),/same complete material base/);
});
test('settings and replay never mutate frozen supplied data',()=>{
 const d=mrfAnnualExample();const before=JSON.stringify(d);freeze(d);assert.equal(replayMrfProject(d).status,'READY');assert.equal(JSON.stringify(d),before);
 const copy=parseMrfSettings(d.mrf);assert.notEqual(copy,d.mrf);assert.notEqual(copy.stages,d.mrf.stages);
});
test('strict data descriptors reject getters without executing them',()=>{
 let calls=0;const d=mrfExample();Object.defineProperty(d.mrf,'periodDays',{enumerable:true,get(){calls++;return 1;}});assert.throws(()=>parseMrfProject(d));assert.equal(calls,0);
});
test('unknown fields, recirculation, sparse rows and nonfinite active numbers are rejected',()=>{
 for(const change of [(d:any)=>{d.mrf.recirculation={fraction:0.5};},(d:any)=>{delete d.mrf.stages[0];},(d:any)=>{d.mrf.periodDays=NaN;},(d:any)=>{d.mrf.source.components[0].wetMass=Infinity;},(d:any)=>{d.extra=true;}]){const d=mrfExample();change(d);assert.throws(()=>parseMrfProject(d));}
});
test('manifest and freshly replayed V7 survive deterministic roundtrip and connected dispatch',async()=>{
 const d=mrfAnnualExample(),bytes=await encodeMrfArchive(d);assert.deepEqual(await encodeMrfArchive(d),bytes);
 const checked=await inspectMrfArchive(bytes);assert.deepEqual(checked.document,d);assert.equal(checked.replay.status,'READY');assert.equal((await inspectMrfConnectedArchive(bytes)).kind,'mrf');
});
test('V7 corruption, unsupported identity and relaxed replay tolerance are rejected',async()=>{
 const bytes=await encodeMrfArchive(mrfExample()),bad=bytes.slice();bad[100]^=1;await assert.rejects(()=>inspectMrfArchive(bad));
 const parts=decodeProjectZip(bytes),m=readProjectJson(parts['manifest.json']) as any;m.resultPolicy.relativeTolerance=1;parts['manifest.json']=projectJsonBytes(m);await assert.rejects(()=>inspectMrfArchive(encodeProjectZip(parts)));
 const d=mrfExample();d.model.fingerprint='sha256:'+'a'.repeat(64);assert.throws(()=>parseMrfProject(d));
});
test('rehashing a forged stored MRF or annual result does not establish replay integrity',async()=>{
 for(const annual of [false,true]){const parts=decodeProjectZip(await encodeMrfArchive(annual?mrfAnnualExample():mrfExample())),r=readProjectJson(parts['results.json']) as any;
  if(annual)r.result.landfill.rows[0].alternativeLandfill+=10;else r.result.process.totals.products.wetMass+=10;
  parts['results.json']=projectJsonBytes(r);const m=readProjectJson(parts['manifest.json']) as any;m.entries[1].bytes=parts['results.json'].length;m.entries[1].sha256=await projectSha256(parts['results.json']);parts['manifest.json']=projectJsonBytes(m);
  await assert.rejects(()=>inspectMrfArchive(encodeProjectZip(parts)),/reproduce/);
 }
});
test('zero is supplied data while null required destinations and numeric fields are missing',()=>{
 const s=syntheticMrfSettings();s.stages[0].operatingHours=0;assert.equal(replayMrfSettings(s).status,'READY');s.stages[0].operatingHours=null;assert.equal(replayMrfSettings(s).status,'MISSING_INPUT');
 const d=mrfAnnualExample();d.mrf.landfill.routes[0].destination=null;assert.equal(replayMrfProject(d).status,'MISSING_INPUT');
});
test('V7 source identity binds all declared LF bytes and new actual orchestration',()=>{
 const sources=MRF_PROJECT_MODEL_SOURCES as Record<string,string>;assert.ok(Object.keys(sources).length>50);
 for(const path of ['packages/core/src/mrf.ts','packages/core/src/mrfSettings.ts','packages/core/src/mrfProject.ts','packages/core/src/mrfLandfillLink.ts','packages/core/src/waterProject.ts','packages/core/src/materialProject.ts'])assert.ok(sources[path],path);
 const actual=Object.fromEntries(Object.keys(sources).sort().map(path=>[path,sha(readFileSync(resolve(root,path),'utf8').replace(/\r\n/g,'\n'))]));assert.deepEqual(actual,sources);assert.equal('sha256:'+sha(JSON.stringify(actual)),MRF_PROJECT_MODEL_FINGERPRINT);
});
test('all finite numerical outcomes remain finite recursively',()=>{
 for(const {document} of mrfVectors()){const r=replayMrfProject(document);JSON.stringify(r,(_key,value)=>{if(typeof value==='number')assert.ok(Number.isFinite(value));return value;});}
});
test('maximum engine dimensions retain all numerics and reject over-budget portable output',async()=>{
 const d=mrfMaximumExample(),r=replayMrfProject(d);assert.equal(r.status,'READY');
 assert.equal(r.result!.process.stages.length,8);assert.equal(r.result!.process.stages[0].products.length,8);assert.equal(r.result!.process.stages[0].products[0].components.length,30);
 assert.ok(new TextEncoder().encode(JSON.stringify(r)).length>512*1024);
 await assert.rejects(()=>encodeMrfArchive(d),/JSON complexity|too large|limit/);
});
