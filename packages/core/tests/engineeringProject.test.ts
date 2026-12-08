import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createEngineeringProject,parseEngineeringProject,replayEngineeringProject,ENGINEERING_MODEL_FINGERPRINT,ENGINEERING_MODEL_SOURCES,ENGINEERING_TABLES,type EngineeringProject,type EngineeringTable} from '../src/engineeringProject.ts';
import {syntheticLandfillScenario,syntheticGasDefaults} from '../src/syntheticExpertDefaults.ts';
import {syntheticProjectDraft,blankProjectDraft,SYNTHETIC_PROFILES} from '../src/projectStarter.ts';
import {projectDocumentFromDraft,editProjectDocument,replayProjectDocument} from '../src/projectDocument.ts';
import {calculateLandfillScenario} from '../src/landfillScenario.ts';
import {calculateGasScenario} from '../src/gasScenario.ts';
import {projectJsonBytes,readProjectJson} from '../src/projectArchiveFormat.ts';

function make(profile:Parameters<typeof syntheticProjectDraft>[0]='medium'):EngineeringProject {
  const {projection:_projection,...landfill}=syntheticLandfillScenario(),{projection:_gasProjection,...gas}=syntheticGasDefaults();
  return createEngineeringProject(projectDocumentFromDraft(syntheticProjectDraft(profile,'engineering-'+profile)),{...landfill,maxSiteArea:landfill.maxSiteArea!,geometry:{...landfill.geometry,supportAreaFraction:landfill.geometry.supportAreaFraction!}},gas,{landfill:{status:'SYNTHETIC',note:'Invented teaching assumptions.'},gas:{status:'SYNTHETIC',note:'Independent representative chemistry; not measurements.'}});
}
function ready(d=make()) {const replay=replayEngineeringProject(d);assert.equal(replay.status,'READY',JSON.stringify(replay.issues));assert.deepEqual(replay.issues,[]);assert.ok(replay.result);return replay.result;}
function near(a:number,b:number){assert.ok(Math.abs(a-b)<=1e-7+1e-10*Math.max(Math.abs(a),Math.abs(b)),`${a} != ${b}`);}
function row(table:EngineeringTable,index:number){return Object.fromEntries(table.columns.map((key,i)=>[key,table.rows[index][i]]));}
function numeric(v:unknown){assert.equal(typeof v,'number');return v as number;}
function analytic(){
  const d=make();d.project=editProjectDocument(d.project,{baseYear:2025,basePopulation:1000,annualPopulationGrowth:0,startYear:2026,endYear:2027,designYear:2027,baseWasteRate:1,annualWasteRateGrowth:0,recyclingFraction:.2,compostFractionOfResidual:.5,compostRejectFraction:.1,daysInYear:365});
  d.landfill={...d.landfill,compactedDensity:.8,coverFraction:.2,reserveFraction:.2,geometry:{baseLength:100,baseWidth:80,height:10,sideSlope:0,supportAreaFraction:.25},maxSiteArea:20000,liftHeight:2,yearsPerPhase:1};
  d.gas.collectionStartYear=2026;d.gas.collectionEndYear=2030;d.gas.postClosureYears=2;return d;
}

