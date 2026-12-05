import test from 'node:test';
import assert from 'node:assert/strict';
import {ACADEMY_CATALOG_VERSION, listAcademyMissions, getAcademyMission, createAcademyDraft, validateAcademyDecisions, evaluateAcademyMission, getAcademyFeedback, type AcademyDecision, type AcademyDecisions} from '../src/academyCatalog.ts';
import {scoreEngineeringChallenge} from '../src/challengeScoring.ts';
import {getChallengeFeedback} from '../src/challengeFeedback.ts';
import {listEngineeringChallenges} from '../src/engineeringChallenge.ts';
import {calculateCityScenario,sakaryaCityScenario} from '../src/cityScenario.ts';
import {compareFleetNetwork,SAKARYA_FLEET_ASSUMPTIONS,SAKARYA_FLEET_ZONES} from '../src/fleetComparison.ts';
import {calculateCompostMix,sakaryaCompostFeed,sakaryaWoodChips} from '../src/compostMix.ts';
import {calculateLandfillGeometry} from '../src/landfillGeometry.ts';
import {calculateGasScenario,sakaryaGasDefaults} from '../src/gasScenario.ts';
import {evaluateComparisonScenario} from '../src/scenarioComparison.ts';
const missions=listAcademyMissions();
const close=(a:number|null,b:number,tol=1e-8)=>{assert.notEqual(a,null);assert.ok(Math.abs(a!-b)<=tol*Math.max(1,Math.abs(b)),`${a} != ${b}`);};
function* combinations(fields:AcademyDecision[],index=0,d:AcademyDecisions={}):Generator<AcademyDecisions>{
  if(index===fields.length){yield {...d};return;}
  const f=fields[index];for(let v=f.min;v<=f.max;v+=f.step)yield* combinations(fields,index+1,{...d,[f.key]:v});
}

