import test from 'node:test';
import assert from 'node:assert/strict';
import {syntheticMrfSettings,replayMrfSettings,type MrfSettings,type MrfSettingsResult} from '../src/mrfSettings.ts';
import {replayMrfProject,type MrfProject} from '../src/mrfProject.ts';
import {editProjectDocument} from '../src/projectDocument.ts';
import {mrfInputRows,mrfResultRows,mrfReviewLabel,mrfReviewValue,mrfComparisonKey,type MrfReviewRow} from '../../../apps/web/src/mrfReview.ts';
import {mrfHtmlReport,mrfCsvReport} from '../../../apps/web/src/mrfReport.ts';
import {mrfText,type MrfLanguage} from '../../../apps/web/src/mrfCopy.ts';
// @ts-ignore The established canonical V7 fixture invokes real core engines.
import {mrfAnnualExample,mrfPricing,mrfMaximumExample} from '../../../tools/projects/mrf_vectors.mjs';

function calculated(settings=syntheticMrfSettings()):MrfSettingsResult{
 const replay=replayMrfSettings(settings);assert.equal(replay.status,'READY',JSON.stringify(replay.issues));assert.ok(replay.result);return replay.result;
}
function annual(){const document=mrfAnnualExample() as MrfProject;document.mrf.pricing=mrfPricing();return document;}
function projectResult(document:MrfProject):MrfSettingsResult{
 const replay=replayMrfProject(document);assert.equal(replay.status,'READY',JSON.stringify(replay.issues));assert.ok(replay.result);return replay.result;
}
function leaves(value:unknown,path=''):[string,unknown][]{
 if(value!==null&&typeof value==='object'){
  const entries=Object.entries(value);return entries.length?entries.flatMap(([key,item])=>leaves(item,path?path+'.'+key:key)):[[path,value]];
 }return [[path,value]];
}
function parseCsv(csv:string):string[][]{
 assert.ok(csv.startsWith('\ufeff'));const text=csv.slice(1),result:string[][]=[];let row:string[]=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
  else if(c===','&&!quoted){row.push(cell);cell='';}
  else if(c==='\r'&&text[i+1]==='\n'&&!quoted){row.push(cell);result.push(row);row=[];cell='';i++;}
  else cell+=c;
 }assert.equal(quoted,false);assert.equal(cell,'');assert.equal(row.length,0);return result;
}
const close=(a:number,b:number)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(b)),`${a} != ${b}`);
const row=(rows:MrfReviewRow[],path:string)=>{const result=rows.find(r=>r.path===path);assert.ok(result,path);return result;};

