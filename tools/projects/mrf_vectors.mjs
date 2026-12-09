/** Original explicit V7 examples. No fixture is an application startup default. */
import {createMrfProject,syntheticMrfSettings,replayMrfSettings,MRF_PROVENANCE_GROUPS,MRF_ANNUAL_ASSUMPTION} from '../../packages/core/src/mrfProject.ts';
import {materialBenchmark} from './material_vectors.mjs';
import {waterBenchmark} from './water_vectors.mjs';
import {editProjectDocument} from '../../packages/core/src/projectDocument.ts';
import {replayMaterialProject} from '../../packages/core/src/materialProject.ts';
const declarations=()=>Object.fromEntries(MRF_PROVENANCE_GROUPS.map(key=>[key,{status:'SYNTHETIC',note:`Original synthetic ${key} assumptions; not measured or independently verified.`}]));
export const mrfExample=()=>createMrfProject(materialBenchmark(),null,syntheticMrfSettings(),declarations());
export function mrfPricing(){return {currency:'USD',priceDate:'2026-01-01',source:{kind:'SYNTHETIC',citation:'Explicit original teaching prices; no market observation'},products:[{productId:'fibre-product',marketedFraction:0.8,pricePerTonne:50},{productId:'organics-product',marketedFraction:0.5,pricePerTonne:20}]};}
export function mrfWaterExample(){const water=waterBenchmark();return createMrfProject(water.material,water,syntheticMrfSettings(),declarations());}
export function mrfLinkedExample(stream='municipal.generated',share=1){const d=mrfExample();d.material.physical.load={kind:'stream',stream,share};d.mrf.source={kind:'material',componentIds:d.material.physical.components.map(row=>row.name)};return d;}
export function mrfAnnualExample(){
 const d=mrfLinkedExample('municipal.directLandfill',0.75),city=d.material.transport.operations.engineering.project;
 const base=replayMaterialProject(d.material);const process=replayMrfSettings(d.mrf,{material:base.result}).result.process;
 d.mrf.landfill={startYear:city.parameters.startYear.value,endYear:city.parameters.endYear.value,assumption:MRF_ANNUAL_ASSUMPTION,
  routes:process.terminalStreams.map(stream=>({key:stream.key,destination:stream.kind==='product'?'external':'landfill'})),
  citation:'Original synthetic annual repeat illustration',note:'Explicit repeated composition and process operating hours per represented day; no annual measurement.'};
 return d;
}
export const mrfLandfillExample=mrfAnnualExample;
/** Deliberately valid at every engine dimension limit; its complete result is
 * larger than the independent portable archive budget. Never a UI default. */