test('Academy catalog contains six distinct stable IDs in teaching order',()=>{
  assert.equal(ACADEMY_CATALOG_VERSION,1);assert.deepEqual(missions.map(m=>m.id),['save-the-city','optimize-the-fleet','master-the-compost','landfill-architect','methane-to-megawatts','circular-city']);
});
test('Unknown mission rejected by lookup, draft, evaluation and feedback',()=>{
  assert.throws(()=>getAcademyMission('unknown'));assert.throws(()=>createAcademyDraft('unknown'));assert.throws(()=>evaluateAcademyMission('unknown',{}));assert.throws(()=>getAcademyFeedback('unknown',{}));
});
test('Mission definitions are independent copies',()=>{
  for(const m of missions){const copy=getAcademyMission(m.id);copy.decisions[0].min=-999;copy.goals[0].target=-999;copy.bonuses[0].maximumPoints=999;copy.example[m.decisions[0].key]=-999;assert.deepEqual(getAcademyMission(m.id),m);}
});
test('Legacy catalog and first-mission rubric remain compatible',()=>{
  assert.equal(listEngineeringChallenges().length,1);
  for(const d of [{recyclingPercent:30,compostingPercent:50},{recyclingPercent:50,compostingPercent:60},{recyclingPercent:55,compostingPercent:65}]){
    const a=evaluateAcademyMission('save-the-city',d),b=scoreEngineeringChallenge('save-the-city',d);assert.equal(a.score,b.score);assert.equal(a.stars,b.stars);assert.equal(a.passed,b.passed);assert.deepEqual(a.goals.map(g=>g.actual),b.evaluation.goals.map(g=>g.value));
  }
});
test('Legacy feedback uses the same nearest verified example',()=>{
  const d={recyclingPercent:45,compostingPercent:64};const a=getAcademyFeedback('save-the-city',d,3),b=getChallengeFeedback('save-the-city',d,3);assert.deepEqual(a.workedExample?.decisions,b.workedExample?.decisions);assert.equal(a.workedExample?.score,b.workedExample?.score);
});
for(const mission of missions){
  const id=mission.id;
  test(`${id}: initial decisions are valid and do not complete the mission`,()=>{
    const d=createAcademyDraft(id);assert.deepEqual(validateAcademyDecisions(id,d),d);const r=evaluateAcademyMission(id,d);assert.equal(r.passed,false);assert.equal(r.stars,0);assert.equal(r.bonuses.every(b=>!b.eligible&&b.points===0),true);
  });
  test(`${id}: documented example passes every objective and earns three stars`,()=>{
    const r=evaluateAcademyMission(id,mission.example);assert.equal(r.passed,true);assert.equal(r.stars,3);assert.equal(r.metGoals,r.totalGoals);assert.ok(r.score>=90&&r.score<=100);assert.ok(r.goals.every(g=>g.status==='met'&&g.margin!==null&&g.margin>=0));
  });
  test(`${id}: strict decision validation blocks missing, extra, nonnumeric and off-grid values`,()=>{
    const d=createAcademyDraft(id),f=mission.decisions[0];const missing={...d};delete missing[f.key];for(const bad of [null,[],missing,{...d,score:100},{...d,[f.key]:String(d[f.key])},{...d,[f.key]:NaN},{...d,[f.key]:Infinity},{...d,[f.key]:f.min-f.step},{...d,[f.key]:f.max+f.step},{...d,[f.key]:f.min+f.step/2},Object.create(d)])assert.throws(()=>validateAcademyDecisions(id,bad));
  });
  test(`${id}: feedback levels are incremental and do not change submitted score`,()=>{
    const d=createAcademyDraft(id),r=evaluateAcademyMission(id,d);for(const l of [0,1,2,3] as const){const f=getAcademyFeedback(id,d,l);assert.equal(f.hints.length,l);assert.deepEqual(f.result,r);assert.equal(f.goals.length,r.totalGoals);if(l<3)assert.equal(f.workedExample,null);else{assert.ok(f.workedExample?.passed);assert.deepEqual(f.workedExample,evaluateAcademyMission(id,f.workedExample.decisions));}}
  });
  test(`${id}: repeated evaluations are deterministic and do not mutate the input`,()=>{
    const d=Object.freeze({...mission.example});const a=evaluateAcademyMission(id,d),b=evaluateAcademyMission(id,d);assert.deepEqual(a,b);assert.deepEqual(d,mission.example);a.decisions[mission.decisions[0].key]=-999;assert.deepEqual(evaluateAcademyMission(id,d),b);
  });
}
test('Hint level rejects values outside the defined four levels',()=>{
  const d=createAcademyDraft('optimize-the-fleet');for(const l of [-1,4,1.5,NaN,'2',null])assert.throws(()=>getAcademyFeedback('optimize-the-fleet',d,l as 0));
});
test('Fleet result uses full design-year collection load and includes transfer fleet',()=>{
  const d={vehicleVolume:16,compactionTenths:25};const r=evaluateAcademyMission('optimize-the-fleet',d);const city=calculateCityScenario(sakaryaCityScenario());const direct=compareFleetNetwork(city.design.dailyGenerated,SAKARYA_FLEET_ZONES,{...SAKARYA_FLEET_ASSUMPTIONS,scs:{...SAKARYA_FLEET_ASSUMPTIONS.scs,vehicleVolume:16,compactionFactor:2.5}});assert.equal(r.metrics.vehicles.value,direct.scs.total.vehicles);assert.equal(r.metrics.routeKm.value,direct.scs.total.routeKm);close(r.metrics.collectionLoad.value,city.design.dailyGenerated);assert.equal(r.metrics.vehicles.value,244);
});
test('Fleet size cap remains mandatory even if the network results pass',()=>{
  const r=evaluateAcademyMission('optimize-the-fleet',{vehicleVolume:24,compactionTenths:20});assert.equal(r.metGoals,2);assert.equal(r.score,40);assert.equal(r.stars,0);
});
test('Compost result matches direct dry and wet basis mixing',()=>{
  const d={woodTonnes:110,waterTonnes:0};const r=evaluateAcademyMission('master-the-compost',d);const city=calculateCityScenario(sakaryaCityScenario());const mix=calculateCompostMix([...sakaryaCompostFeed(city.design.dailyCompostFeed),sakaryaWoodChips(110),{name:'Water',wetMass:0,moistureFraction:1,carbonFraction:0,nitrogenFraction:0}]);close(r.metrics.moisture.value,mix.moistureFraction!*100);close(r.metrics.cn.value,mix.carbonNitrogenRatio!);close(r.metrics.mixMass.value,mix.totalWetMass);close(r.metrics.massBalanceError.value,0);
});
test('Water increases wet-basis moisture without changing dry-basis C/N',()=>{
  const a=evaluateAcademyMission('master-the-compost',{woodTonnes:110,waterTonnes:0}),b=evaluateAcademyMission('master-the-compost',{woodTonnes:110,waterTonnes:60});assert.ok(b.metrics.moisture.value!>a.metrics.moisture.value!);close(a.metrics.cn.value,b.metrics.cn.value!);close(b.metrics.mixMass.value!-a.metrics.mixMass.value!,60);assert.equal(b.passed,false);
});
test('Landfill capacity includes cover and reserve and support area',()=>{
  const a=evaluateAcademyMission('landfill-architect',{baseWidth:600,height:25});const g=calculateLandfillGeometry({baseLength:1000,baseWidth:600,height:25,sideSlope:3,supportAreaFraction:.25});close(a.metrics.grossVolume.value,g.grossVolume);close(a.metrics.siteHa.value,g.totalSiteArea/10000);close(a.metrics.targetAirspace.value,a.metrics.occupiedVolume.value!*1.2);close(a.metrics.targetCoverage.value,g.grossVolume/a.metrics.targetAirspace.value!*100);assert.equal(a.passed,true);
});
test('Landfill fitting occupied waste alone does not establish reserve compliance',()=>{
  const r=evaluateAcademyMission('landfill-architect',{baseWidth:600,height:20});assert.ok(r.metrics.grossVolume.value!>r.metrics.occupiedVolume.value!);assert.ok(r.metrics.grossVolume.value!<r.metrics.targetAirspace.value!);assert.equal(r.passed,false);
});
test('Gas mission matches integrated gas engine after rerouting',()=>{
  const d={collectionPercent:90,generatorMW:3};const a=evaluateAcademyMission('methane-to-megawatts',d);const ref=sakaryaGasDefaults(),city=calculateCityScenario(sakaryaCityScenario());const r=calculateGasScenario({...ref,waste:city.labInputs.gas.waste,management:{...ref.management,collectionFraction:.9},energy:{...ref.energy,installedCapacityKW:3000}});close(a.metrics.electricityGWh.value,r.energy.totals.netElectricityMWh/1000);close(a.metrics.emittedTonnes.value,r.climate.totals.emittedMethaneTonnes);assert.ok(a.passed);
});
test('Higher collection reduces emitted methane at fixed generator capacity',()=>{
  const a=evaluateAcademyMission('methane-to-megawatts',{collectionPercent:50,generatorMW:3}),b=evaluateAcademyMission('methane-to-megawatts',{collectionPercent:90,generatorMW:3});assert.ok(b.metrics.emittedTonnes.value!<a.metrics.emittedTonnes.value!);assert.ok(b.metrics.electricityGWh.value!>a.metrics.electricityGWh.value!);
});
test('Circular city counts compost rejects in final disposal and matches comparison engine',()=>{
  const d={recyclingPercent:60,compostingPercent:70,rejectPercent:5};const a=evaluateAcademyMission('circular-city',d),s=sakaryaCityScenario();const r=evaluateComparisonScenario({...s,projection:{...s.projection,recyclingFraction:.6,compostFractionOfResidual:.7,compostRejectFraction:.05}});close(a.metrics.landfillShare.value,13.4);close(a.metrics.totalLandfill.value,r.metrics.totalLandfill);close(a.metrics.totalCompostRejects.value,r.metrics.totalCompostRejects);close(a.metrics.emittedMethane.value,r.metrics.emittedMethane!);
});
test('Circular city excessive diversion can violate minimum compost feed',()=>{
  const r=evaluateAcademyMission('circular-city',{recyclingPercent:65,compostingPercent:50,rejectPercent:0});assert.equal(r.goals.find(g=>g.id==='feed-min')?.status,'not-met');assert.equal(r.passed,false);assert.equal(r.stars,0);
});
for(const mission of missions.slice(1)){
  test(`${mission.id}: exhaustive decision grid obeys score and mandatory goal rules`,()=>{
    let n=0,passes=0,excellence=0;for(const d of combinations(mission.decisions)){
      const r=evaluateAcademyMission(mission.id,d);n++;assert.ok(Number.isFinite(r.score)&&r.score>=0&&r.score<=100);assert.equal(r.passed,r.goals.every(g=>g.status==='met'));assert.ok(Object.values(r.metrics).every(m=>m.value===null||Number.isFinite(m.value)));assert.equal(r.stars===0,!r.passed);if(!r.passed){assert.ok(r.score<60);assert.ok(r.bonuses.every(b=>b.points===0&&!b.eligible));}else{passes++;assert.ok(r.score>=60);if(r.stars===3)excellence++;}assert.ok(r.bonuses.every(b=>b.points>=0&&b.points<=b.maximumPoints));
    }
    assert.equal(n,mission.decisions.reduce((p,d)=>p*((d.max-d.min)/d.step+1),1));assert.ok(passes>0&&passes<n);assert.ok(excellence>0);
  });
}
