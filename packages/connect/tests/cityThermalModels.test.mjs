/** Independent city mass oracle and same facade tests for source and installed package. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import Ajv2020 from 'ajv/dist/2020.js';
const {executeTool,listTools}=await import(process.env.OE_CONNECT_PACKAGE_ROOT?pathToFileURL(join(process.env.OE_CONNECT_PACKAGE_ROOT,'dist/facade.mjs')).href:new URL('../src/facade.mjs',import.meta.url).href);
const read=p=>JSON.parse(readFileSync(new URL('../../../'+p,import.meta.url),'utf8'));
const vectors=read('docs/models/thermal-reference-vectors.json').vectors;
const tool='screen_city_thermal_alternative';
const schema=new Ajv2020({strict:true,allErrors:true,allowUnionTypes:true}).compile(listTools().find(t=>t.name===tool).outputSchema);
const close=(a,b)=>assert.ok(Math.abs(a-b)<=1e-7+1e-10*Math.abs(b),`${a} != ${b}`);
function city(){const p=read('data/projects/synthetic-medium.json');for(const [k,v] of Object.entries({baseYear:2030,startYear:2030,endYear:2034,designYear:2030,basePopulation:10000,baseWasteRate:1,annualPopulationGrowth:0,annualWasteRateGrowth:0,recyclingFraction:.2,compostFractionOfResidual:.5,compostRejectFraction:.25,daysInYear:365}))p.parameters[k].value=v;return p;}
async function args(vector=vectors[0],p=city()){
 const r=await executeTool('calculate_'+vector.operation,vector.input);assert.equal(r.status,'READY',JSON.stringify(r.issues));
 const destinations={bypass:'disposal',...Object.fromEntries(Object.keys(r.data.values.products).map(k=>[k,'terminal-'+k]))};
 return {project:p,alternative:{recordText:r.data.recordText,destinations,residualDestination:'disposal',terminalDispositions:[...new Set(Object.values(destinations))].map(id=>({id,disposition:id==='disposal'?'DISPOSAL':'OTHER_BOUNDARY'}))}};
}
async function call(a){const before=JSON.stringify(a);const r=await executeTool(tool,a);assert.equal(JSON.stringify(a),before);assert.ok(schema(r),JSON.stringify(schema.errors));assert.match(r.model.fingerprint,/^sha256:[0-9a-f]{64}$/);return r;}
const numericPaths=(value,path='values')=>typeof value==='number'?[path]:Array.isArray(value)?value.flatMap(v=>numericPaths(v,path+'[]')):value&&typeof value==='object'?Object.entries(value).flatMap(([k,v])=>numericPaths(v,path+'.'+k)):[];
async function ready(a){const r=await call(a);assert.equal(r.status,'READY',JSON.stringify(r.issues));for(const k of numericPaths(r.data.values))assert.ok(Object.hasOwn(r.data.units,k),'Missing unit: '+k);return r.data;}
async function rejected(a,code){const r=await call(a);assert.ok(['MISSING_INPUT','INVALID'].includes(r.status),JSON.stringify(r));if(code)assert.equal(r.issues[0].code,code);assert.ok(r.data===null||!Object.hasOwn(r.data,'values'));}

test('independent baseline: 10000 generated, 2000 recycled, 3000 compost-retained, 5000 disposal kg/day',async()=>{const d=await ready({project:city(),alternative:null});assert.deepEqual(d.values.baseline,{generatedKgPerDay:10000,recycledKgPerDay:2000,compostRetainedKgPerDay:3000,landfillKgPerDay:5000});assert.equal(d.values.alternative,null);assert.equal(d.values.basis.designYear,2030);});
test('independent pyrolysis capacity limit: 400 processed, 600 bypass, 4000 unallocated; disposal 4600',async()=>{const a=await args(),d=await ready(a),v=d.values.alternative;assert.equal(v.requestedKgPerDay,1000);assert.equal(v.processedKgPerDay,400);assert.equal(v.bypassKgPerDay,600);assert.equal(v.unallocatedKgPerDay,4000);close(v.declaredDisposalKgPerDay,4600);close(v.otherBoundaryKgPerDay,400);close(v.baselineMinusDeclaredDisposalKgPerDay,400);assert.equal(v.externalAgentKgPerDay,0);assert.equal(v.unresolvedKgPerDay,0);assert.equal(v.authenticity,'NOT_ESTABLISHED');assert.deepEqual(v.network.nodes.filter(n=>n.kind==='source').map(n=>[n.id,n.externalKgPerDay]),[['city-residual',5000]]);assert.equal(v.thermalRecordSha256,'sha256:'+createHash('sha256').update(a.alternative.recordText).digest('hex'));});
for(const vector of vectors)test('all prior thermal vectors preserve single source, declared agent and exact routing: '+vector.id,async()=>{const a=await args(vector),d=await ready(a),v=d.values.alternative;close(v.requestedKgPerDay+v.unallocatedKgPerDay,5000);close(v.processedKgPerDay+v.bypassKgPerDay,v.requestedKgPerDay);close(v.ledger.externalKgPerDay,5000+v.externalAgentKgPerDay);close(v.ledger.terminalKgPerDay,5000+v.externalAgentKgPerDay);close(v.declaredDisposalKgPerDay+v.otherBoundaryKgPerDay+v.unresolvedKgPerDay,v.ledger.terminalKgPerDay);assert.equal(v.network.nodes.filter(n=>n.kind==='source').length,1);const verified=await executeTool('validate_facility_network',{network:v.network});assert.equal(verified.status,'READY');assert.deepEqual(verified.data.values,v.ledger);});
test('steam is explicit added mass: all terminals disposal gives 5018.016 kg/day, not recovery credit',async()=>{const a=await args(vectors.find(v=>v.id==='gasification-one-kmol-steam'));for(const row of a.alternative.terminalDispositions)row.disposition='DISPOSAL';const v=(await ready(a)).values.alternative;close(v.externalAgentKgPerDay,18.016);close(v.declaredDisposalKgPerDay,5018.016);close(v.baselineMinusDeclaredDisposalKgPerDay,-18.016);});
test('merged explicit destinations are counted once, including unallocated and bypass',async()=>{const a=await args();for(const k of Object.keys(a.alternative.destinations))a.alternative.destinations[k]='same';a.alternative.residualDestination='same';a.alternative.terminalDispositions=[{id:'same',disposition:'DISPOSAL'}];const v=(await ready(a)).values.alternative;close(v.declaredDisposalKgPerDay,5000);assert.equal(v.terminalDispositions.length,1);close(v.baselineMinusDeclaredDisposalKgPerDay,0);});
test('positive unresolved terminal suppresses difference even when other sinks are classified',async()=>{const a=await args();a.alternative.terminalDispositions.find(x=>x.id==='terminal-char').disposition='UNRESOLVED';const v=(await ready(a)).values.alternative;close(v.unresolvedKgPerDay,114.4);assert.equal(v.baselineMinusDeclaredDisposalKgPerDay,null);});
test('zero unresolved flow remains explicit without suppressing a known zero difference',async()=>{const a=await args(vectors.find(v=>v.id==='pyrolysis-idle'));a.alternative.terminalDispositions.find(x=>x.id==='terminal-char').disposition='UNRESOLVED';const v=(await ready(a)).values.alternative;assert.equal(v.unresolvedKgPerDay,0);close(v.baselineMinusDeclaredDisposalKgPerDay,0);});
test('separate explicit unallocated destination is present even for exactly zero remainder',async()=>{const p=city();p.parameters.basePopulation.value=2000;const a=await args(vectors[0],p);a.alternative.residualDestination='remaining';a.alternative.terminalDispositions.push({id:'remaining',disposition:'UNRESOLVED'});const v=(await ready(a)).values.alternative;assert.equal(v.unallocatedKgPerDay,0);assert.equal(v.terminalDispositions.find(t=>t.id==='remaining').kgPerDay,0);close(v.baselineMinusDeclaredDisposalKgPerDay,400);});
test('zero municipal mass accepts only zero feed',async()=>{const p=city();p.parameters.recyclingFraction.value=1;const zero=await args(vectors.find(v=>v.id==='gasification-idle'),p);const v=(await ready(zero)).values.alternative;assert.equal(v.ledger.terminalKgPerDay,0);assert.equal(v.baselineMinusDeclaredDisposalKgPerDay,0);await rejected(await args(vectors[0],p),'CITY_RESIDUAL_EXCEEDED');});
test('strict over-allocation rejection (no silently truncated detached record)',async()=>{const p=city();p.parameters.basePopulation.value=1999.9999999;await rejected(await args(vectors[0],p),'CITY_RESIDUAL_EXCEEDED');});
test('basis is recomputed from changed design year, revision and represented days',async()=>{const p=city();p.parameters.annualPopulationGrowth.value=.1;p.parameters.designYear.value=2031;p.parameters.daysInYear.value=366;p.revision=2;const d=await ready({project:p,alternative:null});close(d.values.baseline.landfillKgPerDay,5500);assert.equal(d.values.basis.projectRevision,2);assert.equal(d.values.basis.designYear,2031);assert.equal(d.values.basis.representedDays,366);assert.notEqual(d.values.basis.projectSha256,(await ready({project:city(),alternative:null})).values.basis.projectSha256);});
test('missing project parameter returns MISSING_INPUT without a computed value',async()=>{const p=city();p.parameters.baseWasteRate={value:null,source:'missing',sourceId:null};const r=await call({project:p,alternative:null});assert.equal(r.status,'MISSING_INPUT');assert.ok(!Object.hasOwn(r.data,'values'));assert.ok(r.issues.some(i=>i.path==='baseWasteRate'&&i.code==='MISSING'));});
test('invalid year ordering returns no partial output',async()=>{const p=city();p.parameters.designYear.value=2035;await rejected({project:p,alternative:null});});
for(const [name,mutate] of [
 ['tampered result',a=>{const r=JSON.parse(a.alternative.recordText);r.result.mass.productKgPerDay+=1;a.alternative.recordText=JSON.stringify(r);}],
 ['missing product destination',a=>delete a.alternative.destinations.char],
 ['missing zero or nonzero terminal disposition',a=>a.alternative.terminalDispositions.pop()],
 ['duplicate terminal disposition',a=>a.alternative.terminalDispositions.push({...a.alternative.terminalDispositions[0]})],
 ['extra nonexistent terminal disposition',a=>a.alternative.terminalDispositions.push({id:'unknown',disposition:'DISPOSAL'})],
 ['reserved residual ID',a=>a.alternative.residualDestination='city-residual'],
 ['reserved product ID',a=>a.alternative.destinations.char='city-residual'],
 ['newline in destination',a=>a.alternative.residualDestination='store\n'],
 ['unknown fate label',a=>a.alternative.terminalDispositions[0].disposition='RECOVERED'],
 ['extra city allocation field',a=>a.alternative.claimedRecovery=1],
 ['V2 wrapper must not drop connected models',a=>a.project.schemaVersion=2],
 ['source reference mismatch',a=>a.project.parameters.basePopulation.sourceId='other'],
 ['unverified city model identity',a=>a.project.model.fingerprint='sha256:'+'0'.repeat(64)],
])test('reject '+name,async()=>{const a=await args();mutate(a);await rejected(a);});
test('alternative must be explicitly null or complete; no default action',async()=>{await rejected({project:city()});await rejected({});});
test('same declared basis deterministic, locales retain number and provenance identity',async()=>{const a=await args();const results=await Promise.all(['en','tr','de'].map(locale=>call({...a,locale})));for(const r of results){assert.equal(r.status,'READY');assert.deepEqual(r.data.values,results[0].data.values);assert.equal(r.provenance.verification,'USER_SUPPLIED_UNVERIFIED');}});
test('strict output schema refuses changed units, missing comparison basis or nondeclared disposition',async()=>{const r=await call(await args());for(const mutate of [x=>x.data.units['values.baseline.landfillKgPerDay']='t/year',x=>delete x.data.values.basis,x=>x.data.values.alternative.terminalDispositions[0].disposition='RECOVERED']){const b=structuredClone(r);mutate(b);assert.equal(schema(b),false);}});