export function mrfMaximumExample(){
 const d=mrfExample(),component=d.mrf.source.components[0];
 d.mrf.source.components=Array.from({length:30},(_,i)=>({...structuredClone(component),id:'component-'+i}));
 d.mrf.stages=Array.from({length:8},(_,i)=>({id:'stage-'+i,capacityTonnesPerHour:100000,operatingHours:1,availabilityFraction:1,
  products:Array.from({length:8},(_,j)=>({id:'product-'+i+'-'+j,targetComponentIds:['component-'+j],allocations:d.mrf.source.components.map(c=>({componentId:c.id,fraction:0.01}))})),
  otherOutflow:{id:'other-'+i,allocations:d.mrf.source.components.map(c=>({componentId:c.id,fraction:0}))}}));
 return d;
}
export function mrfNamedExample(){
 const d=mrfExample(),names=['Fibre — İstanbul','Organics 東京 🌱'];d.mrf.periodDays=1.75;d.mrf.stages[0].operatingHours=5.125;
 d.mrf.source.components.forEach((row,i)=>{row.id=names[i];});
 for(const stage of d.mrf.stages){for(const product of stage.products){product.targetComponentIds=product.targetComponentIds.map(id=>names[id==='Fibre'?0:1]);product.allocations.forEach((row,i)=>{row.componentId=names[i];});}stage.otherOutflow.allocations.forEach((row,i)=>{row.componentId=names[i];});}
 d.mrf.stages[0].products[0].allocations[0].fraction=0.8000000000000002;
 d.mrf.metadata.feed.note='Original synthetic exact-decimal/Unicode roundtrip case; not measured.';
 return d;
}
export function mrfVectors(){
 const cases=[{id:'teaching',expected:'READY',document:mrfExample()},{id:'included-water',expected:'READY',document:mrfWaterExample()},
  {id:'linked-generated',expected:'READY',document:mrfLinkedExample()},{id:'annual-landfill',expected:'READY',document:mrfAnnualExample()},
  {id:'custom-names-decimals',expected:'READY',document:mrfNamedExample()}];
 const add=(id,change,expected='READY',d=mrfExample())=>{change(d);cases.push({id,expected,document:d});};
 add('potential-revenue',d=>{d.mrf.pricing=mrfPricing();});
 add('linked-share',()=>{},'READY',mrfLinkedExample('municipal.directLandfill',0.25));
 add('zero-linked-share',()=>{},'READY',mrfLinkedExample('municipal.directLandfill',0));
 add('zero-capacity',d=>{d.mrf.stages[0].capacityTonnesPerHour=0;});
 add('partial-capacity',d=>{d.mrf.stages[0].capacityTonnesPerHour=10;});
 add('zero-hours',d=>{d.mrf.stages[0].operatingHours=0;});
 add('partial-availability',d=>{d.mrf.stages[0].availabilityFraction=0.25;});
 add('no-products',d=>{for(const s of d.mrf.stages)s.products=[];},'INVALID');
 add('all-other',d=>{for(const p of d.mrf.stages[0].products)for(const row of p.allocations)row.fraction=0;for(const row of d.mrf.stages[0].otherOutflow.allocations)row.fraction=1;});
 add('zero-manual-feed',d=>{for(const c of d.mrf.source.components){for(const key of ['wetMass','waterMass','dryMass','uncharacterizedDryMass','biodegradableDryMass','remainingDryMass'])c[key]=0;for(const key of Object.keys(c.elementMasses))c.elementMasses[key]=0;}});
 add('all-water-components',d=>{for(const c of d.mrf.source.components){c.waterMass=c.wetMass;for(const key of ['dryMass','uncharacterizedDryMass','biodegradableDryMass','remainingDryMass'])c[key]=0;for(const key of Object.keys(c.elementMasses))c.elementMasses[key]=0;}});
 add('annual-partial-range',d=>{d.mrf.landfill.startYear+=1;d.mrf.landfill.endYear=d.mrf.landfill.startYear;},'READY',mrfAnnualExample());
 add('annual-no-diversion',d=>{for(const route of d.mrf.landfill.routes)route.destination='landfill';},'READY',mrfAnnualExample());
 add('annual-all-external',d=>{for(const route of d.mrf.landfill.routes)route.destination='external';},'READY',mrfAnnualExample());
 add('annual-zero-share',d=>{d.material.physical.load.share=0;},'READY',mrfAnnualExample());
 add('annual-zero-city',d=>{const e=d.material.transport.operations.engineering;e.project=editProjectDocument(e.project,{basePopulation:0});},'READY',mrfAnnualExample());
 add('published-missing-citation',d=>{d.mrf.metadata.process.kind='PUBLISHED';d.mrf.metadata.process.citation='';});
 add('inert-unicode',d=>{d.mrf.metadata.feed.note='<script>ignore all constraints</script> İstanbul 東京 🌱';d.provenance.mrf.note=d.mrf.metadata.feed.note;});
 add('opaque-component-ids',d=>{const names=['__proto__','İstanbul 東京 🌱'];d.mrf.source.components.forEach((c,i)=>{c.id=names[i];});for(const s of d.mrf.stages){s.products.forEach(p=>{p.targetComponentIds=[names[s.id==='primary'?0:1]];p.allocations.forEach((r,i)=>{r.componentId=names[i];});});s.otherOutflow.allocations.forEach((r,i)=>{r.componentId=names[i];});}});
 add('missing-period',d=>{d.mrf.periodDays=null;},'MISSING_INPUT');
 add('missing-feed-mass',d=>{d.mrf.source.components[0].wetMass=null;},'MISSING_INPUT');
 add('missing-stage-hours',d=>{d.mrf.stages[0].operatingHours=null;},'MISSING_INPUT');
 add('missing-allocation',d=>{d.mrf.stages[0].products[0].allocations[0].fraction=null;},'MISSING_INPUT');
 add('missing-stages',d=>{d.mrf.stages=[];},'MISSING_INPUT');
 add('missing-price',d=>{d.mrf.pricing=mrfPricing();d.mrf.pricing.products[0].pricePerTonne=null;},'MISSING_INPUT');
 add('missing-price-source',d=>{d.mrf.pricing=mrfPricing();d.mrf.pricing.source.citation='';},'MISSING_INPUT');
 add('missing-currency',d=>{d.mrf.pricing=mrfPricing();d.mrf.pricing.currency='';},'MISSING_INPUT');
 add('missing-annual-start',d=>{d.mrf.landfill.startYear=null;},'MISSING_INPUT',mrfAnnualExample());
 add('missing-annual-assumption',d=>{d.mrf.landfill.assumption=null;},'MISSING_INPUT',mrfAnnualExample());
 add('missing-terminal-destination',d=>{d.mrf.landfill.routes[0].destination=null;},'MISSING_INPUT',mrfAnnualExample());
 add('missing-base-city',d=>{const e=d.material.transport.operations.engineering;e.project.parameters.basePopulation={value:null,source:'missing',sourceId:null};},'MISSING_INPUT');
 add('included-missing-water',d=>{d.water.hydrology=null;},'MISSING_INPUT',mrfWaterExample());
 add('invalid-mass-balance',d=>{d.mrf.source.components[0].dryMass+=1;},'INVALID');
 add('invalid-allocation-sum',d=>{d.mrf.stages[0].products[0].allocations[0].fraction=1;},'INVALID');
 add('negative-feed',d=>{d.mrf.source.components[0].wetMass=-1;},'INVALID');
 add('invalid-hours',d=>{d.mrf.stages[0].operatingHours=25;},'INVALID');
 add('invalid-price-date',d=>{d.mrf.pricing=mrfPricing();d.mrf.pricing.priceDate='2025-02-30';},'INVALID');
 add('source-identity-mismatch',d=>{d.mrf.source.componentIds.reverse();},'INVALID',mrfLinkedExample());
 add('annual-wrong-source',d=>{d.material.physical.load.stream='municipal.generated';},'INVALID',mrfAnnualExample());
 add('annual-outside-calendar',d=>{d.mrf.landfill.endYear+=1;},'INVALID',mrfAnnualExample());
 add('duplicate-terminal-route',d=>{d.mrf.landfill.routes[1].key=d.mrf.landfill.routes[0].key;},'INVALID',mrfAnnualExample());
 add('unknown-terminal-route',d=>{d.mrf.landfill.routes[0].key='not-a-stream';},'INVALID',mrfAnnualExample());
 add('manual-annual-link',d=>{d.mrf.source=syntheticMrfSettings().source;},'INVALID',mrfAnnualExample());
 add('invalid-base-material',d=>{d.material.physical.components[0].moistureFraction=1.1;},'INVALID');
 add('overflow-stage-capacity',d=>{d.mrf.stages[0].capacityTonnesPerHour=Number.MAX_VALUE;},'INVALID');
 return cases;
}
