import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {calculateMrf,estimateMrfRevenue,MRF_LIMITS,MRF_ELEMENTS,MRF_MODEL_ID,MRF_MODEL_VERSION,
  MRF_MODEL_FINGERPRINT,MRF_MODEL_SOURCES,type MrfInput,type MrfRevenueInput,type MrfAmounts,type MrfComponent} from '../src/mrf.ts';

type Vector={id:string;operation:'process'|'revenue';input:unknown;expected:Record<string,unknown>};
const vectors=(JSON.parse(readFileSync(new URL('../../../docs/models/mrf-reference-vectors.json',import.meta.url),'utf8')) as {vectors:Vector[]}).vectors;
const clone=<T>(value:T):T=>structuredClone(value);
const base=():MrfInput=>clone(vectors[0].input) as MrfInput;
const revenue=():MrfRevenueInput=>clone(vectors.find(v=>v.operation==='revenue')!.input) as MrfRevenueInput;
const run=(operation:Vector['operation'],input:unknown)=>operation==='process'?calculateMrf(input as MrfInput):estimateMrfRevenue(input as MrfRevenueInput);
function close(actual:number,expected:number,tolerance=1e-11) {
  assert.ok(Number.isFinite(actual));
  assert.ok(Math.abs(actual-expected)<=tolerance*Math.max(Math.abs(expected),1),`Expected ${expected}; observed ${actual}`);
}
function path(value:unknown,key:string):unknown {return key.split('.').reduce((current,part)=>(current as Record<string,unknown>)[part],value);}
function finiteTree(value:unknown):void {
  if(typeof value==='number')assert.ok(Number.isFinite(value));
  else if(value&&typeof value==='object')Object.values(value).forEach(finiteTree);
}
function amounts(value:MrfAmounts):number[]{return [value.wetMass,value.waterMass,value.dryMass,...MRF_ELEMENTS.map(k=>value.elementMasses[k]),value.uncharacterizedDryMass,value.biodegradableDryMass,value.remainingDryMass];}
function scaled(component:MrfComponent,factor:number):MrfComponent {
  return {...component,wetMass:component.wetMass*factor,waterMass:component.waterMass*factor,dryMass:component.dryMass*factor,
    elementMasses:Object.fromEntries(MRF_ELEMENTS.map(k=>[k,component.elementMasses[k]*factor])) as MrfComponent['elementMasses'],
    uncharacterizedDryMass:component.uncharacterizedDryMass*factor,biodegradableDryMass:component.biodegradableDryMass*factor,remainingDryMass:component.remainingDryMass*factor};
}

