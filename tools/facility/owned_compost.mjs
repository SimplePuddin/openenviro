/** OE-210 owned compost feed and bounded CHON reaction screening. No product claim. */
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {open,lstat,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {previewIntake} from './terminal_intake.mjs';
import {previewOwnedAd} from './owned_ad.mjs';
import {decodePlan,ownMaterialBytes} from '../studios/material-routing.mjs';
import {projectSha256} from '../../packages/core/src/projectArchiveFormat.ts';
import {calculateCompostMix} from '../../packages/core/src/compostMix.ts';
import {calculateCompostAeration} from '../../packages/core/src/compostAeration.ts';

const SCHEMA='openenviro-owned-compost-plan-v1',SCOPE='PROJECT_BOUND_OWNED_COMPOST_DESIGN_DAY';
const LIMIT=524288,ELEMENTS=['C','H','O','N','S','P'],CHON=ELEMENTS.slice(0,4);
// Source CLI only: bind both implementations, with portable LF identity.
const modelPaths=['packages/core/src/compostMix.ts','packages/core/src/compostAeration.ts','packages/python/src/openenviro/compost.py'];
const hash=x=>createHash('sha256').update(x).digest('hex');
export const COMPOST_MODEL_FINGERPRINT='sha256:'+hash(modelPaths.map(p=>p+':'+hash(readFileSync(new URL('../../'+p,import.meta.url),'utf8').replace(/\r\n/g,'\n'))+'\n').join(''));
const need=(ok,message)=>{if(!ok)throw new RangeError(message);};
function exact(o,keys,label){need(o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)),'Unexpected fields: '+label);return o;}
function number(x,min=0,max=1e9){need(typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max,'Invalid compost quantity');return x===0?0:x;}
function fraction(x){return number(x,0,1);}
function close(a,b,label,scale=Math.max(Math.abs(a),Math.abs(b))){need(Number.isFinite(a)&&Number.isFinite(b)&&Number.isFinite(scale)&&Math.abs(a-b)<=1e-10*scale,'Owned compost balance: '+label);}
function same(a,b,label){need((a===0)===(b===0),'Lost positive compost inventory: '+label);close(a,b,label);}
function product(a,b){const v=number(a*b);need(a===0||b===0||v>0,'Positive compost inventory lost to underflow');return v;}
const sum=xs=>xs.reduce((a,b)=>number(a+b),0);
function source(s){exact(s,['kind','citation'],'provenance');need(['SYNTHETIC','ASSUMPTION','PUBLISHED','MEASURED'].includes(s.kind)&&typeof s.citation==='string'&&/[^\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]/u.test(s.citation)&&[...s.citation].length<=512&&!/[\x00-\x1f\x7f]/.test(s.citation)&&![...s.citation].some(c=>c.length===1&&c.charCodeAt(0)>=0xd800&&c.charCodeAt(0)<=0xdfff),'Explicit compost provenance required');}
const basis=r=>({...r.basis,intakePlanSha256:r.intakePlanSha256,compostModelFingerprint:COMPOST_MODEL_FINGERPRINT});
function inputs(a,r,c,i){return [ownMaterialBytes(a,1048576),ownMaterialBytes(r,LIMIT),ownMaterialBytes(c,LIMIT),ownMaterialBytes(i,LIMIT)];}
function select(r,id){const d=r.destinations.find(x=>x.id===id&&x.kind==='COMPOST');need(d,'Unknown or non-compost owned destination');return d;}
export async function inspectOwnedCompost(a,r,c,i,destinationId){
 const intake=await previewIntake(...inputs(a,r,c,i)),d=select(intake,destinationId),b=basis(intake);
 return {status:'PLAN_REQUIRED',scope:SCOPE,basis:b,destination:d,planTemplate:{schema:SCHEMA,basis:b,destinationId:d.id,oxidation:d.components.map(x=>({id:x.id,fraction:null,source:null})),water:null,air:null}};
}
export async function previewOwnedCompost(a,r,c,i,plan){
 const files=inputs(a,r,c,i),raw=ownMaterialBytes(plan,LIMIT),p=exact(decodePlan(raw),['schema','basis','destinationId','oxidation','water','air'],'owned compost plan');
 need(p.schema===SCHEMA,'Unsupported owned compost plan');
 const intake=await previewIntake(...files),b=basis(intake),d=select(intake,p.destinationId);
 exact(p.basis,Object.keys(b),'basis');need(Object.keys(b).every(k=>p.basis[k]===b[k]),'Stale owned compost basis');
 need(Array.isArray(p.oxidation)&&p.oxidation.length===d.components.length,'Every owned component requires ordered oxidation declaration');
 exact(p.water,['addedTonnesPerDay','source'],'water');source(p.water.source);const added=number(p.water.addedTonnesPerDay);
 exact(p.air,['oxygenMassFraction','airDensity','airFactor','deliveryHours','source'],'air');source(p.air.source);
 const settings={oxygenMassFraction:fraction(p.air.oxygenMassFraction),airDensity:number(p.air.airDensity),airFactor:number(p.air.airFactor,1),deliveryHours:number(p.air.deliveryHours,0,24)};
 need(settings.oxygenMassFraction>0&&settings.airDensity>0&&settings.deliveryHours>0,'Positive air properties required');
 const feed=d.components.map((v,j)=>{
  const x=exact(p.oxidation[j],['id','fraction','source'],'oxidation');need(x.id===v.id,'Compost component order mismatch');source(x.source);const f=fraction(x.fraction);
  const wet=number(v.wetMass),dry=number(v.dryMass),water=number(v.waterMass);close(wet,dry+water,'owned feed');need(dry<=wet&&water<=wet,'Invalid owned wet composition');
  need(product(dry,f)<=v.biodegradableDryMass,'Oxidation proxy exceeds owned biodegradable inventory');
  const ratio=(n,m)=>{need(n<=m,'Owned fraction outside inventory');const z=m===0?0:n/m;need(n===0||z>0,'Lost positive compost fraction');return z;};
  return {name:v.id,wetMass:wet,moistureFraction:ratio(water,wet),carbonFraction:ratio(v.elementMasses.C,dry),nitrogenFraction:ratio(v.elementMasses.N,dry),hydrogenFraction:ratio(v.elementMasses.H,dry),oxygenFraction:ratio(v.elementMasses.O,dry),oxidationFraction:f};
 });
 const materials=[...feed,{name:'External pure water',wetMass:added,moistureFraction:1,carbonFraction:0,nitrogenFraction:0,hydrogenFraction:0,oxygenFraction:0,oxidationFraction:0}];
 const mix=calculateCompostMix(materials),reaction=calculateCompostAeration(materials,settings);
 const remainingByComponent=d.components.map((v,j)=>{
  const m=mix.components[j],q=reaction.components[j],f=feed[j].oxidationFraction;
  same(m.wetMass,v.wetMass,'engine wet');same(m.waterMass,v.waterMass,'engine water');same(m.dryMass,v.dryMass,'engine dry');same(m.carbonMass,v.elementMasses.C,'engine carbon');same(m.nitrogenMass,v.elementMasses.N,'engine nitrogen');
  same(q.oxidizedDryMassProxy,product(v.dryMass,f),'engine proxy');need(q.oxidizedDryMassProxy<=v.biodegradableDryMass,'Engine proxy exceeds owned biodegradable inventory');
  const oxidized=Object.fromEntries(CHON.map((e,k)=>[e,q[['carbonMass','hydrogenMass','oxygenMass','nitrogenMass'][k]]]));
  const rem={};for(const e of ELEMENTS){const used=CHON.includes(e)?oxidized[e]:0;same(used,CHON.includes(e)?product(v.elementMasses[e],f):0,'oxidized '+e);need(used<=v.elementMasses[e],'Oxidation exceeds owned element inventory');rem[e]=number(v.elementMasses[e]-used);}
  const dry=number(v.dryMass-sum(Object.values(oxidized)));close(dry,v.uncharacterizedDryMass+sum(Object.values(rem)),'remaining dry',v.dryMass);
  return {id:v.id,oxidizedChonTonnesPerDay:sum(Object.values(oxidized)),remainingDryTonnesPerDay:dry,remainingDryElements:rem,uncharacterizedDryTonnesPerDay:v.uncharacterizedDryMass};
 });
 same(mix.totalWetMass,d.daily.wetMass+added,'mix wet');same(mix.totalWaterMass,d.daily.waterMass+added,'mix water');same(mix.totalDryMass,d.daily.dryMass,'mix dry');same(mix.totalCarbonMass,d.daily.elementMasses.C,'mix carbon');same(mix.totalNitrogenMass,d.daily.elementMasses.N,'mix nitrogen');
 same(reaction.oxidizedCHONMass,sum(remainingByComponent.map(x=>x.oxidizedChonTonnesPerDay)),'reaction inventory');
 const oxygen=number(reaction.oxygenDemand),co2=number(reaction.carbonDioxide),nh3=number(reaction.ammonia),waterIn=d.daily.waterMass+added,waterOut=number(waterIn+reaction.netReactionWater);
 const dryOut=sum(remainingByComponent.map(x=>x.remainingDryTonnesPerDay)),dryElements=Object.fromEntries(ELEMENTS.map(e=>[e,sum(remainingByComponent.map(x=>x.remainingDryElements[e]))]));
 const wh=2*1.008/18.016,wo=16/18.016,cc=12.01/44.01,nn=14.01/17.034;
 const elementIn=Object.fromEntries(ELEMENTS.map(e=>[e,d.daily.elementMasses[e]+(e==='H'?waterIn*wh:e==='O'?waterIn*wo+oxygen:0)]));
 const elementOut={...dryElements,C:dryElements.C+co2*cc,H:dryElements.H+waterOut*wh+nh3*(1-nn),O:dryElements.O+waterOut*wo+co2*(1-cc),N:dryElements.N+nh3*nn};
 for(const e of ELEMENTS)close(elementIn[e],elementOut[e],'element '+e);
 const outputs={remainingDryTonnesPerDay:dryOut,freeWaterTonnesPerDay:waterOut,carbonDioxideTonnesPerDay:co2,ammoniaEquivalentTonnesPerDay:nh3};
 const inMass=number(d.daily.wetMass+added+oxygen),outMass=sum(Object.values(outputs));close(inMass,outMass,'reaction mass');
 const otherUnprocessed=intake.destinations.filter(x=>x.id!==d.id).map(x=>({id:x.id,kind:x.kind,daily:x.daily}));
 const pending=sum(otherUnprocessed.map(x=>x.daily.wetMass)),selected=intake.closure.selected.wetMass;close(selected+added+oxygen,pending+outMass,'selected boundary');
 return {status:'PREVIEW',scope:SCOPE,schema:'openenviro-owned-compost-report-v1',basis:b,compostPlanSha256:await projectSha256(raw),destination:d,declarations:{oxidation:p.oxidation,water:p.water,air:p.air},mix,reaction,remainingByComponent,reactionLedger:{unit:'t/day',inputTonnesPerDay:inMass,externalWaterTonnesPerDay:added,externalConsumedOxygenTonnesPerDay:oxygen,outputs,outputTonnesPerDay:outMass,massResidualTonnesPerDay:inMass-outMass,elementInputTonnesPerDay:elementIn,elementOutputTonnesPerDay:elementOut},selectedBoundary:{selectedWetTonnesPerDay:selected,otherUnprocessedWetTonnesPerDay:pending,outsideSelectionWetTonnesPerDay:intake.closure.outsideSelectionWetMass,externalWaterTonnesPerDay:added,externalConsumedOxygenTonnesPerDay:oxygen,reactionOutputTonnesPerDay:outMass,residualTonnesPerDay:selected+added+oxygen-pending-outMass},otherUnprocessed,annual:null,application:'NOT_APPLIED',authenticity:'NOT_ESTABLISHED',limitations:['ONE_OWNED_COMPOST_DESTINATION_ONLY','CHON_UNIFORM_OXIDATION_SCREENING','NITROGEN_AS_AMMONIA_EQUIVALENT','ONLY_CONSUMED_OXYGEN_IN_REACTION_BOUNDARY','NO_EVAPORATION_OR_BIOMASS_MODEL','NO_FINISHED_COMPOST_OR_PRODUCT_CREDIT','NO_ANNUAL_PROCESS_ESTIMATE','SEPARATE_REPORTS_ARE_ALTERNATIVES_NOT_ADDITIVE']};
}
/** One common intake alternative: no adding the two selected-boundary totals. */
export async function previewOwnedBiological(a,r,c,i,ad,compost){
 const files=inputs(a,r,c,i),adRaw=ownMaterialBytes(ad,LIMIT),coRaw=ownMaterialBytes(compost,LIMIT);
 const av=await previewOwnedAd(...files,adRaw),cv=await previewOwnedCompost(...files,coRaw),intake=await previewIntake(...files);
 need(av.destination.id!==cv.destination.id,'Duplicate process destination');
 const otherUnprocessed=intake.destinations.filter(x=>x.id!==av.destination.id&&x.id!==cv.destination.id).map(x=>({id:x.id,kind:x.kind,daily:x.daily}));
 const al=av.reactorLedger,cl=cv.reactionLedger,externalWater=al.externalWaterKgPerDay/1000+cl.externalWaterTonnesPerDay,oxygen=cl.externalConsumedOxygenTonnesPerDay,selected=intake.closure.selected.wetMass;
 const pending=sum(otherUnprocessed.map(x=>x.daily.wetMass)),outputs={adReactorTonnesPerDay:al.outputKgPerDay/1000,compostReactionTonnesPerDay:cl.outputTonnesPerDay,pendingTonnesPerDay:pending};
 const input=number(selected+externalWater+oxygen),output=sum(Object.values(outputs));close(input,output,'joint selected boundary');
 const wh=2*1.008/18.016,wo=16/18.016;
 const elementIn=Object.fromEntries(ELEMENTS.map(e=>[e,intake.closure.selected.elementMasses[e]+(e==='H'?(intake.closure.selected.waterMass+externalWater)*wh:e==='O'?(intake.closure.selected.waterMass+externalWater)*wo+oxygen:0)]));
 const elementOut=Object.fromEntries(ELEMENTS.map(e=>[e,al.elementOutputKgPerDay[e]/1000+cl.elementOutputTonnesPerDay[e]+sum(otherUnprocessed.map(x=>x.daily.elementMasses[e]+(e==='H'?x.daily.waterMass*wh:e==='O'?x.daily.waterMass*wo:0)))]));
 for(const e of ELEMENTS)close(elementIn[e],elementOut[e],'joint element '+e);
 return {status:'PREVIEW',scope:'PROJECT_BOUND_OWNED_BIOLOGICAL_DESIGN_DAY',schema:'openenviro-owned-biological-report-v1',basis:{...intake.basis,intakePlanSha256:intake.intakePlanSha256},ad:{destinationId:av.destination.id,planSha256:av.adPlanSha256,modelFingerprint:av.basis.adModelFingerprint,ledger:al,methaneNm3PerDay:av.result.gas.methaneNm3PerDay},compost:{destinationId:cv.destination.id,planSha256:cv.compostPlanSha256,modelFingerprint:cv.basis.compostModelFingerprint,ledger:cl,initialMoistureFraction:cv.mix.moistureFraction,initialCarbonNitrogenRatio:cv.mix.carbonNitrogenRatio},otherUnprocessed,selectedBoundary:{unit:'t/day',selectedWetTonnesPerDay:selected,outsideSelectionWetTonnesPerDay:intake.closure.outsideSelectionWetMass,externalWaterTonnesPerDay:externalWater,externalConsumedOxygenTonnesPerDay:oxygen,inputTonnesPerDay:input,outputs,outputTonnesPerDay:output,massResidualTonnesPerDay:input-output,elementInputTonnesPerDay:elementIn,elementOutputTonnesPerDay:elementOut},annual:null,application:'NOT_APPLIED',authenticity:'NOT_ESTABLISHED',limitations:['ONE_COMMON_INTAKE_ALTERNATIVE','AD_PRE_COMBUSTION_AND_COMPOST_CHON_SCREENING','NO_OUTPUT_REUSE_OR_PRODUCT_CREDIT','NO_ANNUAL_PROCESS_ESTIMATE']};
}
async function inputFile(path,max){const s=await lstat(path);need(s.isFile()&&!s.isSymbolicLink()&&s.size<=max,'Invalid input file or size');const f=await open(path,'r');try{const b=Buffer.alloc(max+1);let n=0;while(n<b.length){const {bytesRead}=await f.read(b,n,b.length-n,null);if(!bytesRead)break;n+=bytesRead;}need(n<=max,'Input grew beyond size limit');return b.subarray(0,n);}finally{await f.close();}}
async function main(){const [cmd,a,r,c,i,target,...rest]=process.argv.slice(2);need(['inspect','preview','joint'].includes(cmd)&&a&&r&&c&&i&&target,'Usage: owned_compost.mjs inspect ARCHIVE ROUTING CONNECTED INTAKE DESTINATION | preview ... COMPOST_PLAN | joint ... AD_PLAN COMPOST_PLAN [--out FILE]');const args=rest.slice(),co=cmd==='joint'?args.shift():null;need((cmd!=='joint'||co)&&(args.length===0||(args.length===2&&args[0]==='--out')),'Invalid arguments');const files=[await inputFile(a,1048576),await inputFile(r,LIMIT),await inputFile(c,LIMIT),await inputFile(i,LIMIT)];const report=cmd==='inspect'?await inspectOwnedCompost(...files,target):cmd==='preview'?await previewOwnedCompost(...files,await inputFile(target,LIMIT)):await previewOwnedBiological(...files,await inputFile(target,LIMIT),await inputFile(co,LIMIT));const data=Buffer.from(JSON.stringify(report)+'\n');need(data.length<=4*1024*1024,'Report size limit');if(args.length)await writeFile(args[1],data,{flag:'wx'});else process.stdout.write(data);}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))try{await main();}catch(error){console.error('OWNED COMPOST STOP:',error.message);process.exitCode=1;}
