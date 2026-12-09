import {readFileSync} from 'node:fs';
import {calculateWasteToEnergy} from '../../packages/core/src/wasteToEnergy.ts';
import {makeWteRecord,replayWteRecord} from '../../packages/core/src/wteRecord.ts';
const doc=JSON.parse(readFileSync(new URL('../../docs/models/wte-reference-vectors.json',import.meta.url),'utf8'));
export const vectors=doc.vectors;
export const example=()=>structuredClone(vectors[2].input);
// Fixed seed, bounded arithmetic, no network. Generate declared synthetic settings,
// not empirical estimates. Avoid classification-boundary drift by fixed threshold.
export function validCases(){
 const cases=vectors.map(v=>({id:v.id,input:v.input}));
 let seed=91861;function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
 for(let k=0;k<120;k++){
  const input=example();input.feeds=Array.from({length:1+k%6},(_,j)=>{
   const x=structuredClone(example().feeds[0]);x.id='feed-'+j;x.wetKgPerDay=10+rand()*20000;x.moistureFraction=rand()*.94;x.fossilCarbonFraction=rand();
   const C=.2+rand()*.35,H=.04+rand()*.05,N=rand()*.03,S=rand()*.02,Cl=rand()*.025,ash=rand()*.12;x.dry={C,H,O:1-C-H-N-S-Cl-ash,N,S,Cl,ash};
   const dryLhv=12+rand()*22;const basis=['DRY_LHV','DRY_HHV','AS_RECEIVED_LHV'][(k+j)%3];const combustionWater=(H/1.008-Cl/35.45)/2*18.016;
   x.heatingValue={basis,mjPerKg:basis==='DRY_LHV'?dryLhv:basis==='DRY_HHV'?dryLhv+2.442*combustionWater:dryLhv*(1-x.moistureFraction)-2.442*x.moistureFraction};return x;
  });
  input.capacityKgPerHour=100+rand()*8000;input.scheduledHoursPerDay=1+rand()*23;input.availabilityFraction=.1+rand()*.9;
  input.excessAirRatio=1+rand()*4;input.boilerEfficiency=rand();input.electricFractionOfRecovered=rand();input.heatFractionOfRecovered=rand()*(1-input.electricFractionOfRecovered);input.heatUtilizationFraction=rand();input.auxElectricKwhPerDay=rand()*10000;
  input.flyAshFraction=rand();input.flyAshCaptureFraction=rand();input.hclCaptureFraction=rand();input.so2CaptureFraction=rand();input.calciumHydroxideKgPerDay=1000000;
  if(k%3===0){input.auxiliaryFuel=structuredClone(vectors[5].input.auxiliaryFuel);input.auxiliaryFuel.wetKgPerDay=rand()*1000;}
  if(k%11===0){input.availabilityFraction=0;input.calciumHydroxideKgPerDay=0;input.auxiliaryFuel=null;}
  cases.push({id:'seeded-'+k,input});
 }
 return cases;
}
export function invalidCases(){
 const mutations={missing:x=>delete x.capacityKgPerHour,extra:x=>x.other=1,empty:x=>x.feeds=[],tooMany:x=>x.feeds=Array.from({length:31},(_,i)=>({...x.feeds[0],id:''+i})),dup:x=>x.feeds.push(structuredClone(x.feeds[0])),auxDup:x=>x.auxiliaryFuel=structuredClone(x.feeds[0]),moisture:x=>x.feeds[0].moistureFraction=1.01,negativeMass:x=>x.feeds[0].wetKgPerDay=-1,bool:x=>x.feeds[0].wetKgPerDay=true,string:x=>x.capacityKgPerHour='10',drySum:x=>x.feeds[0].dry.C=.7,dryExtra:x=>x.feeds[0].dry.P=0,missingCl:x=>delete x.feeds[0].dry.Cl,sourceKind:x=>x.source.kind='GUESS',citation:x=>x.source.citation='',id:x=>x.feeds[0].id='\n',basis:x=>x.feeds[0].heatingValue.basis='UNKNOWN',negativeDryLhv:x=>x.feeds[0].heatingValue.mjPerKg=-1,wetEnergy:x=>{x.feeds[0].moistureFraction=1;x.feeds[0].heatingValue={basis:'AS_RECEIVED_LHV',mjPerKg:10}},negativeOxygen:x=>x.feeds[0].dry={C:0,H:0,O:1,N:0,S:0,Cl:0,ash:0},hclHydrogen:x=>x.feeds[0].dry={C:.5,H:0,O:0,N:0,S:0,Cl:.5,ash:0},inertEnergy:x=>x.feeds[0].dry={C:0,H:0,O:0,N:0,S:0,Cl:0,ash:1},tooLittleAir:x=>x.excessAirRatio=.99,tooMuchAir:x=>x.excessAirRatio=6,badHours:x=>x.scheduledHoursPerDay=25,availability:x=>x.availabilityFraction=-.1,energy:x=>{x.electricFractionOfRecovered=.8;x.heatFractionOfRecovered=.8},reagent:x=>x.calciumHydroxideKgPerDay=0,inactiveReagent:x=>x.availabilityFraction=0,capture:x=>x.flyAshCaptureFraction=1.01,negativeAux:x=>x.auxElectricKwhPerDay=-1,huge:x=>x.feeds[0].wetKgPerDay=1e10,tiny:x=>x.feeds[0].wetKgPerDay=1e-15,nullSource:x=>x.source=null,negativeEfficiency:x=>x.boilerEfficiency=-.1,allWaterWrong:x=>{x.feeds[0].moistureFraction=1;x.feeds[0].heatingValue={basis:'AS_RECEIVED_LHV',mjPerKg:-1}},belowDryHhv:x=>x.feeds[0].heatingValue={basis:'DRY_HHV',mjPerKg:0},nullFeed:x=>x.feeds=[null],falseSource:x=>x.source=false};
 return Object.entries(mutations).map(([id,mutate])=>{const input=example();mutate(input);return {id,input}});
}
export function generate(){return {valid:validCases().map(({id,input})=>({id,input,record:makeWteRecord(input)})),invalid:invalidCases().map(({id,input})=>{try{calculateWasteToEnergy(input);return {id,input,rejected:false}}catch{return {id,input,rejected:true}}})};}
if(process.argv[2]==='generate')console.log(JSON.stringify(generate()));
else if(process.argv[2]==='replay'){
 const values=JSON.parse(readFileSync(0,'utf8'));console.log(JSON.stringify(values.map(v=>replayWteRecord(v).status)));
}