test('MRF identity pins the exact canonical source, independently of old model identities',()=>{
  assert.equal(MRF_MODEL_ID,'conceptual-serial-mrf-v1');assert.equal(MRF_MODEL_VERSION,'1.0.0');
  const pins=Object.fromEntries(Object.keys(MRF_MODEL_SOURCES).sort().map(key=>[key,createHash('sha256').update(readFileSync(new URL('../../../'+key,import.meta.url),'utf8').replace(/\r\n/g,'\n')).digest('hex')]));
  assert.deepEqual(pins,MRF_MODEL_SOURCES);assert.equal(MRF_MODEL_FINGERPRINT,'sha256:'+createHash('sha256').update(JSON.stringify(pins)).digest('hex'));
});
for(const vector of vectors)test(`independent MRF reference: ${vector.id}`,()=>{
  const before=clone(vector.input),result=run(vector.operation,vector.input);
  for(const [key,expected] of Object.entries(vector.expected)){
    const actual=path(result,key);if(typeof expected==='number')close(actual as number,expected);else assert.equal(actual,expected,key);
  }
  finiteTree(result);assert.deepEqual(vector.input,before);
});
test('every wet, water, dry, element, unknown and biodegradability ledger closes by component and facility',()=>{
  const input=clone(vectors[1].input) as MrfInput,result=calculateMrf(input);
  for(const [i,component] of input.components.entries()){
    const expected=amounts(component),outputs=result.terminalStreams.map(row=>amounts(row.components[i]));
    expected.forEach((value,index)=>close(outputs.reduce((sum,row)=>sum+row[index],0),value));
    amounts(result.componentBalanceErrors[i]).forEach(value=>close(value,0));
  }
  for(const stage of result.stages){
    amounts(stage.balanceErrors).forEach(value=>close(value,0));
    stage.componentBalanceErrors.flatMap(amounts).forEach(value=>close(value,0));
    close(stage.feedTotals.wetMass,stage.processedTotals.wetMass+stage.capacityBypass.totals.wetMass);
  }
  close(result.totals.input.dryMass,84);close(result.totals.input.uncharacterizedDryMass,8);
  close(result.totals.input.biodegradableDryMass+result.totals.input.remainingDryMass,84);
  assert.ok(!Object.hasOwn(result.totals.input,'ashMass'));
});
test('capacity bypass is terminal and cannot reappear at a later stage',()=>{
  const input=clone(vectors[1].input) as MrfInput;input.stages[0].capacityTonnesPerHour=0;
  const result=calculateMrf(input);
  assert.equal(result.stages[1].feedTotals.wetMass,0);assert.equal(result.totals.capacityBypass.wetMass,100);
  assert.equal(result.totals.products.wetMass,0);assert.equal(result.totals.finalReject.wetMass,0);
});
test('opaque names preserve whitespace, BOM, Unicode and prototype-looking labels without changing arithmetic',()=>{
  const input=base(),names=['\ufeff Kağıt özel ','__proto__'];
  input.components.forEach((row,i)=>row.id=names[i]);
  for(const stage of input.stages){
    stage.id='constructor';stage.otherOutflow.id='capacity-bypass';
    stage.products.forEach(p=>{p.id='["ürün",漢字]';p.targetComponentIds=[names[0]];p.allocations.forEach((a,i)=>a.componentId=names[i]);});
    stage.otherOutflow.allocations.forEach((a,i)=>a.componentId=names[i]);
  }
  const result=calculateMrf(input);assert.equal(result.terminalStreams[0].components[0].id,names[0]);
  assert.equal(result.terminalStreams[0].key,JSON.stringify(['product','constructor','["ürün",漢字]']));
  assert.equal(new Set(result.terminalStreams.map(s=>s.key)).size,result.terminalStreams.length);
  assert.deepEqual(result.totals,calculateMrf(base()).totals);
});
test('every declared terminal stream and component remains present with zero feed',()=>{
  const zero=calculateMrf(vectors.find(v=>v.id==='zero-feed-ratios-are-undefined')!.input as MrfInput);
  assert.equal(zero.terminalStreams.length,4);
  assert.deepEqual(zero.terminalStreams.map(s=>s.kind),['product','other','capacity-bypass','final-reject']);
  assert.ok(zero.terminalStreams.every(s=>s.components.length===2&&s.totals.wetMass===0));
});
test('market declarations do not mutate or reroute actual unsold product',()=>{
  const input=revenue(),before=calculateMrf(input.process),r=estimateMrfRevenue(input);
  close(r.totals.unmarketedWetMass,13);assert.deepEqual(calculateMrf(input.process),before);
  assert.equal(before.totals.finalReject.wetMass,6);assert.equal(before.totals.products.wetMass,46);
});
test('period totals remain unchanged when calendar duration changes without changed stage hours',()=>{
  const input=base(),before=calculateMrf(input);input.periodDays=366;
  const after=calculateMrf(input);assert.equal(after.periodDays,366);assert.deepEqual(after.totals,before.totals);
});
test('all eight stages retain strict serial conservation at maximum component/product dimensions',()=>{
  const input=base();input.components=Array.from({length:MRF_LIMITS.components},(_,i)=>({...scaled(input.components[i%2],i+1),id:'component '+i}));
  input.periodDays=366;
  input.stages=Array.from({length:MRF_LIMITS.stages},(_,index)=>({id:'stage '+index,capacityTonnesPerHour:2+index,operatingHours:300,availabilityFraction:.75,
    products:Array.from({length:MRF_LIMITS.productsPerStage},(_,p)=>({id:`product ${index}/${p}`,targetComponentIds:[input.components[p].id],allocations:input.components.map(c=>({componentId:c.id,fraction:1/16}))})),
    otherOutflow:{id:'other',allocations:input.components.map(c=>({componentId:c.id,fraction:1/8}))}}));
  const result=calculateMrf(input);assert.equal(result.terminalStreams.length,81);finiteTree(result);
  amounts(result.totals.input).forEach((value,i)=>close(amounts(result.totals.output)[i],value));
  for(const stage of result.stages)assert.ok(stage.processedTotals.wetMass<=stage.capacityWetMass*(1+1e-14));
});
test('representable very small and very large tonnes remain quantities, without absolute zero clipping',()=>{
  for(const factor of [1e-200,1e200]){
    const input=base();input.components=input.components.map(row=>scaled(row,factor));input.stages[0].capacityTonnesPerHour*=factor;
    const result=calculateMrf(input);assert.ok(result.totals.products.wetMass>0);
    assert.ok(Math.abs(result.totals.products.wetMass/(40*factor)-1)<1e-12);finiteTree(result);
  }
});
test('tolerated pre-existing fraction rounding never turns uncharacterized dry matter into ash',()=>{
  const input=base();input.components[0].elementMasses.C+=1e-11;
  const result=calculateMrf(input);close(result.totals.input.uncharacterizedDryMass,8);assert.ok(!('ash' in result.totals.input));
});

