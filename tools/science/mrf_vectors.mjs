/** Evaluate actual TypeScript source or installed SDK; no replacement solver. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

if(process.argv.length>3)throw new Error('Usage: node mrf_vectors.mjs [CORE_ENTRY]');
const entry=process.argv[2]?pathToFileURL(resolve(process.argv[2])):new URL('../../packages/core/src/mrf.ts',import.meta.url);
const core=await import(entry.href),functions={process:core.calculateMrf,revenue:core.estimateMrfRevenue};
const reference=JSON.parse(readFileSync(new URL('../../docs/models/mrf-reference-vectors.json',import.meta.url),'utf8'));
const clone=value=>structuredClone(value),base=()=>clone(reference.vectors[0].input),revenue=()=>clone(reference.vectors.find(v=>v.operation==='revenue').input);
const valid=reference.vectors.map(v=>({id:v.id,operation:v.operation,input:clone(v.input),expected:v.expected}));
function component(index,variant){
  const wet=(index+1)*(variant+1)*12.5,water=wet*((index+variant)%5)/8,dry=wet-water;
  return {id:`component ${index}`,wetMass:wet,waterMass:water,dryMass:dry,
    elementMasses:{C:dry/4,H:dry/16,O:dry/4,N:dry/16,S:dry/16,P:dry/16},
    uncharacterizedDryMass:dry/4,biodegradableDryMass:dry*.375,remainingDryMass:dry*.625};
}
for(let variant=0;variant<24;variant++){
  const count=variant===23?30:variant%5+1,stageCount=variant===23?8:variant%3+1,productCount=variant===23?8:variant%2+1;
  const input={periodDays:variant===23?366:variant%7+1,components:Array.from({length:count},(_,i)=>component(i,variant)),stages:[]};
  input.stages=Array.from({length:stageCount},(_,s)=>({id:`stage ${s}`,capacityTonnesPerHour:variant===0?0:(variant+1)*(s+1)*3.125,
    operatingHours:input.periodDays*8,availabilityFraction:(variant%4+1)/4,
    products:Array.from({length:productCount},(_,p)=>({id:`product ${s}/${p}`,targetComponentIds:[input.components[p%count].id],
      allocations:input.components.map((row,i)=>({componentId:row.id,fraction:((i+p+s)%3+1)/64}))})),
    otherOutflow:{id:'named other',allocations:input.components.map((row,i)=>({componentId:row.id,fraction:(i%3)/8}))}}));
  valid.push({id:`serial-bounded-${variant}`,operation:'process',input});
  valid.push({id:`market-bounded-${variant}`,operation:'revenue',input:{process:clone(input),pricing:{currency:'EUR',priceDate:'2000-02-29',
    source:{kind:'ASSUMPTION',citation:'Deterministic verification inputs; no market quote.'},
    products:input.stages.flatMap(s=>s.products).map((p,i)=>({productId:p.id,marketedFraction:(i%5)/4,pricePerTonne:(i%3-1)*7.5}))}}});
}
for(const factor of [1e-200,1e200]){
  const input=base();for(const row of input.components){
    for(const key of Object.keys(row))if(key!=='id'&&key!=='elementMasses')row[key]*=factor;
    for(const key of Object.keys(row.elementMasses))row.elementMasses[key]*=factor;
  }input.stages[0].capacityTonnesPerHour*=factor;
  valid.push({id:`finite-scale-${factor}`,operation:'process',input});
}
for(const label of ['\ufeff Custom material ', '__proto__', '😀'.repeat(80), '\ud800']){
  const input=base(),old=input.components[0].id;input.components[0].id=label;
  for(const stage of input.stages){stage.id=label;stage.products[0].id=label;
    stage.products[0].targetComponentIds=[label];
    for(const a of [...stage.products[0].allocations,...stage.otherOutflow.allocations])if(a.componentId===old)a.componentId=label;
  }
  valid.push({id:`literal-label-${valid.length}`,operation:'process',input});
}

const invalid=[];
function bad(id,operation,mutate){const input=operation==='process'?base():revenue();mutate(input);invalid.push({id,operation,input});}
for(const [id,mutate] of [
  ['missing-mass',v=>{delete v.components[0].waterMass;}],['null-mass',v=>{v.components[0].waterMass=null;}],
  ['boolean-mass',v=>{v.components[0].waterMass=true;}],['string-mass',v=>{v.components[0].waterMass='12';}],
  ['negative-mass',v=>{v.components[0].wetMass=-1;}],['bad-water-dry',v=>{v.components[0].waterMass=13;}],
  ['bad-element-dry',v=>{v.components[0].elementMasses.P=1;}],['bad-biodegradable-dry',v=>{v.components[0].remainingDryMass=13;}],
  ['extra-ash',v=>{v.components[0].elementMasses.ash=0;}],['missing-phosphorus',v=>{delete v.components[0].elementMasses.P;}],
  ['empty-components',v=>{v.components=[];}],['empty-stages',v=>{v.stages=[];}],['too-many-components',v=>{v.components=Array.from({length:31},()=>v.components[0]);}],
  ['too-many-stages',v=>{v.stages=Array.from({length:9},()=>v.stages[0]);}],['empty-products',v=>{v.stages[0].products=[];}],
  ['too-many-products',v=>{v.stages[0].products=Array.from({length:9},()=>v.stages[0].products[0]);}],
  ['empty-targets',v=>{v.stages[0].products[0].targetComponentIds=[];}],['unknown-target',v=>{v.stages[0].products[0].targetComponentIds=['missing'];}],
  ['duplicate-target',v=>{v.stages[0].products[0].targetComponentIds=['Kağıt','Kağıt'];}],['duplicate-component',v=>{v.components[1].id=v.components[0].id;}],
  ['duplicate-stage',v=>{v.stages.push(clone(v.stages[0]));}],['duplicate-product',v=>{const s=clone(v.stages[0]);s.id='second';v.stages.push(s);}],
  ['missing-allocation',v=>{v.stages[0].products[0].allocations.pop();}],['reordered-allocation',v=>{v.stages[0].products[0].allocations.reverse();}],
  ['negative-routing',v=>{v.stages[0].products[0].allocations[0].fraction=-.1;}],['routing-over-one',v=>{v.stages[0].otherOutflow.allocations[0].fraction=.5;}],
  ['zero-period',v=>{v.periodDays=0;}],['too-long-period',v=>{v.periodDays=367;}],['calendar-hours',v=>{v.stages[0].operatingHours=24.1;}],
  ['negative-capacity',v=>{v.stages[0].capacityTonnesPerHour=-1;}],['bad-availability',v=>{v.stages[0].availabilityFraction=1.01;}],
  ['blank-name',v=>{v.components[0].id=' \ufeff ';}],['control-name',v=>{v.components[0].id='A\nB';}],['name-length',v=>{v.components[0].id='😀'.repeat(81);}],
  ['fake-time-unit',v=>{v.unit='tonnes/day';}],['unsupported-recirculation',v=>{v.recirculation={from:'stage',to:'stage'};}],
  ['capacity-overflow',v=>{v.stages[0].capacityTonnesPerHour=1e308;}],
  ['capacity-underflow',v=>{v.stages[0].capacityTonnesPerHour=Number.MIN_VALUE;v.stages[0].availabilityFraction=Number.MIN_VALUE;}],
])bad(id,'process',mutate);
for(const [id,mutate] of [
  ['missing-price',v=>{delete v.pricing.products[0].pricePerTonne;}],['missing-product-price',v=>{v.pricing.products.pop();}],
  ['reordered-price',v=>{v.pricing.products.reverse();}],['bad-currency',v=>{v.pricing.currency='try';}],
  ['blank-price-source',v=>{v.pricing.source.citation=' ';}],['automatic-price-source',v=>{v.pricing.source.kind='AUTOMATIC';}],
  ['invalid-leap-date',v=>{v.pricing.priceDate='2100-02-29';}],['year-zero',v=>{v.pricing.priceDate='0000-01-01';}],
  ['bad-marketed-fraction',v=>{v.pricing.products[0].marketedFraction=1.01;}],['null-price',v=>{v.pricing.products[0].pricePerTonne=null;}],
  ['revenue-overflow',v=>{v.pricing.products[0].pricePerTonne=1e308;}],['missing-process',v=>{delete v.process;}],
])bad(id,'revenue',mutate);

function finite(value){if(value===undefined)throw new Error('Undefined result');if(typeof value==='number')assert.ok(Number.isFinite(value));
  else if(value&&typeof value==='object')Object.values(value).forEach(finite);}
const records=valid.map(v=>{
  const before=clone(v.input),result=functions[v.operation](v.input);finite(result);assert.deepEqual(v.input,before);
  for(const [key,expected] of Object.entries(v.expected??{})){
    const actual=key.split('.').reduce((value,part)=>value[part],result);
    if(typeof expected==='number')assert.ok(Math.abs(actual-expected)<=1e-11*Math.max(1,Math.abs(expected)),v.id+':'+key);
    else assert.equal(actual,expected,v.id+':'+key);
  }
  return {...v,result};
});
for(const vector of invalid)assert.throws(()=>functions[vector.operation](vector.input),RangeError,vector.id);
process.stdout.write(JSON.stringify({schemaVersion:'openenviro-mrf-parity-v1',coreEntry:entry.href,
  independentHandCalculatedVectors:reference.vectors.length,valid:records,invalid})+'\n');
