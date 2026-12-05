import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCityScenario, parseCityScenario, sakaryaCityScenario, type CityScenario } from '../src/cityScenario.ts';
import { calculateLandfillScenario, sakaryaLandfillScenario } from '../src/landfillScenario.ts';
import { calculateGasScenario, sakaryaGasDefaults } from '../src/gasScenario.ts';

function near(a: number, b: number, tolerance = 1e-6) { assert.ok(Math.abs(a-b)<=tolerance, `${a} != ${b}`); }
function constant(): CityScenario { const s=sakaryaCityScenario(); return {...s, id:'example-1', name:'Constant city', designYear:2031, provenance:{origin:'user-defined',note:''}, projection:{...s.projection,baseYear:2031,basePopulation:1_000_000,baseWasteRate:1,annualPopulationGrowth:0,annualWasteRateGrowth:0}}; }

test('Sakarya canonical scenario uses exact existing landfill reference',()=>{
  const s=sakaryaCityScenario(); assert.deepEqual(s.projection,sakaryaLandfillScenario().projection); assert.equal(s.designYear,2060); assert.equal(s.schemaVersion,1);
});
test('Sakarya design-year population and waste flows',()=>{
  const r=calculateCityScenario(sakaryaCityScenario()); near(r.design.population,1990578,1); near(r.design.dailyGenerated,2189.635389,0.002); near(r.design.dailyCompostFeed,766.3723861496301); near(r.design.dailyLandfill,766.3723861496301);
});
test('Sakarya cumulative mass matches existing landfill engine',()=>{
  const r=calculateCityScenario(sakaryaCityScenario()); near(r.schedule.totalLandfillMass,6688167.573973494); assert.deepEqual(r.schedule,calculateLandfillScenario(sakaryaLandfillScenario()).waste);
});
test('Gas adapter reproduces integrated Sakarya peak and electricity',()=>{
  const c=calculateCityScenario(sakaryaCityScenario()); const g=calculateGasScenario({...sakaryaGasDefaults(),waste:c.labInputs.gas.waste}); const peak=g.gas.rows.reduce((a,b)=>a.totalGasVolume>=b.totalGasVolume?a:b); assert.equal(peak.year,2061); near(peak.totalGasVolume/1e6,36.61,.01); near(g.rows.find(r=>r.year===2061)!.energy.netElectricityMWh,29959.2);
});
test('Design year selects the matching year without changing lifetime schedule',()=>{ const s=sakaryaCityScenario(); const a=calculateCityScenario(s); const b=calculateCityScenario({...s,designYear:2031}); assert.equal(b.design.year,2031); assert.deepEqual(a.schedule,b.schedule); near(b.design.dailyLandfill,477.17700771124566); });
test('Constant city daily mass allocation uses correct residual basis',()=>{const r=calculateCityScenario(constant()); assert.equal(r.design.dailyGenerated,1000); assert.equal(r.design.dailyRecycled,300); assert.equal(r.design.dailyCompostFeed,350); assert.equal(r.design.dailyLandfill,350); assert.equal(r.schedule.totalLandfillMass,3832500);});
test('Compost rejects feed landfill without double-counting',()=>{const s=constant();s.projection.compostRejectFraction=.1;const r=calculateCityScenario(s);near(r.design.dailyCompostReject,35);near(r.design.dailyLandfill,385);near(r.design.dailyCompostRetained,315);near(r.schedule.massBalanceError,0);});
test('Every annual row balances final destinations',()=>{const s=sakaryaCityScenario();s.projection.compostRejectFraction=.18; const r=calculateCityScenario(s);for(const y of r.schedule.rows) near(y.annualGenerated,y.annualRecycled+y.annualCompostRetained+y.annualLandfill);});
test('Zero population produces no waste and no gas feed',()=>{const s=constant();s.projection.basePopulation=0;const r=calculateCityScenario(s);assert.equal(r.schedule.totals.generated,0);assert.ok(r.labInputs.gas.waste.every(y=>y.annualLandfill===0));});
test('Full recycling produces no compost or landfill feed',()=>{const s=constant();s.projection.recyclingFraction=1;const r=calculateCityScenario(s);assert.equal(r.labInputs.compost.incomingWetTonnesPerDay,0);assert.equal(r.schedule.totalLandfillMass,0);});
test('Population and per-person waste rate growth both propagate',()=>{const s=constant();s.projection.annualPopulationGrowth=.02;s.projection.annualWasteRateGrowth=.03;s.designYear=2032;const r=calculateCityScenario(s);near(r.design.population,1020000);near(r.design.wasteRate,1.03);near(r.design.dailyGenerated,1050.6);});
test('Adapters distinguish reference year and design year',()=>{const r=calculateCityScenario(sakaryaCityScenario());assert.equal(r.labInputs.population.referenceYear,2025);assert.equal(r.labInputs.waste.referenceYear,2060);assert.equal(r.labInputs.landfill.baseYear,2025);assert.equal(r.labInputs.fleet.referenceYear,2060);});
test('Gas adapter contains only annual wet landfill mass and year',()=>{const r=calculateCityScenario(constant());assert.equal(r.labInputs.gas.waste.length,30);assert.deepEqual(r.labInputs.gas.waste[0],{year:2031,annualLandfill:127750});assert.equal(r.labInputs.gas.waste.at(-1)?.year,2060);});
test('Represented days are applied to mass and nonstandard basis is flagged',()=>{const s=constant();s.projection.daysInYear=300;const r=calculateCityScenario(s);assert.equal(r.schedule.totalDays,9000);assert.equal(r.schedule.totalLandfillMass,3150000);assert.ok(r.warnings.some(w=>w.includes('8760')));});
test('JSON round trip preserves version, Unicode and exact numeric inputs',()=>{const s=sakaryaCityScenario();assert.deepEqual(parseCityScenario(JSON.parse(JSON.stringify(s))),s);});
test('Parser trims display strings and clones caller-owned objects',()=>{const s=sakaryaCityScenario();s.name=' Example ';const r=parseCityScenario(s);assert.equal(r.name,'Example');r.projection.basePopulation=0;r.city.name='Other';assert.equal(s.projection.basePopulation,1123693);assert.equal(s.city.name,'Sakarya');});
test('Calculation snapshots cannot mutate canonical inputs',()=>{const s=sakaryaCityScenario();const r=calculateCityScenario(s);r.labInputs.landfill.basePopulation=0;r.labInputs.gas.waste[0].annualLandfill=0;assert.equal(r.scenario.projection.basePopulation,s.projection.basePopulation);assert.ok(r.schedule.rows[0].annualLandfill>0);assert.equal(s.projection.basePopulation,1123693);});
test('Unknown schema versions rejected',()=>{for(const schemaVersion of [0,2,'1',null])assert.throws(()=>parseCityScenario({...constant(),schemaVersion}),/schema version/);});
test('Malformed and unknown fields rejected at nested boundaries',()=>{const s=constant();for(const x of [null,[],{}, {...s,unknown:true},{...s,city:{name:'X'}},{...s,projection:{...s.projection,recylcingFraction:.3}},{...s,provenance:{origin:'unknown',note:''}}])assert.throws(()=>parseCityScenario(x));});
test('Strings and invalid numeric values are never coerced',()=>{const s=constant();for(const basePopulation of ['100',null,-1,NaN,Infinity])assert.throws(()=>parseCityScenario({...s,projection:{...s.projection,basePopulation}}));});
test('Fractions and invalid growth rejected',()=>{const s=constant();for(const changes of [{recyclingFraction:30},{compostFractionOfResidual:-.1},{compostRejectFraction:1.1},{annualPopulationGrowth:-1.01},{annualWasteRateGrowth:Infinity}])assert.throws(()=>parseCityScenario({...s,projection:{...s.projection,...changes}}));});
test('Invalid years, reference ordering and design year rejected',()=>{const s=constant();for(const changes of [{baseYear:2032},{endYear:2030},{startYear:2031.5},{endYear:10000},{daysInYear:0},{daysInYear:367}])assert.throws(()=>parseCityScenario({...s,projection:{...s.projection,...changes}}));for(const designYear of [2030,2061,2031.5])assert.throws(()=>parseCityScenario({...s,designYear}));});
test('200 operating years accepted; 201 rejected',()=>{const s=constant();s.projection.endYear=2230;assert.equal(calculateCityScenario(s).schedule.designYears,200);s.projection.endYear=2231;assert.throws(()=>parseCityScenario(s),/200/);});
test('Numeric overflow in derived projection rejected at import boundary',()=>{const s=constant();s.projection.annualPopulationGrowth=Number.MAX_VALUE;assert.throws(()=>parseCityScenario(s));});
test('Invalid IDs and empty or oversized names rejected',()=>{const s=constant();for(const id of ['../foo','-bad','', 'a'.repeat(81)])assert.throws(()=>parseCityScenario({...s,id}));for(const name of ['   ','x'.repeat(121)])assert.throws(()=>parseCityScenario({...s,name}));});
test('Independent presets and no hidden fallback for invalid design',()=>{const s=sakaryaCityScenario();s.projection.recyclingFraction=.9;assert.equal(sakaryaCityScenario().projection.recyclingFraction,.3);s.designYear=2000;assert.throws(()=>calculateCityScenario(s));});