test('engineering model identity binds fourteen unchanged LF-normalized source files',()=>{
  const actual=Object.fromEntries(Object.keys(ENGINEERING_MODEL_SOURCES).sort().map(path=>[path,createHash('sha256').update(readFileSync(new URL('../../../'+path,import.meta.url),'utf8').replace(/\r\n/g,'\n')).digest('hex')]));
  assert.equal(Object.keys(actual).length,14);assert.deepEqual(actual,ENGINEERING_MODEL_SOURCES);
  assert.equal('sha256:'+createHash('sha256').update(JSON.stringify(actual)).digest('hex'),ENGINEERING_MODEL_FINGERPRINT);
});
test('document captures explicit canonical settings and retains structured city sources without aliases',()=>{
  const d=make(),clone=parseEngineeringProject(d);assert.deepEqual(clone,d);assert.notEqual(clone.project,d.project);assert.notEqual(clone.gas.materials[0],d.gas.materials[0]);
  clone.project.parameters.basePopulation.value=7;clone.landfill.geometry.height=8;clone.gas.materials[0].name='Changed';
  assert.equal(d.project.parameters.basePopulation.value,250000);assert.equal(d.landfill.geometry.height,18);assert.notEqual(d.gas.materials[0].name,'Changed');
  assert.equal(d.kind,'openenviro-engineering-project');assert.equal(d.schemaVersion,1);assert.equal(d.gas.energy.installedCapacityKW,800);
});
test('default capture provenance is explicitly edited and independently unverified',()=>{
  const d=make(),captured=createEngineeringProject(d.project,d.landfill,d.gas);
  assert.equal(captured.provenance.landfill.status,'EDITED_ASSUMPTIONS');assert.match(captured.provenance.gas.note,/unverified/);
});
for(const profile of SYNTHETIC_PROFILES)test(profile.id+' connected replay equals actual landfill and gas engines',()=>{
  const d=make(profile.id),r=ready(d),city=replayProjectDocument(d.project),landfill=calculateLandfillScenario({...d.landfill,projection:city.scenario!.projection}),gas=calculateGasScenario({...d.gas,waste:landfill.waste.rows});
  assert.equal(r.summary.city.population,city.summary!.population);assert.equal(r.summary.landfill.occupiedVolume,landfill.capacity.occupiedVolume);
  assert.deepEqual(r.geometry,landfill.geometry);assert.equal(r.summary.landfill.liftCount,landfill.lifts?.count??0);
  assert.deepEqual(r.summary.gas.energyTotals,gas.energy.totals);assert.deepEqual(r.summary.gas.climateTotals,gas.climate.totals);
  assert.equal(r.summary.gas.totalAcceptedMass,landfill.waste.totalLandfillMass);
  for(let i=0;i<landfill.waste.rows.length;i++)for(const key of ENGINEERING_TABLES.waste.columns)assert.equal(row(r.tables.waste,i)[key],landfill.waste.rows[i][key]);
  for(let i=0;i<gas.rows.length;i++){
    const got=row(r.tables.gas,i),expected=gas.rows[i];assert.equal(got.methaneVolume,expected.gas.methaneVolume);assert.equal(got.netElectricityMWh,expected.energy.netElectricityMWh);
    assert.equal(got.destroyedMethane,expected.management.destroyedMethane);assert.equal(got.emittedMethane,expected.management.emittedMethane);assert.equal(got.netClimateBenefitTCO2e,expected.climate.netClimateBenefitTCO2e);
  }
  assert.equal(r.tables.phases.rows.length,landfill.plan?.rows.length??0);assert.equal(r.tables.stress.rows.length,landfill.stress?.rows.length??0);
});
test('independent two-year mass and rectangular airspace benchmark agrees through the complete chain',()=>{
  const r=ready(analytic());near(r.summary.city.dailyGenerated,1);near(r.summary.city.annualGenerated,365);near(r.summary.city.annualLandfill,160.6);near(r.summary.landfill.totalLandfillMass,321.2);
  near(r.summary.landfill.wasteVolume,401.5);near(r.summary.landfill.coverVolume,80.3);near(r.summary.landfill.occupiedVolume,481.8);near(r.summary.landfill.targetAirspace,578.16);
  near(r.geometry!.grossVolume,80000);near(r.summary.landfill.totalSiteArea,10000);assert.equal(r.summary.landfill.liftCount,5);assert.equal(r.summary.landfill.capacityAdequate,true);
  assert.equal(r.tables.phases.rows.length,2);near(numeric(row(r.tables.phases,0).requiredVolume),240.9);near(numeric(row(r.tables.phases,0).designVolume),40000);
  for(let i=0;i<2;i++){const w=row(r.tables.waste,i);near(numeric(w.annualGenerated),numeric(w.annualRecycled)+numeric(w.annualCompostRetained)+numeric(w.annualLandfill));near(numeric(w.annualMassBalanceError),0);}
});
test('flare-only methane conservation includes flare destruction instead of the zero engine-only value',()=>{
  const d=analytic();d.gas.energy.installedCapacityKW=0;const r=ready(d);let positive=false;
  for(let i=0;i<r.tables.gas.rows.length;i++){
    const g=row(r.tables.gas,i),generated=numeric(g.methaneVolume);if(generated>0)positive=true;
    near(numeric(g.collectedMethane),generated*d.gas.management.collectionFraction);
    near(numeric(g.destroyedMethane),numeric(g.collectedMethane)*d.gas.management.flareDestructionFraction);
    near(generated,numeric(g.destroyedMethane)+numeric(g.oxidizedMethane)+numeric(g.emittedMethane));
    assert.equal(g.netElectricityMWh,0);assert.equal(g.grossElectricityMWh,0);near(numeric(g.operatingMargin),-d.gas.energy.fixedAnnualCost);
  }
  assert.ok(positive);assert.equal(r.summary.gas.energyTotals.netElectricityMWh,0);
});
test('city edits propagate new annual intake through capacity and gas without implicit capacity truncation',()=>{
  const d=analytic(),a=ready(d);d.project=editProjectDocument(d.project,{basePopulation:2000});const b=ready(d);
  near(b.summary.landfill.totalLandfillMass,2*a.summary.landfill.totalLandfillMass);near(b.summary.landfill.occupiedVolume,2*a.summary.landfill.occupiedVolume);near(b.summary.gas.cumulativeMethaneVolume,2*a.summary.gas.cumulativeMethaneVolume);
  d.landfill.geometry={baseLength:1,baseWidth:1,height:1,sideSlope:0,supportAreaFraction:0};const insufficient=ready(d);
  assert.equal(insufficient.summary.landfill.capacityAdequate,false);assert.ok(insufficient.warnings.includes('LANDFILL_CAPACITY_SHORTFALL'));
  near(insufficient.summary.gas.totalAcceptedMass,b.summary.gas.totalAcceptedMass);near(insufficient.summary.gas.cumulativeMethaneVolume,b.summary.gas.cumulativeMethaneVolume);
});
test('engineering changes affect their actual downstream decisions without altering city inputs',()=>{
  const d=make(),a=ready(d),cityBefore=JSON.stringify(d.project);d.landfill.compactedDensity*=2;const dense=ready(d);
  near(dense.summary.landfill.occupiedVolume,a.summary.landfill.occupiedVolume/2);assert.equal(dense.summary.gas.cumulativeMethaneVolume,a.summary.gas.cumulativeMethaneVolume);
  d.gas.energy.installedCapacityKW=0;const flare=ready(d);assert.equal(flare.summary.gas.energyTotals.netElectricityMWh,0);assert.equal(flare.summary.landfill.occupiedVolume,dense.summary.landfill.occupiedVolume);
  assert.equal(JSON.stringify(d.project),cityBefore);
});
test('zero generation and automatic zero-demand geometry stay valid with explicit null phase decisions',()=>{
  const d=make();d.project=editProjectDocument(d.project,{basePopulation:0});d.landfill.sizingMode='automatic';d.landfill.geometry.baseLength=1;d.landfill.geometry.baseWidth=1;const r=ready(d);
  assert.equal(r.summary.gas.totalAcceptedMass,0);assert.equal(r.summary.gas.peakYear,null);assert.equal(r.geometry,null);assert.equal(r.summary.landfill.phaseCapacityAdequate,null);
  assert.equal(r.tables.phases.rows.length,0);assert.equal(r.tables.stress.rows.length,0);assert.ok(r.tables.gas.rows.every((_,i)=>row(r.tables.gas,i).methaneVolume===0));
});
test('Buswell mode uses actual representative chemistry with canonical unused manual placeholders',()=>{
  const d=make();d.gas.potentialMode='buswell';d.gas.methanePotential=0;d.gas.methaneFraction=.5;const r=ready(d);
  assert.ok(r.summary.gas.methanePotential>0);assert.notEqual(r.summary.gas.methaneFraction,.5);assert.equal(d.gas.methanePotential,0);
  for(const m of d.gas.materials){m.carbonFraction=0;m.hydrogenFraction=0;m.oxygenFraction=0;m.nitrogenFraction=0;m.biodegradationFraction=0;}
  const inert=ready(d);assert.equal(inert.summary.gas.methanePotential,0);assert.equal(inert.summary.gas.cumulativeMethaneVolume,0);assert.ok(inert.warnings.includes('NO_BUSWELL_GAS'));
});
test('missing shared inputs block every engineering output without a synthetic fallback',()=>{
  const d=make();d.project=projectDocumentFromDraft(blankProjectDraft('empty-city'));
  assert.deepEqual(replayEngineeringProject(d),{status:'MISSING_INPUT',issues:[{section:'project',code:'MISSING_INPUT'}],result:null});
});
test('invalid ordering, landfill and gas physics return fixed stage codes and no stale data',()=>{
  const d=make();d.project=editProjectDocument(d.project,{designYear:2030});assert.deepEqual(replayEngineeringProject(d),{status:'INVALID',issues:[{section:'project',code:'INVALID_INPUT'}],result:null});
  const landfill=make();landfill.landfill.compactedDensity=0;assert.deepEqual(replayEngineeringProject(landfill),{status:'INVALID',issues:[{section:'landfill',code:'CALCULATION'}],result:null});
  const gas=make();gas.gas.energy.electricalEfficiency=0;assert.deepEqual(replayEngineeringProject(gas),{status:'INVALID',issues:[{section:'gas',code:'CALCULATION'}],result:null});
});
test('calendar overrun after closure is blocked by the real gas solver',()=>{
  const d=make();d.project=editProjectDocument(d.project,{baseYear:9990,startYear:9991,endYear:9999,designYear:9999});d.gas.postClosureYears=1;
  assert.deepEqual(replayEngineeringProject(d),{status:'INVALID',issues:[{section:'gas',code:'CALCULATION'}],result:null});
});
test('full 200 intake plus 200 post-closure years retain all rows within existing JSON limits',()=>{
  const d=make();d.project=editProjectDocument(d.project,{endYear:2230,designYear:2230,annualPopulationGrowth:0});d.landfill.yearsPerPhase=1;d.gas.postClosureYears=200;
  const replay=replayEngineeringProject(d);assert.equal(replay.status,'READY');const r=replay.result!;
  assert.equal(r.tables.waste.rows.length,200);assert.equal(r.tables.landfill.rows.length,200);assert.equal(r.tables.phases.rows.length,200);assert.equal(r.tables.stress.rows.length,200);assert.equal(r.tables.gas.rows.length,400);
  const bytes=projectJsonBytes(replay);assert.ok(bytes.length<=512*1024,`Replay bytes ${bytes.length}`);assert.deepEqual(JSON.parse(JSON.stringify(readProjectJson(bytes))),JSON.parse(JSON.stringify(replay)));
});
test('table columns and units are stable, explicit and finite for all exposed rows',()=>{
  assert.ok(Object.isFrozen(ENGINEERING_TABLES));const r=ready();for(const [name,t] of Object.entries(r.tables)){assert.ok(Object.isFrozen(ENGINEERING_TABLES[name as keyof typeof ENGINEERING_TABLES].columns));assert.deepEqual(t.columns,ENGINEERING_TABLES[name as keyof typeof ENGINEERING_TABLES].columns);assert.equal(t.units.length,t.columns.length);
    for(const cells of t.rows){assert.equal(cells.length,t.columns.length);for(const c of cells)assert.ok(c===null||typeof c==='boolean'||typeof c==='number'&&Number.isFinite(c));}}
});
test('domain warnings preserve scientific discrepancy, nonstandard days and collection horizon boundaries',()=>{
  const d=make();d.project=editProjectDocument(d.project,{daysInYear:360});d.gas.postClosureYears=0;d.gas.collectionStartYear=2100;d.gas.collectionEndYear=2101;d.gas.methanePotential=10000;
  const r=ready(d);assert.deepEqual(r.warnings.filter(w=>['OPEN_REFERENCE_DISCREPANCY','NONSTANDARD_REPRESENTED_DAYS','MANUAL_L0_ABOVE_BUSWELL','COLLECTION_OUTSIDE_HORIZON','NO_POST_CLOSURE'].includes(w)),['OPEN_REFERENCE_DISCREPANCY','NONSTANDARD_REPRESENTED_DAYS','MANUAL_L0_ABOVE_BUSWELL','COLLECTION_OUTSIDE_HORIZON','NO_POST_CLOSURE']);
});
test('replay computes fresh values and does not mutate or trust a prior returned result',()=>{
  const d=make(),before=JSON.stringify(d),r=ready(d);r.summary.landfill.occupiedVolume=9;r.tables.gas.rows[0][0]=9;
  const again=ready(d);assert.notEqual(again.summary.landfill.occupiedVolume,9);assert.equal(again.tables.gas.rows[0][0],2031);assert.equal(JSON.stringify(d),before);
});
test('strict object boundary rejects extra properties, prototypes, symbols and unexecuted getters',()=>{
  const d=make();let called=0;const getter={...d};Object.defineProperty(getter,'gas',{get(){called++;return d.gas},enumerable:true});
  for(const v of [null,[],{...d,extra:1},Object.create(d),Object.assign({...d},{[Symbol('x')]:1}),getter])assert.throws(()=>parseEngineeringProject(v));assert.equal(called,0);
});
test('nested accessors and nonfinite or wrong-type numeric fields cannot be evaluated or coerced',()=>{
  const d=make();let called=0;const gas={...d.gas};Object.defineProperty(gas,'decayRate',{get(){called++;return .05},enumerable:true});assert.throws(()=>parseEngineeringProject({...d,gas}));assert.equal(called,0);
  for(const v of [null,undefined,'0.8',true,NaN,Infinity,-Infinity])assert.throws(()=>parseEngineeringProject({...d,landfill:{...d.landfill,compactedDensity:v}}));
});
test('all optional solver values are explicit in accepted engineering controls',()=>{
  const d=make();for(const [object,key] of [[d.landfill,'maxSiteArea'],[d.landfill.geometry,'supportAreaFraction'],[d.gas.energy,'installedCapacityKW'],[d.gas.energy,'fixedAnnualCost'],[d.gas.energy,'electricityPricePerMWh']] as const){const clone=structuredClone(d);const target=object===d.landfill?clone.landfill:object===d.landfill.geometry?clone.landfill.geometry:clone.gas.energy;delete (target as Record<string,unknown>)[key];assert.throws(()=>parseEngineeringProject(clone));}
});
test('UI canonical constraints reject unrepresentable automatic, Buswell and destruction settings',()=>{
  const d=make();for(const change of [(x:EngineeringProject)=>x.landfill.sizingMode='automatic',(x:EngineeringProject)=>x.gas.potentialMode='buswell',(x:EngineeringProject)=>x.gas.management.energyDestructionFraction=.5]){const x=structuredClone(d);change(x);assert.throws(()=>parseEngineeringProject(x));}
  const a=make();a.landfill.sizingMode='automatic';a.landfill.geometry.baseLength=1;a.landfill.geometry.baseWidth=1;assert.equal(parseEngineeringProject(a).landfill.sizingMode,'automatic');
});
test('bounded material arrays reject holes, getters, extensions and oversized inputs',()=>{
  const d=make();let called=0;const a=[d.gas.materials[0]];Object.defineProperty(a,'0',{get(){called++;return d.gas.materials[0]},enumerable:true});
  for(const materials of [[],Array(1),a,Object.assign([...d.gas.materials],{extra:true}),Object.assign([...d.gas.materials],{[Symbol('extra')]:true}),Array.from({length:21},()=>d.gas.materials[0])])assert.throws(()=>parseEngineeringProject({...d,gas:{...d.gas,materials}}));assert.equal(called,0);
});
test('source declarations and text bounds are preserved without independent verification claims',()=>{
  const d=make();d.provenance.gas={status:'HISTORICAL_REFERENCE',note:'User-declared historical inputs; not independently verified.'};assert.deepEqual(parseEngineeringProject(d).provenance,d.provenance);
  for(const status of ['published','SYNTHETIC_VERIFIED',null])assert.throws(()=>parseEngineeringProject({...d,provenance:{...d.provenance,gas:{status,note:''}}}));
  for(const note of ['x'.repeat(2001),'bad\u0000','bad\ud800'])assert.throws(()=>parseEngineeringProject({...d,provenance:{...d.provenance,gas:{status:'EDITED_ASSUMPTIONS',note}}}));
  for(const name of ['', '   ','x'.repeat(161),'bad\ud800'])assert.throws(()=>parseEngineeringProject({...d,gas:{...d.gas,materials:[{...d.gas.materials[0],name}]}}));
});
test('calendar integer bounds, model identity and schema versions are mandatory',()=>{
  const d=make();for(const postClosureYears of [-1,201,1.5])assert.throws(()=>parseEngineeringProject({...d,gas:{...d.gas,postClosureYears}}));
  for(const collectionStartYear of [0,10000,1.5])assert.throws(()=>parseEngineeringProject({...d,gas:{...d.gas,collectionStartYear}}));
  for(const yearsPerPhase of [0,1.5,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>parseEngineeringProject({...d,landfill:{...d.landfill,yearsPerPhase}}));
  for(const v of [{...d,schemaVersion:2},{...d,model:{...d.model,fingerprint:'sha256:bad'}},{...d,model:{...d.model,id:'all-labs'}}])assert.throws(()=>parseEngineeringProject(v));
});
test('material names retain portable ECMAScript trimming, UTF16 bounds and non-Latin labels',()=>{
  const d=make();for(const name of ['\u0085','a\u0085b','\ufeff'])assert.throws(()=>parseEngineeringProject({...d,gas:{...d.gas,materials:[{...d.gas.materials[0],name}]}}));
  for(const name of ['Örnek İstanbul','Δοκιμή','材料','😀'.repeat(80),'\ufeffFibre\ufeff']){const p=parseEngineeringProject({...d,gas:{...d.gas,materials:[{...d.gas.materials[0],name}]}});assert.equal(p.gas.materials[0].name,name);assert.equal(replayEngineeringProject(p).status,'READY');}
  assert.throws(()=>parseEngineeringProject({...d,gas:{...d.gas,materials:[{...d.gas.materials[0],name:'😀'.repeat(81)}]}}));
  const duplicate={...d,gas:{...d.gas,materials:[{...d.gas.materials[0],name:'Fibre'},{...d.gas.materials[1],name:'\ufeffFibre'}]}};
  assert.equal(parseEngineeringProject(duplicate).gas.materials[1].name,'\ufeffFibre');assert.deepEqual(replayEngineeringProject(duplicate),{status:'INVALID',issues:[{section:'gas',code:'CALCULATION'}],result:null});
});
