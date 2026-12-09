import assert from 'node:assert/strict';
import test from 'node:test';
import {calculateWasteToEnergy} from '../src/wasteToEnergy.ts';
import {makeWteRecord,replayWteRecord,parseWteJson} from '../src/wteRecord.ts';
import {vectors,example,validCases,invalidCases} from '../../../tools/wte/wte_vectors.mjs';
function close(a:number,b:number){assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=1e-7+1e-10*Math.max(Math.abs(a),Math.abs(b)),`${a} != ${b}`);}
for(const v of vectors)test('fixed hand case '+v.id,()=>{const r=calculateWasteToEnergy(v.input);for(const [k,b] of Object.entries(v.expected)){const a=k.split('.').reduce((x,p)=>x[p],r);if(typeof b==='number')close(a,b);else assert.equal(a,b,k);}});
for(const v of validCases().slice(vectors.length))test('synthetic closure '+v.id,()=>{const r=calculateWasteToEnergy(v.input),t=r.throughput,c=r.combustion,g=r.cleaning,e=r.energy;close(t.requestedWetKgPerDay,t.processedWetKgPerDay+t.unprocessedWetKgPerDay);close(t.processedWetKgPerDay+t.auxiliaryFuelWetKgPerDay+c.dryAirKgPerDay,c.rawGasKgPerDay+g.bottomAshKgPerDay+g.flyAshKgPerDay);close(c.rawGasKgPerDay+g.flyAshKgPerDay+v.input.calciumHydroxideKgPerDay,g.stackGasKgPerDay+g.stackDustKgPerDay+g.dryCleaningResidueKgPerDay);close(Math.max(0,e.signedChemicalKwhPerDay),e.grossElectricKwhPerDay+e.usefulHeatKwhPerDay+e.unrecoveredOrUnusedKwhPerDay);assert.ok(g.calciumHydroxideUnusedKgPerDay>=0);});
for(const v of invalidCases())test('invalid '+v.id,()=>assert.throws(()=>calculateWasteToEnergy(v.input),RangeError));
test('record detached and independently replayed',()=>{const x=example();const r=makeWteRecord(x);x.feeds[0].wetKgPerDay=0;assert.notEqual(r.input.feeds[0].wetKgPerDay,0);assert.equal(replayWteRecord(r).status,'REPLAY_VERIFIED');assert.equal(replayWteRecord(r).authenticity,'NOT_ESTABLISHED');});
test('forged result rejected',()=>{const r=makeWteRecord(example());r.result.energy.netElectricKwhPerDay+=1;assert.throws(()=>replayWteRecord(r));});
test('wrong fingerprint rejected',()=>{const r=makeWteRecord(example());r.modelFingerprint='other';assert.throws(()=>replayWteRecord(r));});
for(const raw of ['{"a":1,"a":2}','{"a":1e999}','[1,]','null false','['.repeat(41)+'0'+']'.repeat(41),' '.repeat(524289)])test('bounded JSON '+raw.slice(0,30),()=>assert.throws(()=>parseWteJson(raw)));
test('sparse feed and getter rejected',()=>{const a=example();a.feeds=new Array(1);assert.throws(()=>calculateWasteToEnergy(a));const b=example();Object.defineProperty(b,'source',{get:()=>({})});assert.throws(()=>calculateWasteToEnergy(b));});
test('array serialization overrides rejected',()=>{const x=example();Object.defineProperty(x.feeds,'toJSON',{value:()=>[]});assert.throws(()=>makeWteRecord(x));});
test('input not mutated',()=>{const x=example(),before=JSON.stringify(x);calculateWasteToEnergy(x);assert.equal(JSON.stringify(x),before);});
test('three heating value bases agree at same moisture',()=>{const x=example();const f=x.feeds[0],dry=f.dry;const hhv=18+2.442*(dry.H/1.008-dry.Cl/35.45)/2*18.016;const expected=calculateWasteToEnergy(x).energy.wasteKwhPerDay;f.heatingValue={basis:'DRY_HHV',mjPerKg:hhv};close(calculateWasteToEnergy(x).energy.wasteKwhPerDay,expected);f.heatingValue={basis:'AS_RECEIVED_LHV',mjPerKg:18*(1-f.moistureFraction)-2.442*f.moistureFraction};close(calculateWasteToEnergy(x).energy.wasteKwhPerDay,expected);});