type Mutator=(value:MrfInput)=>void;
const invalid:[string,Mutator][]=[
  ['missing amount',v=>{delete (v.components[0] as unknown as Record<string,unknown>).waterMass;}],
  ['unknown cycle configuration',v=>{(v as unknown as Record<string,unknown>).recirculation={from:'x',to:'x'};}],
  ['wrong wet partition',v=>{v.components[0].waterMass=13;}],
  ['wrong elemental partition',v=>{v.components[0].elementMasses.P=1;}],
  ['wrong parallel biodegradable partition',v=>{v.components[0].remainingDryMass=13;}],
  ['negative mass',v=>{v.components[0].wetMass=-1;}],
  ['NaN mass',v=>{v.components[0].wetMass=NaN;}],
  ['infinite mass',v=>{v.components[0].dryMass=Infinity;}],
  ['boolean amount',v=>{(v.components[0] as unknown as Record<string,unknown>).wetMass=true;}],
  ['string amount',v=>{(v.components[0] as unknown as Record<string,unknown>).wetMass='60';}],
  ['null amount',v=>{(v.components[0] as unknown as Record<string,unknown>).wetMass=null;}],
  ['zero period',v=>{v.periodDays=0;}],
  ['period longer than 366',v=>{v.periodDays=367;}],
  ['hours beyond calendar',v=>{v.stages[0].operatingHours=24.01;}],
  ['negative capacity',v=>{v.stages[0].capacityTonnesPerHour=-1;}],
  ['availability over one',v=>{v.stages[0].availabilityFraction=1.01;}],
  ['negative routing',v=>{v.stages[0].products[0].allocations[0].fraction=-.1;}],
  ['individual routing over one',v=>{v.stages[0].products[0].allocations[0].fraction=1.01;}],
  ['combined routing over one',v=>{v.stages[0].otherOutflow.allocations[0].fraction=.5;}],
  ['missing component allocation',v=>{v.stages[0].products[0].allocations=v.stages[0].products[0].allocations.slice(1);}],
  ['reordered allocations',v=>{v.stages[0].products[0].allocations=[...v.stages[0].products[0].allocations].reverse();}],
  ['duplicate component',v=>{v.components[1].id=v.components[0].id;}],
  ['duplicate stage',v=>{v.stages=[v.stages[0],clone(v.stages[0])];}],
  ['duplicate global product',v=>{const s=clone(v.stages[0]);s.id='second';v.stages=[v.stages[0],s];}],
  ['unknown target',v=>{v.stages[0].products[0].targetComponentIds=['missing'];}],
  ['duplicate target',v=>{v.stages[0].products[0].targetComponentIds=[v.components[0].id,v.components[0].id];}],
  ['empty components',v=>{v.components=[];}],
  ['too many components',v=>{v.components=Array.from({length:31},(_,i)=>({...v.components[0],id:String(i)}));}],
  ['empty stages',v=>{v.stages=[];}],
  ['too many stages',v=>{v.stages=Array.from({length:9},()=>v.stages[0]);}],
  ['empty products',v=>{v.stages[0].products=[];}],
  ['too many products',v=>{v.stages[0].products=Array.from({length:9},()=>v.stages[0].products[0]);}],
  ['empty targets',v=>{v.stages[0].products[0].targetComponentIds=[];}],
  ['blank name',v=>{v.components[0].id=' \ufeff ';}],
  ['control in name',v=>{v.components[0].id='A\nB';}],
  ['UTF16 name bound',v=>{v.components[0].id='😀'.repeat(81);}],
  ['fake unit field',v=>{(v as unknown as Record<string,unknown>).unit='tonnes/day';}],
  ['missing phosphorus',v=>{delete (v.components[0].elementMasses as unknown as Record<string,unknown>).P;}],
  ['invented ash element',v=>{(v.components[0].elementMasses as unknown as Record<string,unknown>).ash=0;}],
  ['capacity overflow',v=>{v.stages[0].capacityTonnesPerHour=1e308;}],
  ['capacity underflow',v=>{v.stages[0].capacityTonnesPerHour=Number.MIN_VALUE;v.stages[0].availabilityFraction=Number.MIN_VALUE;}],
  ['routed positive amount underflow',v=>{v.stages[0].products[0].allocations[0].fraction=Number.MIN_VALUE;v.components=v.components.map(row=>scaled(row,1e-300));}],
];
for(const [name,mutate] of invalid)test(`MRF rejects ${name}`,()=>{const input=base();mutate(input);assert.throws(()=>calculateMrf(input),RangeError);});
test('getter and inherited scientific input are rejected before execution',()=>{
  let calls=0;const input=base();Object.defineProperty(input.components[0],'wetMass',{get(){calls++;return 60;},enumerable:true});
  assert.throws(()=>calculateMrf(input),RangeError);assert.equal(calls,0);
  assert.throws(()=>calculateMrf(Object.create(base()) as MrfInput),RangeError);
});
test('sparse/accessor arrays and hidden extra keys are rejected',()=>{
  const sparse=base();delete (sparse.components as MrfComponent[])[0];assert.throws(()=>calculateMrf(sparse),RangeError);
  const accessor=base();Object.defineProperty(accessor.stages[0].products[0].allocations,0,{get(){throw new Error('Accessor invoked');}});
  assert.throws(()=>calculateMrf(accessor),RangeError);
  const symbol=base();Object.defineProperty(symbol,Symbol('cycle'),{value:true});assert.throws(()=>calculateMrf(symbol),RangeError);
});
for(const [name,mutate] of [
  ['missing price',(v:MrfRevenueInput)=>{delete (v.pricing.products[0] as unknown as Record<string,unknown>).pricePerTonne;}],
  ['missing product',(v:MrfRevenueInput)=>{v.pricing.products=v.pricing.products.slice(1);}],
  ['reordered product prices',(v:MrfRevenueInput)=>{v.pricing.products=[...v.pricing.products].reverse();}],
  ['unknown currency format',(v:MrfRevenueInput)=>{v.pricing.currency='try';}],
  ['absent source',(v:MrfRevenueInput)=>{v.pricing.source.citation=' ';}],
  ['invalid source kind',(v:MrfRevenueInput)=>{(v.pricing.source as unknown as Record<string,unknown>).kind='AUTOMATIC';}],
  ['invalid Gregorian date',(v:MrfRevenueInput)=>{v.pricing.priceDate='2100-02-29';}],
  ['invalid date year zero',(v:MrfRevenueInput)=>{v.pricing.priceDate='0000-01-01';}],
  ['marketed fraction over one',(v:MrfRevenueInput)=>{v.pricing.products[0].marketedFraction=1.1;}],
  ['nonfinite price',(v:MrfRevenueInput)=>{v.pricing.products[0].pricePerTonne=Infinity;}],
  ['revenue overflow',(v:MrfRevenueInput)=>{v.pricing.products[0].pricePerTonne=1e308;}],
  ['missing process',(v:MrfRevenueInput)=>{delete (v as unknown as Record<string,unknown>).process;}],
] as const)test(`MRF revenue rejects ${name}`,()=>{const input=revenue();mutate(input);assert.throws(()=>estimateMrfRevenue(input),RangeError);});
