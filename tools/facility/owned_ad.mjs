/** OE-210 bounded reactor preview from one owned AD terminal destination. */
import {open,lstat,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {previewIntake} from './terminal_intake.mjs';
import {decodePlan,ownMaterialBytes} from '../studios/material-routing.mjs';
import {projectSha256} from '../../packages/core/src/projectArchiveFormat.ts';
import {calculateAnaerobicDigestion} from '../../packages/core/src/anaerobicDigestion.ts';
import {AD_SOURCE_FINGERPRINT} from '../../packages/core/src/adIdentity.ts';

const SCHEMA='openenviro-owned-ad-plan-v1',SCOPE='PROJECT_BOUND_OWNED_AD_DESIGN_DAY';
const LIMIT=524288,ELEMENTS=['C','H','O','N','S','P'],CHONS=ELEMENTS.slice(0,5);
const need=(ok,message)=>{if(!ok)throw new RangeError(message);};
function exact(o,keys,label){need(o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)),'Unexpected fields: '+label);return o;}
function close(a,b,label){need(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(1e-7,1e-10*Math.max(Math.abs(a),Math.abs(b))),'Owned AD balance: '+label);}
function qty(x){need(typeof x==='number'&&Number.isFinite(x)&&x>=0,'Invalid AD ledger quantity');return x===0?0:x;}
function kg(x){return qty(x*1000);}
function fraction(x){need(typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1&&(x===0||x>=1e-12),'Invalid AD fraction');return x;}
function product(a,b){const n=qty(a*b);need(a===0||b===0||n>0,'Positive AD inventory lost to underflow');return n;}
const sum=(xs)=>xs.reduce((a,b)=>qty(a+b),0);
const basis=r=>({...r.basis,intakePlanSha256:r.intakePlanSha256,adModelFingerprint:AD_SOURCE_FINGERPRINT});
function inputs(a,r,c,i){return [ownMaterialBytes(a,1048576),ownMaterialBytes(r,LIMIT),ownMaterialBytes(c,LIMIT),ownMaterialBytes(i,LIMIT)];}
function select(r,id){const d=r.destinations.find(x=>x.id===id&&x.kind==='AD');need(d,'Unknown or non-AD owned destination');return d;}
export async function inspectOwnedAd(a,r,c,i,destinationId){
 const intake=await previewIntake(...inputs(a,r,c,i)),d=select(intake,destinationId);
 return {status:'PLAN_REQUIRED',scope:SCOPE,basis:basis(intake),destination:d,planTemplate:{schema:SCHEMA,basis:basis(intake),destinationId:d.id,declarations:d.components.map(c=>({id:c.id,volatileFractionOfSolids:null,degradableFractionOfVs:null,conversionFraction:null,substrate:null,source:null})),settings:null}};
}
export async function previewOwnedAd(a,r,c,i,ad){
 // Snapshot all five files before any asynchronous replay.
 const files=inputs(a,r,c,i),raw=ownMaterialBytes(ad,LIMIT);
 const p=exact(decodePlan(raw),['schema','basis','destinationId','declarations','settings'],'owned AD plan');
 need(p.schema===SCHEMA,'Unsupported owned AD plan');
 const intake=await previewIntake(...files),b=basis(intake),d=select(intake,p.destinationId);
 exact(p.basis,Object.keys(b),'basis');need(Object.keys(b).every(k=>p.basis[k]===b[k]),'Stale owned AD basis');
 need(Array.isArray(p.declarations)&&p.declarations.length===d.components.length,'Every owned component requires an ordered AD declaration');
 need(p.settings&&typeof p.settings==='object'&&!Array.isArray(p.settings)&&!Object.hasOwn(p.settings,'feeds'),'Explicit settings without fabricated feeds required');
 const feeds=d.components.map((v,j)=>{
  const x=exact(p.declarations[j],['id','volatileFractionOfSolids','degradableFractionOfVs','conversionFraction','substrate','source'],'AD declaration');need(x.id===v.id,'AD component order mismatch');
  const wet=kg(v.wetMass),dry=kg(v.dryMass),water=kg(v.waterMass);close(wet,dry+water,'owned feed');need(dry<=wet,'Dry inventory exceeds wet feed');
  const ts=wet===0?0:dry/wet;need(dry===0||ts>0,'Lost positive dry inventory');
  // No second allocation fraction, no imported mass or supplied results.
  const eligible=product(product(dry,fraction(x.volatileFractionOfSolids)),fraction(x.degradableFractionOfVs));fraction(x.conversionFraction);
  need(eligible<=kg(v.biodegradableDryMass),'AD eligible VS exceeds owned biodegradable inventory');
  exact(x.substrate,CHONS,'substrate');for(const e of CHONS)need(product(eligible,fraction(x.substrate[e]))<=kg(v.elementMasses[e]),'AD substrate exceeds owned element inventory: '+e);
  return {...x,wetKgPerDay:wet,totalSolidsFraction:ts};
 });
 const adInput={...p.settings,feeds},result=calculateAnaerobicDigestion(adInput),tot=result.feedTotals,g=result.gas,z=result.digestate;
 // Verify the actual engine uses the owned feed, not merely the intended input.
 const residualByComponent=d.components.map((v,j)=>{
  const f=result.feeds[j],decl=feeds[j],dry=kg(v.dryMass),eligible=f.eligibleVsKgPerDay,converted=f.convertedVsKgPerDay;
  const expectedEligible=product(product(dry,decl.volatileFractionOfSolids),decl.degradableFractionOfVs),expectedConverted=product(expectedEligible,decl.conversionFraction);
  need((expectedEligible===0)===(eligible===0)&&(expectedConverted===0)===(converted===0),'Engine lost positive AD inventory');close(eligible,expectedEligible,'engine eligible');close(converted,expectedConverted,'engine converted');
  close(f.wetKgPerDay,kg(v.wetMass),'engine wet');close(f.solidsKgPerDay,dry,'engine dry');close(f.waterKgPerDay,kg(v.waterMass),'engine water');
  need(eligible<=kg(v.biodegradableDryMass)&&converted<=eligible,'Engine exceeds owned biodegradable inventory');
  const remaining={};for(const e of ELEMENTS){const available=kg(v.elementMasses[e]),used=e==='P'?0:product(converted,decl.substrate[e]);if(e!=='P')need(product(eligible,decl.substrate[e])<=available,'Engine substrate exceeds owned element inventory: '+e);need(used<=available,'Converted mass exceeds owned element');remaining[e]=qty(available-used);}
  const unknown=kg(v.uncharacterizedDryMass),structural=qty(dry-converted);close(structural,unknown+sum(Object.values(remaining)),'residual structural elements');
  return {id:v.id,eligibleKgPerDay:eligible,convertedKgPerDay:converted,residualStructuralKgPerDay:structural,residualStructuralElementKgPerDay:remaining,uncharacterizedKgPerDay:unknown};
 });
 close(tot.wetKgPerDay,kg(d.daily.wetMass),'destination wet');close(tot.structuralSolidsKgPerDay,kg(d.daily.dryMass),'destination dry');close(tot.freeWaterKgPerDay,kg(d.daily.waterMass)+adInput.addedWaterKgPerDay,'destination water');
 const dryElements=Object.fromEntries(ELEMENTS.map(e=>[e,sum(residualByComponent.map(v=>v.residualStructuralElementKgPerDay[e]))]));
 const structural=sum(residualByComponent.map(v=>v.residualStructuralKgPerDay));close(structural,z.structuralSolidsKgPerDay,'structural solids');
 // Pre-combustion molecular ledger. Retained and separate NH3/H2S equivalents
 // count once; CH4/CO2 are produced gas, not an additional CHP exhaust stream.
 const waterH=2*1.008/(2*1.008+16),waterO=16/(2*1.008+16);
 const methaneC=12.01/(12.01+4*1.008),co2C=12.01/(12.01+2*16),ammoniaN=14.01/(14.01+3*1.008),sulfideS=32.06/(32.06+2*1.008);
 close(g.ammoniaEquivalentKgPerDay,z.retainedAmmoniaEquivalentKgPerDay+z.separateAmmoniaEquivalentKgPerDay,'ammonia partition');close(g.sulfideEquivalentKgPerDay,z.retainedSulfideEquivalentKgPerDay+z.separateSulfideEquivalentKgPerDay,'sulfide partition');
 const waterIn=kg(d.daily.waterMass)+adInput.addedWaterKgPerDay;
 const elementIn=Object.fromEntries(ELEMENTS.map(e=>[e,kg(d.daily.elementMasses[e])+(e==='H'?waterIn*waterH:e==='O'?waterIn*waterO:0)]));
 const elementOut={...dryElements,C:dryElements.C+g.methaneKgPerDay*methaneC+g.carbonDioxideKgPerDay*co2C,H:dryElements.H+z.freeWaterKgPerDay*waterH+g.methaneKgPerDay*(1-methaneC)+g.ammoniaEquivalentKgPerDay*(1-ammoniaN)+g.sulfideEquivalentKgPerDay*(1-sulfideS),O:dryElements.O+z.freeWaterKgPerDay*waterO+g.carbonDioxideKgPerDay*(1-co2C),N:dryElements.N+g.ammoniaEquivalentKgPerDay*ammoniaN,S:dryElements.S+g.sulfideEquivalentKgPerDay*sulfideS};
 for(const e of ELEMENTS)close(elementIn[e],elementOut[e],'element '+e);
 const outputs={digestateKgPerDay:z.wetKgPerDay,methaneKgPerDay:g.methaneKgPerDay,carbonDioxideKgPerDay:g.carbonDioxideKgPerDay,separateAmmoniaEquivalentKgPerDay:z.separateAmmoniaEquivalentKgPerDay,separateSulfideEquivalentKgPerDay:z.separateSulfideEquivalentKgPerDay};
 const inMass=kg(d.daily.wetMass)+adInput.addedWaterKgPerDay,outMass=sum(Object.values(outputs));close(inMass,outMass,'reactor wet mass');
 const other=intake.destinations.filter(x=>x.id!==d.id).map(x=>({id:x.id,kind:x.kind,daily:x.daily}));
 const pendingKg=sum(other.map(x=>kg(x.daily.wetMass))),selectedKg=kg(intake.closure.selected.wetMass),outsideKg=kg(intake.closure.outsideSelectionWetMass);close(selectedKg+adInput.addedWaterKgPerDay,pendingKg+outMass,'selected boundary');
 return {status:'PREVIEW',scope:SCOPE,schema:'openenviro-owned-ad-report-v1',basis:b,adPlanSha256:await projectSha256(raw),destination:d,adInput,result,residualByComponent,reactorLedger:{unit:'kg/day',inputKgPerDay:inMass,externalWaterKgPerDay:adInput.addedWaterKgPerDay,outputs,outputKgPerDay:outMass,massResidualKgPerDay:inMass-outMass,elementInputKgPerDay:elementIn,elementOutputKgPerDay:elementOut},selectedBoundary:{selectedWetKgPerDay:selectedKg,otherUnprocessedWetKgPerDay:pendingKg,outsideSelectionWetKgPerDay:outsideKg,externalWaterKgPerDay:adInput.addedWaterKgPerDay,reactorOutputKgPerDay:outMass,residualKgPerDay:selectedKg+adInput.addedWaterKgPerDay-pendingKg-outMass},otherUnprocessed:other,annual:null,application:'NOT_APPLIED',authenticity:'NOT_ESTABLISHED',limitations:['ONE_OWNED_AD_DESTINATION_ONLY','PRE_COMBUSTION_REACTOR_BOUNDARY','DECLARED_VS_AND_CHONS_NOT_INFERRED','CAPACITY_LIMIT_IS_WET_INTAKE_NOT_SLURRY_OR_VERIFIED_DESIGN','NO_ANNUAL_PROCESS_ESTIMATE','NO_DIGESTATE_REUSE_OR_PRODUCT_CREDIT','NO_OTHER_PROCESS_TRANSFORMATION','SEPARATE_REPORTS_ARE_ALTERNATIVES_NOT_ADDITIVE']};
}
async function inputFile(path,max){const s=await lstat(path);need(s.isFile()&&!s.isSymbolicLink()&&s.size<=max,'Invalid input file or size');const f=await open(path,'r');try{const b=Buffer.alloc(max+1);let n=0;while(n<b.length){const {bytesRead}=await f.read(b,n,b.length-n,null);if(!bytesRead)break;n+=bytesRead;}need(n<=max,'Input grew beyond size limit');return b.subarray(0,n);}finally{await f.close();}}
async function main(){const [cmd,a,r,c,i,target,...args]=process.argv.slice(2);need(['inspect','preview'].includes(cmd)&&a&&r&&c&&i&&target&&(args.length===0||(args.length===2&&args[0]==='--out')),'Usage: owned_ad.mjs inspect ARCHIVE ROUTING CONNECTED INTAKE DESTINATION [--out FILE] | preview ARCHIVE ROUTING CONNECTED INTAKE AD_PLAN [--out FILE]');const files=[await inputFile(a,1048576),await inputFile(r,LIMIT),await inputFile(c,LIMIT),await inputFile(i,LIMIT)];const report=cmd==='preview'?await previewOwnedAd(...files,await inputFile(target,LIMIT)):await inspectOwnedAd(...files,target);const data=Buffer.from(JSON.stringify(report)+'\n');need(data.length<=4*1024*1024,'Report size limit');if(args.length)await writeFile(args[1],data,{flag:'wx'});else process.stdout.write(data);}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))try{await main();}catch(error){console.error('OWNED AD STOP:',error.message);process.exitCode=1;}
