/** M12.07: end-to-end domain regression across the actual M06-M12 engines.
 * Browser persistence and rendering require the separate manual acceptance plan.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sakaryaCityScenario, type CityScenario } from '../src/cityScenario.ts';
import { createCityWorkspace, setCityWorkspaceMode, applyCityScenario, cityScenarioDraft, scenarioFromCityDraft, cityConnections, resolveWorkspaceProjection } from '../src/cityWorkspace.ts';
import { SCENARIO_LIBRARY_KEY, readScenarioLibrary, writeScenarioLibrary, saveCityScenario, loadSavedCityScenario, duplicateSavedCityScenario, importCityScenarios, exportCityScenario, encodeScenarioLibrary } from '../src/scenarioLibrary.ts';
import { calculateLandfillScenario, sakaryaLandfillScenario } from '../src/landfillScenario.ts';
import { gasWasteSnapshot, resolveGasWasteSchedule } from '../src/gasWasteLink.ts';
import { calculateGasScenario, sakaryaGasDefaults } from '../src/gasScenario.ts';
import { compareFleetNetwork, SAKARYA_FLEET_ZONES } from '../src/fleetComparison.ts';
import { resolveFleetServiceLoad } from '../src/fleetServiceLoad.ts';
import { resolveCompostFeedLoad } from '../src/compostFeedLoad.ts';
import { calculateCompostFacility, sakaryaFacilityDefaults } from '../src/compostFacility.ts';
import { cityDashboardSummary, publishDashboardReport, dashboardReport, fleetDashboardReport, compostDashboardReport, landfillDashboardReport, gasDashboardReport, type DashboardReports } from '../src/cityDashboard.ts';
import { compareCityScenarios, evaluateComparisonScenario, COMPARISON_METRICS } from '../src/scenarioComparison.ts';
import { createEngineeringExport, encodeCsv, encodeEngineeringJson, type ExportTable } from '../src/dataExport.ts';
import { encodeXlsx, crc32 } from '../src/xlsxExport.ts';

const at = '2026-12-05T12:00:00.000Z';
const near = (a: number, b: number, rel = 1e-9) => assert.ok(Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) <= rel*Math.max(1,Math.abs(b)), `${a} != ${b}`);
const sum = (a: readonly number[]) => a.reduce((s,n)=>s+n,0);
function scenario(edit: Partial<CityScenario['projection']> = {}) {
  const s=sakaryaCityScenario();s.projection={...s.projection,...edit};return s;
}
const circular=()=>scenario({recyclingFraction:.6,compostFractionOfResidual:.7});
const connected=(s=sakaryaCityScenario())=>setCityWorkspaceMode(createCityWorkspace(s),'connected');
function storage() {
  const data=new Map<string,string>();
  return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}};
}
function storeAndReload(s:CityScenario, label='Sakarya reference') {
  const db=storage(), before=readScenarioLibrary(db);
  writeScenarioLibrary(db,before,saveCityScenario(before.library,s,'saved-a',label,at));
  const reloaded=readScenarioLibrary(db);
  return {db,reloaded,loaded:loadSavedCityScenario(reloaded.library,'saved-a')};
}
function liveChain(s:CityScenario) {
  const w=connected(s), links=cityConnections(w)!;
  const landfill=calculateLandfillScenario({...sakaryaLandfillScenario(),projection:resolveWorkspaceProjection(links.landfill,()=>{throw Error('Manual fallback used');})});
  const snapshot=gasWasteSnapshot(landfill)!;
  const d=sakaryaGasDefaults(), waste=resolveGasWasteSchedule('landfill-builder',()=>{throw Error('Manual fallback used');},snapshot);
  const gas=calculateGasScenario({...d,waste,collectionStartYear:s.projection.startYear+4,collectionEndYear:s.projection.endYear+20});
  return {w,links,landfill,snapshot,gas};
}
function getTable(s:ReturnType<typeof createEngineeringExport>,name:string) {
  const t=s.tables.find(t=>t.name===name);assert.ok(t,`Missing table ${name}`);return t;
}
function values(t:ExportTable,name:string) {
  const i=t.headers.indexOf(name);assert.ok(i>=0,`Missing column ${name}`);return t.rows.map(r=>r[i]);
}
function numbers(t:ExportTable,name:string) {
  return values(t,name).map(v=>{assert.equal(typeof v,'number');return v as number;});
}
/** Parse only CSV emitted by our writer; includes doubled quotes and multiline fields. */
function csvRows(csv:string) {
  const input=csv.replace(/^\uFEFF/,''), rows:string[][]=[];let row:string[]=[], field='',quoted=false;
  for(let i=0;i<input.length;i++) {
    const c=input[i];
    if(c==='"') {if(quoted && input[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}
    else if(!quoted && c===','){row.push(field);field='';}
    else if(!quoted && c==='\r' && input[i+1]==='\n'){row.push(field);rows.push(row);row=[];field='';i++;}
    else field+=c;
  }
  assert.equal(quoted,false);assert.equal(field,'');assert.equal(row.length,0);return rows;
}
/** XLSX writer uses uncompressed ZIP members. Check CRCs and read the actual XML. */
function zipMembers(bytes:Uint8Array) {
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength), decoder=new TextDecoder(), files=new Map<string,string>();
  let p=0;
  while(p+30<=bytes.length && view.getUint32(p,true)===0x04034b50){
    assert.equal(view.getUint16(p+8,true),0);const size=view.getUint32(p+18,true),n=view.getUint16(p+26,true),extra=view.getUint16(p+28,true),start=p+30+n+extra;
    assert.ok(start+size<=bytes.length);const body=bytes.subarray(start,start+size);assert.equal(crc32(body),view.getUint32(p+14,true));
    const name=decoder.decode(bytes.subarray(p+30,p+30+n));assert.ok(!files.has(name));files.set(name,decoder.decode(body));p=start+size;
  }
  const end=bytes.length-22;assert.equal(view.getUint32(end,true),0x06054b50);assert.equal(view.getUint16(end+10,true),files.size);assert.equal(view.getUint32(end+16,true),p);return files;
}
function column(i:number){let n=i+1,s='';while(n>0){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;}
function xlsxNumber(xml:string,t:ExportTable,name:string,index:number) {
  const i=t.headers.indexOf(name);assert.ok(i>=0);const ref=column(i)+(index+2);
  const m=xml.match(new RegExp(`<c r="${ref}"><v>([^<]+)</v></c>`));assert.ok(m,`Expected numeric XLSX cell ${ref}`);return Number(m[1]);
}

test('System: draft apply, save, browser-storage adapter reload and recalculate reproduce identical metrics',()=>{
  const w=connected(), draft=cityScenarioDraft(w.result.scenario);draft.recycling='60';draft.compost='70';
  const next=applyCityScenario(w,scenarioFromCityDraft(draft,w.result.scenario));
  const {loaded}=storeAndReload(next.result.scenario);
  assert.deepEqual(loaded,next.result.scenario);assert.deepEqual(createCityWorkspace(loaded).result.schedule,next.result.schedule);
  assert.deepEqual(createEngineeringExport(loaded).metrics,evaluateComparisonScenario(next.result.scenario).metrics);
});
test('System: independently restored record produces the same full exported dataset',()=>{
  const s=circular(), {loaded}=storeAndReload(s);assert.equal(encodeEngineeringJson(createEngineeringExport(loaded)),encodeEngineeringJson(createEngineeringExport(s)));
});
test('System: saved baseline and duplicate diverge without changing original calculations',()=>{
  const {reloaded}=storeAndReload(sakaryaCityScenario());const copy=duplicateSavedCityScenario(reloaded.library,'saved-a','saved-b','Copy',at);
  const b=loadSavedCityScenario(copy,'saved-b');b.projection.recyclingFraction=.6;
  assert.equal(loadSavedCityScenario(copy,'saved-a').projection.recyclingFraction,.3);assert.equal(loadSavedCityScenario(copy,'saved-b').projection.recyclingFraction,.3);
  assert.ok(evaluateComparisonScenario(b).metrics.totalLandfill<evaluateComparisonScenario(loadSavedCityScenario(copy,'saved-a')).metrics.totalLandfill);
});
test('System: backup import preserves calculations and creates independent record identities',()=>{
  const {reloaded}=storeAndReload(circular());const imported=importCityScenarios(reloaded.library,encodeScenarioLibrary(reloaded.library),()=> 'imported-a',at);
  assert.equal(imported.records.length,2);assert.deepEqual(createEngineeringExport(loadSavedCityScenario(imported,'imported-a')).metrics,createEngineeringExport(loadSavedCityScenario(imported,'saved-a')).metrics);
});
test('System: editable JSON import restores the exact engineering schedule',()=>{
  const s=scenario({compostRejectFraction:.17,annualWasteRateGrowth:.003});s.name='\u0130zmit \u2014 at\u0131k';
  const {reloaded}=storeAndReload(s);const lib=importCityScenarios(reloaded.library,exportCityScenario(s),()=> 'new-a',at);
  const restored=loadSavedCityScenario(lib,'new-a');assert.deepEqual(restored,s);assert.deepEqual(connected(restored).result.schedule,connected(s).result.schedule);
});
test('System: results JSON cannot overwrite or masquerade as editable scenario JSON',()=>{
  const {db,reloaded}=storeAndReload(sakaryaCityScenario());const raw=db.getItem(SCENARIO_LIBRARY_KEY);
  assert.throws(()=>importCityScenarios(reloaded.library,encodeEngineeringJson(createEngineeringExport(circular())),()=> 'wrong-a',at));
  assert.equal(db.getItem(SCENARIO_LIBRARY_KEY),raw);assert.equal(reloaded.library.records.length,1);
});
test('System: rejected invalid draft and stale storage write preserve the committed baseline',()=>{
  const w=connected(), {db,reloaded}=storeAndReload(w.result.scenario), before=JSON.stringify(w);
  const d=cityScenarioDraft(w.result.scenario);d.recycling='101';assert.throws(()=>applyCityScenario(w,scenarioFromCityDraft(d,w.result.scenario)));
  assert.equal(JSON.stringify(w),before);
  const next=writeScenarioLibrary(db,reloaded,saveCityScenario(reloaded.library,circular(),'saved-b','Circular',at));
  assert.throws(()=>writeScenarioLibrary(db,reloaded,reloaded.library));assert.equal(db.getItem(SCENARIO_LIBRARY_KEY),next.raw);
});
test('System: reference chain preserves the published numeric regression anchors',()=>{
  const s=storeAndReload(sakaryaCityScenario()).loaded,{landfill,gas,w}=liveChain(s);
  near(w.result.design.population,1990577.6263626766,1e-6);near(w.result.design.dailyGenerated,2189.6353889989437,1e-6);
  near(landfill.waste.totalLandfillMass,6688167.573973494);near(landfill.capacity.occupiedVolume,10032251.36096024);near(landfill.geometry!.grossVolume,12960000);near(landfill.totalSiteArea/10000,93.6);
  assert.equal(gas.gas.peak?.year,2061);near(gas.gas.peak!.totalGasVolume,36607857.7044618);near(gas.rows.find(r=>r.year===2061)!.energy.netElectricityMWh,29959.2);
});
for(const [name,edit] of [
  ['reference',{}],['high diversion',{recyclingFraction:.6,compostFractionOfResidual:.7}],['rejects and growth',{compostRejectFraction:.2,annualWasteRateGrowth:.005}],['direct disposal',{recyclingFraction:0,compostFractionOfResidual:0}],['declining population',{annualPopulationGrowth:-.015}],['full recycling',{recyclingFraction:1}],['zero waste',{baseWasteRate:0}],['short nominal year',{daysInYear:300}],
] as const) {
  test(`System: ${name} reconciles saved schedule, all destinations, landfill, gas, comparison and export`,()=>{
    const s=storeAndReload(scenario(edit)).loaded, {w,landfill,gas}=liveChain(s), summary=cityDashboardSummary(w), e=evaluateComparisonScenario(s), out=createEngineeringExport(s);
    assert.deepEqual(w.result.schedule.rows,landfill.waste.rows);near(sum(summary.destinations.map(r=>r.tonnesPerDay)),summary.dailyGenerated);
    for(const r of w.result.schedule.rows){near(r.annualGenerated,r.annualRecycled+r.annualCompostRetained+r.annualLandfill);near(r.annualLandfill,r.annualDirectLandfill+r.annualCompostReject);}
    near(gas.gas.totalAcceptedMass,landfill.waste.totalLandfillMass);near(e.metrics.totalLandfill,summary.totalLandfillMass);near(e.metrics.occupiedAirspace,landfill.capacity.occupiedVolume);
    assert.deepEqual(e.gas?.rows,gas.rows);assert.deepEqual(out.metrics,e.metrics);
    near(sum(numbers(getTable(out,'Annual waste'),'Final landfill (t/year)')),e.metrics.totalLandfill);
    near(sum(numbers(getTable(out,'Gas energy climate'),'Net electricity (MWh/year)')),e.metrics.netElectricity!);
  });
}
test('System: connected fleet and compost load use different correct shared streams',()=>{
  const {w,links}=liveChain(circular());const d=w.result.design;
  const f=resolveFleetServiceLoad('generated','invalid',links.fleet), c=resolveCompostFeedLoad('allocated','invalid',links.compost);
  assert.equal(f,d.dailyGenerated);assert.equal(c,d.dailyCompostFeed);assert.ok(c<f);
  const fr=fleetDashboardReport(compareFleetNetwork(f,SAKARYA_FLEET_ZONES)), cr=compostDashboardReport(calculateCompostFacility({...sakaryaFacilityDefaults,conditionedWetMass:c}));
  assert.equal(fr.status,'ready');assert.equal(cr.status,'ready');if(fr.status==='ready')assert.equal(fr.metrics.serviceLoad,f);if(cr.status==='ready')assert.ok(cr.metrics.areaHa>0);
});
test('System: zero allocated compost and landfill remain valid while fleet serves generated waste',()=>{
  const {links,landfill,gas}=liveChain(scenario({recyclingFraction:1}));
  const c=resolveCompostFeedLoad('allocated','bad',links.compost);assert.equal(c,0);
  assert.equal(calculateCompostFacility({...sakaryaFacilityDefaults,conditionedWetMass:c}).totalWindrows,0);
  assert.ok(resolveFleetServiceLoad('generated','bad',links.fleet)>0);assert.equal(landfill.capacity.occupiedVolume,0);assert.equal(gas.gas.peak,null);assert.equal(gas.energy.totals.netElectricityMWh,0);
});
test('System: all four dashboard reports are fresh after reloading and old ones disappear after apply',()=>{
  const {w,links,landfill,gas}=liveChain(storeAndReload(sakaryaCityScenario()).loaded);
  let reports:DashboardReports={};
  for(const report of [fleetDashboardReport(compareFleetNetwork(links.fleet.totalWaste,SAKARYA_FLEET_ZONES)),compostDashboardReport(calculateCompostFacility({...sakaryaFacilityDefaults,conditionedWetMass:links.compost.compost})),landfillDashboardReport(landfill),gasDashboardReport(gas,landfill.capacity.capacityAdequate===true)])reports=publishDashboardReport(reports,w,report);
  const next=applyCityScenario(w,circular());
  for(const key of ['fleet','compost','landfill','gas'] as const){assert.equal(dashboardReport(reports,w,key)?.status,'ready');assert.equal(dashboardReport(reports,next,key),null);}
});
test('System: live generator settings affect live dashboard, not saved reference exports',()=>{
  const s=sakaryaCityScenario(),{w,gas}=liveChain(s), before=createEngineeringExport(s).metrics,d=sakaryaGasDefaults();
  const flare=calculateGasScenario({...d,waste:w.result.labInputs.gas.waste,energy:{...d.energy,installedCapacityKW:0}});
  const live=gasDashboardReport(flare,true);assert.equal(live.status,'ready');if(live.status==='ready')assert.equal(live.metrics.netElectricityMWh,0);
  assert.ok(gas.energy.totals.netElectricityMWh>0);assert.deepEqual(createEngineeringExport(s).metrics,before);
});
test('System: cover soil changes airspace, never deposited gas mass',()=>{
  const s=circular(),{w,landfill,gas}=liveChain(s), changed=calculateLandfillScenario({...sakaryaLandfillScenario(),projection:s.projection,coverFraction:.35});
  assert.ok(changed.capacity.occupiedVolume>landfill.capacity.occupiedVolume);
  assert.deepEqual(gasWasteSnapshot(changed)!.waste,w.result.labInputs.gas.waste);
  const next=calculateGasScenario({...sakaryaGasDefaults(),waste:gasWasteSnapshot(changed)!.waste});assert.deepEqual(next.rows,gas.rows);
});
test('System: capacity shortage survives snapshot, dashboard and export warnings',()=>{
  const s=scenario({recyclingFraction:0,compostFractionOfResidual:0}),{landfill,snapshot,gas}=liveChain(s),r=gasDashboardReport(gas,snapshot.capacityAdequate),out=createEngineeringExport(s);
  assert.equal(snapshot.capacityAdequate,false);assert.equal(landfill.capacity.capacityAdequate,false);assert.equal(r.status,'ready');if(r.status==='ready')assert.equal(r.metrics.plannedIntakeOnly,true);
  assert.ok(out.warnings.some(x=>x.includes('planned waste intake')));near(gas.gas.totalAcceptedMass,out.metrics.totalLandfill);
});
test('System: annual methane and climate balances hold after generator rerouting',()=>{
  const {gas}=liveChain(sakaryaCityScenario());for(const r of gas.rows){near(r.gas.methaneVolume,r.management.destroyedMethane+r.management.oxidizedMethane+r.management.emittedMethane);near(r.management.collectedMethane,r.management.energyFeedMethane+r.management.flareFeedMethane);near(r.climate.netClimateBenefitTCO2e,r.climate.baselineEmissionsTCO2e-r.climate.projectEmissionsTCO2e+r.climate.electricityAvoidedTCO2e+r.climate.heatAvoidedTCO2e);}
});
test('System: baseline and alternative loaded from storage match exported comparison cells',()=>{
  const {db,reloaded}=storeAndReload(sakaryaCityScenario());const next=writeScenarioLibrary(db,reloaded,saveCityScenario(reloaded.library,circular(),'saved-b','Circular',at));
  const a=loadSavedCityScenario(next.library,'saved-a'),b=loadSavedCityScenario(next.library,'saved-b'),comparison=compareCityScenarios(a,b),ea=createEngineeringExport(a),eb=createEngineeringExport(b);
  for(const r of comparison.rows){assert.equal(r.baseline,ea.metrics[r.key]);assert.equal(r.alternative,eb.metrics[r.key]);}
  near(comparison.rows.find(r=>r.key==='totalLandfill')!.relativePercent!,-65.71428571428571);
});
test('System: changed operating dates preserve individual exports but suppress incompatible cumulative comparisons',()=>{
  const a=sakaryaCityScenario(),b=scenario({startYear:2041,endYear:2070});b.designYear=2070;
  const r=compareCityScenarios(a,b), e=createEngineeringExport(b);assert.equal(r.sameOperatingBasis,false);assert.equal(r.rows.find(x=>x.key==='netElectricity')!.absolute,null);
  assert.equal(values(getTable(e,'Annual waste'),'Year')[0],2041);assert.equal(values(getTable(e,'Gas energy climate'),'Year').at(-1),2120);assert.ok(e.gasAvailable);
});
test('System: missing gas horizon is not exported as physical zero',()=>{
  const s=scenario({baseYear:9998,startYear:9998,endYear:9999});s.designYear=9999;
  const e=createEngineeringExport(storeAndReload(s).loaded);assert.equal(e.gasAvailable,false);assert.equal(e.metrics.peakGas,null);assert.equal(e.metrics.netElectricity,null);assert.equal(getTable(e,'Gas energy climate').rows.length,0);
  const t=getTable(e,'Summary'), i=t.rows.findIndex(r=>r[3]===COMPARISON_METRICS.find(x=>x.key==='peakGas')!.label);assert.ok(i>=0);assert.equal(t.rows[i][4],null);
  const files=zipMembers(encodeXlsx(e.tables));assert.ok(files.get('xl/worksheets/sheet1.xml')!.includes(`<c r="E${i+2}"/>`));
});
test('System: JSON, CSV and actual XLSX numeric annual landfill values match all 30 years',()=>{
  const s=storeAndReload(circular()).loaded,e=createEngineeringExport(s,'\u0130zmit, "Alternatif"'),t=getTable(e,'Annual waste'),csv=csvRows(encodeCsv(t)),decoded=JSON.parse(encodeEngineeringJson(e)) as typeof e;
  assert.deepEqual(decoded.tables,e.tables);assert.deepEqual(csv[0],t.headers);assert.equal(csv.length,t.rows.length+1);
  const xml=zipMembers(encodeXlsx(e.tables)).get('xl/worksheets/sheet3.xml')!;
  for(const name of ['Year','Final landfill (t/year)','Cumulative landfill (t)']){const i=t.headers.indexOf(name);for(let j=0;j<t.rows.length;j++){assert.equal(Number(csv[j+1][i]),t.rows[j][i]);assert.equal(xlsxNumber(xml,t,name,j),t.rows[j][i]);}}
  assert.equal(csv[1][1],e.label);
});
test('System: workbook airspace and gas totals agree with exported JSON across every year',()=>{
  const e=createEngineeringExport(scenario({compostRejectFraction:.1})), files=zipMembers(encodeXlsx(e.tables)), a=getTable(e,'Airspace'),g=getTable(e,'Gas energy climate');
  const ax=files.get('xl/worksheets/sheet4.xml')!,gx=files.get('xl/worksheets/sheet5.xml')!;
  near(xlsxNumber(ax,a,'Cumulative occupied (m3)',a.rows.length-1),e.metrics.occupiedAirspace);
  for(const name of ['Generated methane (m3/year)','Emitted methane (t/year)','Net electricity (MWh/year)','Net modeled climate benefit (tCO2e/year)']){
    const actual=g.rows.map((_,i)=>xlsxNumber(gx,g,name,i));assert.deepEqual(actual,numbers(g,name));
  }
});
test('System: exporting hostile label retains literal XLSX text and neutralizes CSV formulas',()=>{
  const e=createEngineeringExport(sakaryaCityScenario(),'=1+1'),t=getTable(e,'Annual waste'),rows=csvRows(encodeCsv(t)),xml=zipMembers(encodeXlsx(e.tables)).get('xl/worksheets/sheet3.xml')!;
  assert.equal(rows[1][1],"'=1+1");assert.ok(xml.includes('<c r="B2" t="inlineStr"><is><t xml:space="preserve">=1+1</t>'));assert.ok(!xml.includes('<f>'));
});
test('System: repeated comparison and export never change the workspace or library bytes',()=>{
  const w=connected(circular()),{db,reloaded}=storeAndReload(w.result.scenario),before=JSON.stringify(w),raw=db.getItem(SCENARIO_LIBRARY_KEY),s=loadSavedCityScenario(reloaded.library,'saved-a');
  const e=createEngineeringExport(s);compareCityScenarios(s,sakaryaCityScenario());encodeXlsx(e.tables);encodeCsv(getTable(e,'Annual waste'));encodeEngineeringJson(e);
  assert.equal(JSON.stringify(w),before);assert.equal(db.getItem(SCENARIO_LIBRARY_KEY),raw);assert.deepEqual(createEngineeringExport(s),e);
});
