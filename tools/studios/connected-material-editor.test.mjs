import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inspectConnected,previewConnected} from '../facility/connected_material.mjs';
import {createConnectedEditor} from './connected-material-editor.mjs';
import {percentFraction,encodePlan,decodePlan,editorPlan,inspectRouting} from './material-routing.mjs';
const root=new URL('../../data/material/',import.meta.url),read=n=>readFile(new URL(n,root));
const archive=await read('material-analytic.openenviro'),route=await read('routing-analytic.plan.json'),example=decodePlan(await read('connected-mrf-analytic.plan.json')),i=await inspectConnected(archive,route),controller=createConnectedEditor({percentFraction,encodePlan});
const fresh=()=>{const d=controller.empty(i);controller.addFacility(d,i);return d;};
const fixture=()=>structuredClone(example);
const preview=p=>previewConnected(archive,route,encodePlan(controller.plan(p)));
test('blank editor does not invent a setting, inlet ownership or output target',()=>{const d=fresh();assert.equal(d.entryRoutes[0].facilityId,'');const f=d.facilities[0],s=f.stages[0];assert.equal(f.provenance.kind,'');assert.equal(s.capacityTonnesPerHour,'');assert.equal(s.availabilityFraction,'');assert.equal(s.products[0].allocations[0].fraction,'');assert.equal(f.outputs.length,4);assert.ok(f.outputs.every(o=>o.target.kind===''));assert.throws(()=>controller.plan(d),/Assign every inlet/);});
test('synthetic plan preserves independent 100 t/day oracle',async()=>{const r=await preview(fixture());assert.deepEqual(r.facilities.map(f=>f.feed.wetMass),[65,29]);assert.deepEqual(Object.values(r.closure.byDisposition).map(x=>x.wetMass),[34.5,41,24.5]);assert.deepEqual([r.closure.terminal.wetMass,r.closure.terminal.waterMass,r.closure.terminal.dryMass],[100,32,68]);assert.equal(r.application,'NOT_APPLIED');});
test('imported numbers are not rounded during editor conversion',()=>{const d=fixture();d.facilities[0].stages[0].products[0].allocations[0].fraction=0.12345678901234567;assert.equal(controller.plan(d).facilities[0].stages[0].products[0].allocations[0].fraction,0.12345678901234567);assert.deepEqual(encodePlan(controller.plan(fixture())),encodePlan(example));});
test('locale decimal edits and explicit zero preserve correct physics',async()=>{const d=fixture();d.facilities[1].stages[0].capacityTonnesPerHour='0';d.facilities[0].stages[0].capacityTonnesPerHour='6,5';d.facilities[0].stages[0].products[0].allocations[0].fraction='80';const r=await preview(d);assert.equal(r.facilities[1].capacityBypassWetMass,29);assert.equal(r.closure.terminal.wetMass,100);});
test('missing values, invalid numbers, missing source and missing target are rejected',()=>{for(const mutate of [d=>d.facilities[0].stages[0].capacityTonnesPerHour='',d=>d.facilities[0].stages[0].capacityTonnesPerHour='1,2.3',d=>d.facilities[0].stages[0].operatingHours='25',d=>d.facilities[0].stages[0].availabilityFraction='101',d=>d.facilities[0].stages[0].products[0].allocations[0].fraction='',d=>d.facilities[0].stages[0].products[0].allocations[0].fraction='1e-400',d=>d.facilities[0].provenance.citation='',d=>d.facilities[0].stages[0].products[0].targetComponentIds=[],d=>d.facilities[0].outputs[0].target.id='']){const d=fixture();mutate(d);assert.throws(()=>controller.plan(d));}});
test('over allocation is refused and reject is not inferred as recovery',()=>{const d=fixture();d.facilities[0].stages[0].otherOutflow.allocations[0].fraction='21';assert.throws(()=>controller.plan(d),/exceed 100/);});
test('add serial stage and products generates unique exact stream keys',()=>{const d=fresh(),f=d.facilities[0];controller.addStage(d,f,i);controller.addProduct(d,f,f.stages[0],i);assert.equal(new Set(f.stages.flatMap(s=>s.products.map(p=>p.id))).size,3);assert.equal(f.outputs.length,8);assert.equal(new Set(f.outputs.map(o=>o.streamKey)).size,8);assert.equal(JSON.parse(f.outputs.at(-1).streamKey)[1],f.stages[1].id);});
test('removing downstream owner clears destination rather than silently rerouting',()=>{const d=fixture();d.facilities.pop();controller.sync(d);assert.ok(d.facilities[0].outputs.some(o=>o.target.kind===''));assert.throws(()=>controller.plan(d),/Route every output/);});
test('removing inlet owner clears ownership',()=>{const d=fixture();d.facilities.shift();controller.sync(d);assert.equal(d.entryRoutes[0].facilityId,'');assert.throws(()=>controller.plan(d),/Assign every inlet/);});
test('facility and stage limits are explicit',()=>{const d=fresh();while(d.facilities.length<4)controller.addFacility(d,i);assert.throws(()=>controller.addFacility(d,i));while(d.facilities.reduce((n,f)=>n+f.stages.length,0)<8)controller.addStage(d,d.facilities[0],i);assert.throws(()=>controller.addStage(d,d.facilities[0],i));});
test('product limit is explicit',()=>{const d=fresh(),f=d.facilities[0],s=f.stages[0];while(s.products.length<8)controller.addProduct(d,f,s,i);assert.throws(()=>controller.addProduct(d,f,s,i));});
test('synthetic example is bound to exact source and equivalent canonical routing',async()=>{const expected=decodePlan(route),routing=editorPlan(await inspectRouting(archive),expected.destinations,[["75","25","0"],["50","25","25"]]),canonical=encodePlan(routing),ins=await inspectConnected(archive,canonical);const p=controller.sameExample(ins,example,routing,expected);assert.deepEqual(p.basis,ins.basis);assert.equal((await previewConnected(archive,canonical,encodePlan(p))).closure.terminal.wetMass,100);const changed=structuredClone(routing);changed.destinations[0].id='other';assert.throws(()=>controller.sameExample(ins,example,changed,routing));assert.throws(()=>controller.sameExample({...ins,basis:{...ins.basis,archiveSha256:'0'.repeat(64)}},example,routing,routing));});
test('cycles and forged inputs remain rejected by shared engine',async()=>{const d=fixture();d.facilities[1].outputs[0].target={kind:'FACILITY',id:d.facilities[0].id};await assert.rejects(preview(d),/cyclic/);const p=fixture();p.facilities[0].feed=100;await assert.rejects(preview(p),/Unexpected fields/);});