test('review preserves every real input and result leaf once, including complete optional sections',()=>{
 const document=annual(),result=projectResult(document);
 assert.deepEqual(mrfInputRows(document.mrf).map(r=>[r.path,r.value]),leaves(document.mrf));
 for(const group of ['process','revenue','landfill','source'] as const){
  const rows=mrfResultRows(result,group);assert.deepEqual(rows.map(r=>[r.path,r.value]),leaves(result[group],group));
  assert.equal(new Set(rows.map(r=>r.path)).size,rows.length);
  assert.ok(rows.filter(r=>typeof r.value==='number').every(r=>r.unit.length>0));
 }
});
test('actual empty arrays are [], distinct from absent optional scopes and from empty text',()=>{
 const settings=syntheticMrfSettings();settings.stages=[];settings.metadata.feed.note='';
 const rows=mrfInputRows(settings),empty=row(rows,'stages'),absent=row(rows,'pricing'),text=row(rows,'metadata.feed.note');
 assert.deepEqual(empty.value,[]);assert.equal(JSON.stringify(empty.value),'[]');assert.equal(mrfReviewValue('en',empty),'[]');
 assert.equal(absent.value,null);assert.equal(mrfReviewValue('en',absent),'—');assert.equal(text.value,'');
 const csv=parseCsv(mrfCsvReport(settings,calculated()));assert.deepEqual(csv.find(r=>r[0]==='input.stages'),['input.stages','[]','']);
 assert.equal(csv.find(r=>r[0]==='input.pricing')?.[1],'');
});
test('an empty object is not silently dropped from a data review',()=>{
 const settings=syntheticMrfSettings();(settings as unknown as Record<string,unknown>).extension={};
 const empty=row(mrfInputRows(settings),'extension');assert.deepEqual(empty.value,{});assert.equal(mrfReviewValue('en',empty),'{}');
});
test('finite unknown numeric dimensions, unsupported leaves, hidden fields and accessors cannot silently escape review',()=>{
 for(const bad of [NaN,Infinity,-Infinity,undefined,()=>1]){
  const settings=syntheticMrfSettings();(settings as unknown as Record<string,unknown>).periodDays=bad;assert.throws(()=>mrfInputRows(settings),RangeError);
 }
 const unknown=syntheticMrfSettings();(unknown as unknown as Record<string,unknown>).unreviewedQuantity=1;assert.throws(()=>mrfInputRows(unknown),RangeError);
 let called=false;const getter=syntheticMrfSettings();Object.defineProperty(getter,'periodDays',{enumerable:true,get(){called=true;return 1;}});
 assert.throws(()=>mrfInputRows(getter),RangeError);assert.equal(called,false);
 const hidden=syntheticMrfSettings();Object.defineProperty(hidden,'hidden',{value:'do not omit'});assert.throws(()=>mrfInputRows(hidden),RangeError);
 const sparse=syntheticMrfSettings();delete sparse.stages[0];assert.throws(()=>mrfInputRows(sparse),RangeError);
 const cycle=syntheticMrfSettings();(cycle as unknown as Record<string,unknown>).cycle=cycle;assert.throws(()=>mrfInputRows(cycle),RangeError);
});
test('annual and cumulative wet tonnes retain distinct time bases, including every terminal mass',()=>{
 const result=projectResult(annual()),rows=mrfResultRows(result,'landfill'),flow=result.landfill!;
 for(const key of ['annualGenerated','baselineRecycled','baselineCompostRetained','baselineLandfill','selectedInput','productOutput','rejectOutput','bypassOutput','otherOutput','landfillOutput','externalOutput','alternativeLandfill','municipalBalanceError','mrfBalanceError']){
  assert.equal(row(rows,'landfill.rows.0.'+key).unit,'t/year',key);
 }
 for(let i=0;i<flow.terminalKeys.length;i++)assert.equal(row(rows,'landfill.rows.0.terminalMasses.'+i).unit,'t/year');
 assert.equal(row(rows,'landfill.totals.generated').unit,'t');assert.equal(row(rows,'landfill.totals.alternativeLandfill').unit,'t');
 assert.equal(row(rows,'landfill.delta.landfillMass').unit,'t');assert.equal(row(rows,'landfill.baseline.capacity.rows.0.annualLandfill').unit,'t/year');
 assert.equal(row(rows,'landfill.baseline.capacity.rows.1.cumulativeMass').unit,'t');
 close(flow.rows[0].terminalMasses.reduce((sum,mass)=>sum+mass,0),flow.rows[0].selectedInput);
 close(flow.totals.generated,73000);close(flow.rows[0].annualGenerated,36500);
});
test('mass divided by density gives annual volume, while cumulative and design airspace remain volumes',()=>{
 const result=projectResult(annual()),rows=mrfResultRows(result,'landfill'),capacity=result.landfill!.baseline.capacity;
 close(capacity.rows[0].annualLandfill,16060);close(capacity.rows[0].compactedDensity,.8);
 close(capacity.rows[0].wasteVolume,20075);close(capacity.rows[0].coverVolume,4015);close(capacity.rows[0].occupiedVolume,24090);
 assert.equal(row(rows,'landfill.baseline.capacity.rows.0.compactedDensity').unit,'t/m³');
 for(const key of ['wasteVolume','coverVolume','occupiedVolume'])assert.equal(row(rows,'landfill.baseline.capacity.rows.0.'+key).unit,'m³/year');
 for(const key of ['cumulativeWasteVolume','cumulativeCoverVolume','cumulativeOccupiedVolume'])assert.equal(row(rows,'landfill.baseline.capacity.rows.1.'+key).unit,'m³');
 assert.equal(row(rows,'landfill.baseline.capacity.targetAirspace').unit,'m³');close(capacity.occupiedVolume,48180);
});
test('cover, support and reserve are dimensionless ratios; reserve may exceed one',()=>{
 const result=projectResult(annual()),rows=mrfResultRows(result,'landfill');
 for(const path of ['landfill.baseline.capacity.rows.0.coverFractionOfWasteVolume','landfill.baseline.capacity.rows.0.coverFractionOfOccupiedVolume','landfill.alternative.capacity.actualReserveFraction','landfill.alternative.plan.rows.0.reserveFraction'])assert.equal(row(rows,path).unit,'m³/m³',path);
 assert.ok(result.landfill!.alternative.capacity.actualReserveFraction!>1);
 assert.equal(row(rows,'landfill.baseline.geometry.supportAreaFraction').unit,'m²/m²');
 assert.equal(row(rows,'landfill.baseline.geometry.sideSlope').unit,'m/m');
 assert.equal(row(rows,'landfill.baseline.automatic.aspectRatio').unit,'m/m');
 assert.equal(row(rows,'landfill.baseline.automatic.achievedAspectRatio').unit,'m/m');
});
test('independent rectangular geometry, lift integration and phase footprints retain their real dimensions',()=>{
 const result=projectResult(annual()),rows=mrfResultRows(result,'landfill'),design=result.landfill!.baseline,g=design.geometry!;
 close(g.baseLength,100);close(g.baseWidth,80);close(g.height,10);close(g.baseArea,8000);close(g.grossVolume,80000);
 close(g.lateralArea,3600);close(g.exposedSurfaceArea,11600);close(g.slopeAngleDegrees,90);
 for(const key of ['baseLength','baseWidth','height','topLength','topWidth','slantHeight','setback'])assert.equal(row(rows,'landfill.baseline.geometry.'+key).unit,'m',key);
 for(const key of ['baseArea','topArea','midArea','lateralArea','exposedSurfaceArea','supportArea','totalSiteArea'])assert.equal(row(rows,'landfill.baseline.geometry.'+key).unit,'m²',key);
 assert.equal(row(rows,'landfill.baseline.geometry.grossVolume').unit,'m³');assert.equal(row(rows,'landfill.baseline.geometry.slopeAngleDegrees').unit,'°');
 close(design.lifts!.rows[0].volume,16000);assert.equal(row(rows,'landfill.baseline.lifts.rows.0.volume').unit,'m³');
 assert.equal(row(rows,'landfill.baseline.lifts.rows.0.lowerElevation').unit,'m');assert.equal(row(rows,'landfill.baseline.lifts.rows.0.thickness').unit,'m');
 assert.equal(row(rows,'landfill.baseline.lifts.rows.0.lowerArea').unit,'m²');assert.equal(row(rows,'landfill.baseline.lifts.count').unit,'count');
 assert.equal(row(rows,'landfill.baseline.lifts.rows.0.lift').unit,'count');
 close(design.plan!.rows[0].baseArea,4000);assert.equal(row(rows,'landfill.baseline.plan.rows.0.startX').unit,'m');
 assert.equal(row(rows,'landfill.baseline.plan.rows.0.phase').unit,'count');assert.equal(row(rows,'landfill.baseline.plan.rows.0.years').unit,'year');
 for(const path of ['landfill.baseline.plan.rows.0.margin','landfill.baseline.plan.totalMargin','landfill.baseline.capacity.occupiedAirspaceMargin','landfill.baseline.capacity.targetAirspaceMargin','landfill.baseline.automatic.targetMargin'])assert.equal(row(rows,path).unit,'m³');
});
test('automatic and zero-demand landfill branches have complete units without invented geometry',()=>{
 const document=annual(),engineering=document.material.transport.operations.engineering;engineering.landfill.sizingMode='automatic';engineering.landfill.geometry.baseLength=1;engineering.landfill.geometry.baseWidth=1;
 const sized=projectResult(document);assert.ok(mrfResultRows(sized,'landfill').filter(r=>typeof r.value==='number').every(r=>r.unit));
 engineering.project=editProjectDocument(engineering.project,{basePopulation:0});const zero=projectResult(document);
 assert.equal(zero.landfill!.alternative.geometry,null);assert.equal(row(mrfResultRows(zero,'landfill'),'landfill.alternative.geometry').value,null);
 assert.ok(mrfResultRows(zero,'landfill').filter(r=>typeof r.value==='number').every(r=>r.unit));
});
test('process period totals, source daily rates, hours and signed currency values keep distinct units',()=>{
 const result=projectResult(annual());
 assert.equal(row(mrfResultRows(result,'source'),'source.availableDailyWetMass').unit,'t/day');
 assert.equal(row(mrfResultRows(result,'source'),'source.periodDays').unit,'day');
 assert.equal(row(mrfResultRows(result,'process'),'process.totals.input.wetMass').unit,'tonnes/period');
 assert.equal(row(mrfResultRows(result,'process'),'process.stages.0.capacityTonnesPerHour').unit,'t/h');
 assert.equal(row(mrfResultRows(result,'process'),'process.stages.0.availableHours').unit,'h');
 assert.equal(row(mrfResultRows(result,'revenue'),'revenue.products.0.pricePerTonne').unit,'currency/t');
 assert.equal(row(mrfResultRows(result,'revenue'),'revenue.totals.potentialRevenue').unit,'currency/period');
});
test('reports retain all rows beyond the UI page size and exact binary64 decimal text',()=>{
 const document=annual(),result=projectResult(document),groups=['process','revenue','landfill','source'] as const;
 const expected=[...leaves(document.mrf,'input'),...groups.flatMap(g=>leaves(result[g],'result.'+g))];
 const html=mrfHtmlReport(document.mrf,result,'tr'),bodies=[...html.matchAll(/<tbody>(.*?)<\/tbody>/gs)].map(m=>m[1]);
 assert.equal(bodies.length,5);assert.equal(bodies.reduce((n,body)=>n+(body.match(/<tr>/g)??[]).length,0),expected.length);
 const csv=parseCsv(mrfCsvReport(document.mrf,result)),byPath=new Map(csv.slice(3).map(r=>[r[0],r]));
 for(const [path,value] of expected){const actual=byPath.get(path);assert.ok(actual,path);assert.equal(actual[1],value===null?'':typeof value==='object'?JSON.stringify(value):String(value),path);}
 assert.ok(expected.length>1000);assert.ok(html.includes(String(result.landfill!.rows[0].alternativeLandfill)));
 const exact=syntheticMrfSettings();exact.stages[0].products[0].allocations[0].fraction=.32999999999999996;
 assert.ok(mrfHtmlReport(exact,calculated(exact),'de').includes('0.32999999999999996'));
});
test('maximum bounded MRF output is exported in full independently of the portable archive limit',()=>{
 const document=mrfMaximumExample() as MrfProject,result=projectResult(document),csv=parseCsv(mrfCsvReport(document.mrf,result));
 assert.ok(csv.some(r=>r[0]==='result.process.stages.7.products.7.components.29.elementMasses.P'));
 assert.ok(csv.some(r=>r[0]==='result.process.terminalStreams.80.components.29.remainingDryMass'));
 assert.equal(result.process.terminalStreams.length,81);
});
test('HTML export denies active resources and escapes labels, source text and custom identifiers',()=>{
 const settings=syntheticMrfSettings(),id='<img src=x onerror="bad()"> & \'quoted\'';assert.equal(settings.source.kind,'manual');
 if(settings.source.kind==='manual')settings.source.components[0].id=id;
 for(const stage of settings.stages){for(const p of stage.products){p.targetComponentIds=p.targetComponentIds.map(v=>v==='Fibre'?id:v);p.allocations[0].componentId=id;}stage.otherOutflow.allocations[0].componentId=id;}
 settings.metadata.feed.citation='<script>alert("x")</script>';settings.metadata.feed.note='<svg onload="bad()">text</svg>';
 const result=calculated(settings),html=mrfHtmlReport(settings,result,'en');
 assert.match(html,/default-src 'none'/);assert.match(html,/base-uri 'none'/);assert.match(html,/form-action 'none'/);
 assert.doesNotMatch(html,/<(script|img|svg|iframe|link|form|base)\b/i);assert.ok(html.includes('&lt;img'));assert.ok(html.includes('&lt;script&gt;'));
 assert.ok(html.includes('&quot;'));assert.ok(html.includes('&#39;'));assert.ok(html.includes('&amp;'));assert.match(html,/@media print/);
});
for(const prefix of ['=','+','-','@','\t','\r','\n','  =','\ufeff+'])test('CSV neutralizes literal spreadsheet text prefix '+JSON.stringify(prefix),()=>{
 const settings=syntheticMrfSettings();settings.metadata.feed.note=prefix+'SUM(1,2)';
 const cells=parseCsv(mrfCsvReport(settings,calculated(settings)));assert.equal(cells.find(r=>r[0]==='input.metadata.feed.note')?.[1],"'"+settings.metadata.feed.note);
});
test('CSV quotes multiline text and preserves actual signed numbers as numeric cells',()=>{
 const settings=syntheticMrfSettings();settings.pricing=mrfPricing();settings.pricing!.products[0].pricePerTonne=-10;
 settings.metadata.feed.note='Literal comma, quote " and\nsecond line';const result=calculated(settings),cells=parseCsv(mrfCsvReport(settings,result));
 assert.equal(cells.find(r=>r[0]==='input.metadata.feed.note')?.[1],settings.metadata.feed.note);
 assert.equal(cells.find(r=>r[0]==='input.pricing.products.0.pricePerTonne')?.[1],'-10');
 assert.equal(cells.find(r=>r[0]==='result.revenue.products.0.potentialRevenue')?.[1],String(result.revenue!.products[0].potentialRevenue));
});
for(const language of ['en','tr','de'] as const)test('localized review preserves literal price/source/unit metadata: '+language,()=>{
 const settings=syntheticMrfSettings();settings.pricing=mrfPricing();settings.metadata.feed.location='source';settings.metadata.feed.citation='manual';
 settings.metadata.feed.periodOfRecord='year';settings.metadata.feed.retrievedAt='process';settings.metadata.feed.note='yes';
 const result=calculated(settings),inputs=mrfInputRows(settings);
 for(const key of ['location','citation','periodOfRecord','retrievedAt','note']){const r=row(inputs,'metadata.feed.'+key);assert.equal(mrfReviewValue(language,r),r.value);}
 for(const group of ['revenue','source','process'] as const)for(const r of mrfResultRows(result,group))if(/(?:currency|priceDate|sourceUnit|processUnit|massUnit|\.unit)$/.test(r.path))assert.equal(mrfReviewValue(language,r),r.value);
 const annualResult=projectResult(annual()),applied=row(mrfResultRows(annualResult,'landfill'),'landfill.rows.0.applied');
 assert.ok(mrfReviewLabel(language,applied).endsWith(mrfText(language,'appliedYear')));
});
test('unsupported and attribute-injection HTML locales fail before document generation',()=>{
 const settings=syntheticMrfSettings();for(const language of ['xx','en" onload="bad()','<script>'] as unknown as MrfLanguage[])assert.throws(()=>mrfHtmlReport(settings,calculated(settings),language),RangeError);
});
test('capacity, allocation and explicit price sensitivity remain comparable on unchanged feed and calendar',()=>{
 const settings=syntheticMrfSettings();settings.pricing=mrfPricing();const baseline=mrfComparisonKey(settings,calculated(settings));
 for(const change of [(s:MrfSettings)=>{s.stages[0].capacityTonnesPerHour=5;},(s:MrfSettings)=>{s.stages[0].products[0].allocations[0].fraction=.6;},(s:MrfSettings)=>{s.pricing!.products[0].pricePerTonne=-5;s.pricing!.products[0].marketedFraction=.5;},(s:MrfSettings)=>{s.metadata.feed.note='Clarified description';}]){
  const other=structuredClone(settings);change(other);assert.equal(mrfComparisonKey(other,calculated(other)),baseline);
 }
});
test('fresh feed quantity, water/dry composition and observed source identity are incompatible',()=>{
 const settings=syntheticMrfSettings(),key=mrfComparisonKey(settings,calculated(settings));
 const changed=structuredClone(settings);assert.equal(changed.source.kind,'manual');if(changed.source.kind==='manual'){
  const c=changed.source.components[0];c.wetMass!+=1;c.waterMass!+=1;
 }assert.notEqual(mrfComparisonKey(changed,calculated(changed)),key);
 for(const field of ['citation','location','periodOfRecord','retrievedAt'] as const){const other=structuredClone(settings);other.metadata.feed[field]+=' other';assert.notEqual(mrfComparisonKey(other,calculated(other)),key);}
 const sameMass=structuredClone(settings);if(sameMass.source.kind==='manual'){const c=sameMass.source.components[0];c.waterMass!+=1;c.dryMass!-=1;c.uncharacterizedDryMass!-=1;c.remainingDryMass!-=1;}
 assert.notEqual(mrfComparisonKey(sameMass,calculated(sameMass)),key);
});
test('time, source, output targets, currency and price date must match comparison bases',()=>{
 const settings=syntheticMrfSettings();settings.pricing=mrfPricing();const baseline=mrfComparisonKey(settings,calculated(settings));
 for(const change of [(s:MrfSettings)=>{s.periodDays=2;},(s:MrfSettings)=>{s.stages[0].products[0].targetComponentIds=['Organics'];},(s:MrfSettings)=>{s.pricing!.currency='EUR';},(s:MrfSettings)=>{s.pricing!.priceDate='2026-01-02';},(s:MrfSettings)=>{s.pricing=null;}]){
  const other=structuredClone(settings);change(other);assert.notEqual(mrfComparisonKey(other,calculated(other)),baseline);
 }
 const result=calculated(settings);result.source.sourceUnit='t/day';assert.notEqual(mrfComparisonKey(settings,result),baseline);
});
test('actual annual calendar, represented days, application mask and routes are compared explicitly',()=>{
 const document=annual(),result=projectResult(document),key=mrfComparisonKey(document.mrf,result);
 for(const change of [(r:MrfSettingsResult)=>{r.landfill!.rows[0].year--;},(r:MrfSettingsResult)=>{r.landfill!.rows[0].representedDays=366;},(r:MrfSettingsResult)=>{r.landfill!.rows[0].applied=false;},(r:MrfSettingsResult)=>{r.landfill!.rows.push({...r.landfill!.rows[1],year:2028});}]){
  const changed=structuredClone(result);change(changed);assert.notEqual(mrfComparisonKey(document.mrf,changed),key);
 }
 const changed=structuredClone(document.mrf);changed.landfill!.routes[0].destination='landfill';assert.notEqual(mrfComparisonKey(changed,result),key);
});