// These are byte-addressed, committed teaching fixtures, not normalized user input.
// Exercise actual Git conversion even when the maintainer's candidate uses autocrlf=false.
const fixtureHashes={
  'material-analytic.openenviro':'15d62312debdb128318fd70ef085d86a99997c689ac83d709df6563ef3992701',
  'routing-analytic.plan.json':'e35b232eb699a4f0fd9508846a3a50c78b907d0e0289b583ab06564e001fdcfa',
  'connected-mrf-analytic.plan.json':'805e21dd931bac7b5f6d09d8e0d9daffadb340c3d4b4bdcc675782d1e57208e9',
  'routing-analytic.decision.json':'1704c587627dd0810251ba424199f05105a7d5134cd1f80110e6d75d2e8317d4'
};
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
test('byte-addressed fixtures survive actual Git LF and CRLF checkout modes',async()=>{
  const repo=fileURLToPath(new URL('../../',import.meta.url)),dir=await mkdtemp(join(tmpdir(),'oe connected checkout '));
  try{
    const names=Object.keys(fixtureHashes),paths=names.map(n=>`data/material/${n}`);
    for(const n of names)assert.equal(sha256(await read(n)),fixtureHashes[n],`Working fixture identity changed: ${n}`);
    const opts={cwd:repo,timeout:20000,encoding:'utf8',windowsHide:true};
    for(const mode of ['false','true']){
      const prefix=join(dir,mode).replaceAll('\\','/')+'/';
      execFileSync('git',['-c',`core.autocrlf=${mode}`,'checkout-index',`--prefix=${prefix}`,'--',...paths],opts);
      for(const n of names){const b=await readFile(join(dir,mode,'data','material',n));assert.equal(sha256(b),fixtureHashes[n],`Fixture converted with core.autocrlf=${mode}: ${n}`);}
    }
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('user routing bytes changed only by CRLF remain stale, never silently normalized',async()=>{
  const changed=Buffer.from(route.toString('utf8').replaceAll('\n','\r\n'),'utf8');
  assert.notEqual(sha256(changed),sha256(route));
  assert.deepEqual(decodePlan(changed),decodePlan(route));
  await assert.rejects(previewConnected(archive,changed,encodePlan(example)),/Stale or mismatched connected plan basis/);
  assert.equal((await preview(fixture())).closure.terminal.wetMass,100);
});
