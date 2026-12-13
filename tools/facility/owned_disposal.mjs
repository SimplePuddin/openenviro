/** OE-210 bounded WtE and direct landfill receiving preview. No operational design. */
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {lstat,open,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {previewIntake} from './terminal_intake.mjs';
import {previewOwnedBiological} from './owned_compost.mjs';
import {decodePlan,ownMaterialBytes} from '../studios/material-routing.mjs';
import {projectSha256} from '../../packages/core/src/projectArchiveFormat.ts';
import {calculateWasteToEnergy} from '../../packages/core/src/wasteToEnergy.ts';
import {calculateLandfillCapacitySchedule} from '../../packages/core/src/landfillCapacity.ts';
const LIMIT=524288,SCHEMA='openenviro-owned-disposal-plan-v1',SCOPE='PROJECT_BOUND_OWNED_DISPOSAL_DESIGN_DAY',ELEMENTS=['C','H','O','N','S','P'];
const paths=['packages/core/src/wasteToEnergy.ts','packages/core/src/landfillCapacity.ts','packages/python/src/openenviro/waste_to_energy.py','packages/python/src/openenviro/landfill.py'];
const hash=x=>createHash('sha256').update(x).digest('hex');
export const DISPOSAL_MODEL_FINGERPRINT='sha256:'+hash(paths.map(p=>p+':'+hash(readFileSync(new URL('../../'+p,import.meta.url),'utf8').replace(/\r\n/g,'\n'))+'\n').join(''));
const need=(ok,message)=>{if(!ok)throw new RangeError(message);};
function exact(x,keys,label){need(x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)),'Unexpected fields: '+label);return x;}
function num(x,min=0,max=1e9){need(typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max,'Invalid disposal quantity');return x===0?0:x;}
function source(s){exact(s,['kind','citation'],'provenance');need(['SYNTHETIC','ASSUMPTION','PUBLISHED','MEASURED'].includes(s.kind)&&typeof s.citation==='string'&&/[^\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]/u.test(s.citation)&&[...s.citation].length<=512&&!/[\x00-\x1f\x7f]/.test(s.citation)&&![...s.citation].some(c=>c.length===1&&c.charCodeAt(0)>=0xd800&&c.charCodeAt(0)<=0xdfff),'Explicit disposal provenance required');}
function close(a,b,label){need(Number.isFinite(a)&&Number.isFinite(b)&&(a===0)===(b===0)&&Math.abs(a-b)<=1e-10*Math.max(Math.abs(a),Math.abs(b)),'Owned disposal balance: '+label);}
const sum=xs=>xs.reduce((a,b)=>a+b,0),wh=2*1.008/18.016,wo=16/18.016;
const vector=fn=>Object.fromEntries(ELEMENTS.map(e=>[e,fn(e)]));
const basis=r=>({...r.basis,intakePlanSha256:r.intakePlanSha256,disposalModelFingerprint:DISPOSAL_MODEL_FINGERPRINT});
const inputs=(a,r,c,i)=>[ownMaterialBytes(a,1048576),ownMaterialBytes(r,LIMIT),ownMaterialBytes(c,LIMIT),ownMaterialBytes(i,LIMIT)];
function select(r,id,kind){const d=r.destinations.find(x=>x.id===id&&x.kind===kind);need(d,'Unknown or wrong owned '+kind+' destination');return d;}
const elementInventory=v=>vector(e=>v.elementMasses[e]+(e==='H'?v.waterMass*wh:e==='O'?v.waterMass*wo:0));
const OP=['capacityKgPerHour','scheduledHoursPerDay','availabilityFraction','minimumWasteLhvMjPerKg','excessAirRatio','boilerEfficiency','electricFractionOfRecovered','heatFractionOfRecovered','heatUtilizationFraction','auxElectricKwhPerDay','flyAshFraction','flyAshCaptureFraction','source'];
const ASH_POLICY='CHONS_ONLY_P_AND_UNCHARACTERIZED_INERT_NO_CHLORINE_ASSUMED';
export async function inspectOwnedDisposal(a,r,c,i,thermalId,landfillId){const intake=await previewIntake(...inputs(a,r,c,i)),b=basis(intake);return {status:'PLAN_REQUIRED',scope:SCOPE,basis:b,thermalDestination:select(intake,thermalId,'THERMAL'),landfillDestination:select(intake,landfillId,'LANDFILL'),planTemplate:{schema:SCHEMA,basis:b,thermalDestinationId:thermalId,landfillDestinationId:landfillId,thermal:{ashPolicy:null,heatingValue:null,fossilCarbonFraction:null,source:null,operation:null},landfill:null}};}
function thermalScreen(d,p){
 exact(p,['ashPolicy','heatingValue','fossilCarbonFraction','source','operation'],'thermal');need(p.ashPolicy===ASH_POLICY,'Explicit inert P and unknown dry inventory screening assumption required');source(p.source);exact(p.operation,OP,'operation');source(p.operation.source);
 const v=d.daily,wet=num(v.wetMass),dry=num(v.dryMass),water=num(v.waterMass),inert=v.elementMasses.P+v.uncharacterizedDryMass;
 need(wet>0&&dry>0&&wet*1000<=1e9,'Positive owned wet and dry thermal feed required');close(wet,dry+water,'wet basis');close(dry,sum(ELEMENTS.map(e=>v.elementMasses[e]))+v.uncharacterizedDryMass,'dry basis');
 const feed={id:d.id,wetKgPerDay:wet*1000,moistureFraction:water/wet,dry:{...Object.fromEntries(ELEMENTS.slice(0,5).map(e=>[e,v.elementMasses[e]/dry])),Cl:0,ash:inert/dry},fossilCarbonFraction:p.fossilCarbonFraction,heatingValue:p.heatingValue,source:p.source};
 const result=calculateWasteToEnergy({feeds:[feed],auxiliaryFuel:null,...p.operation,calciumHydroxideKgPerDay:0,hclCaptureFraction:0,so2CaptureFraction:0});
 need(result.throughput.unprocessedWetKgPerDay===0,'Owned thermal throughput below allocated intake; revise allocation');
 close(result.feeds[0].dryKgPerDay,dry*1000,'engine dry');close(result.feeds[0].waterKgPerDay,water*1000,'engine water');
 const q=result.cleaning,g=q.stackGas,air=result.combustion.dryAirKgPerDay/1000,o2=result.combustion.theoreticalOxygenKgPerDay*p.operation.excessAirRatio/1000,n2=air-o2;
 const ash=(q.bottomAshKgPerDay+q.dryCleaningResidueKgPerDay+q.stackDustKgPerDay)/1000;close(ash,inert,'inert ash');
 const ei=elementInventory(v);ei.O+=o2;ei.N+=n2;
 const eo={C:g.co2KgPerDay/1000*12.01/44.01,H:g.waterVaporKgPerDay/1000*wh,O:(g.co2KgPerDay/1000*32/44.01+g.waterVaporKgPerDay/1000*wo+g.so2KgPerDay/1000*32/64.06+g.oxygenKgPerDay/1000),N:g.nitrogenKgPerDay/1000,S:g.so2KgPerDay/1000*32.06/64.06,P:v.elementMasses.P};
 for(const e of ELEMENTS)close(ei[e],eo[e],'thermal '+e);
 const outputs={stackGasTonnesPerDay:q.stackGasKgPerDay/1000,bottomAshTonnesPerDay:q.bottomAshKgPerDay/1000,capturedDryAshTonnesPerDay:q.dryCleaningResidueKgPerDay/1000,stackDustTonnesPerDay:q.stackDustKgPerDay/1000},input=wet+air,output=sum(Object.values(outputs));close(input,output,'thermal mass');
 return {destinationId:d.id,declared:p,feed,result,ledger:{unit:'t/day',externalDryAirTonnesPerDay:air,externalOxygenTonnesPerDay:o2,externalNitrogenTonnesPerDay:n2,inputTonnesPerDay:input,outputs,outputTonnesPerDay:output,massResidualTonnesPerDay:input-output,elementInputTonnesPerDay:ei,elementOutputTonnesPerDay:eo,inertAshTonnesPerDay:ash,phosphorusInAshTonnesPerDay:v.elementMasses.P}};
}
function landfillScreen(d,p,b){exact(p,['compactedDensity','coverFractionOfWasteVolume','reserveFraction','availableAirspace','source'],'landfill');source(p.source);num(p.compactedDensity,1e-6,100);num(p.coverFractionOfWasteVolume,0,100);num(p.reserveFraction,0,100);if(p.availableAirspace!==null)num(p.availableAirspace,0,1e15);
 const annual=d.annual===null?null:calculateLandfillCapacitySchedule([{year:b.designYear,annualLandfill:d.annual.wetMass,compactedDensity:p.compactedDensity,coverFractionOfWasteVolume:p.coverFractionOfWasteVolume}],{reserveFraction:p.reserveFraction,...(p.availableAirspace===null?{}:{availableAirspace:p.availableAirspace})});
 if(annual){close(annual.totalLandfillMass,d.daily.wetMass*b.representedDays,'landfill annual');close(annual.wasteVolume*p.compactedDensity,annual.totalLandfillMass,'landfill volume');close(annual.occupiedVolume,annual.wasteVolume+annual.coverVolume,'cover volume');}
 return {destinationId:d.id,declared:p,directStoredDaily:d.daily,annualAirspaceStatus:annual===null?'REPEAT_ASSUMPTION_REQUIRED':'REPRESENTED_DESIGN_YEAR_ONLY',annualAirspace:annual,elementStoredTonnesPerDay:elementInventory(d.daily)};
}
export async function previewOwnedDisposal(a,r,c,i,plan,ad=null,compost=null){
 const files=inputs(a,r,c,i),raw=ownMaterialBytes(plan,LIMIT),adRaw=ad===null?null:ownMaterialBytes(ad,LIMIT),coRaw=compost===null?null:ownMaterialBytes(compost,LIMIT);need((adRaw===null)===(coRaw===null),'Both biological plans required together');
 const p=exact(decodePlan(raw),['schema','basis','thermalDestinationId','landfillDestinationId','thermal','landfill'],'disposal plan');need(p.schema===SCHEMA,'Unsupported owned disposal plan');
 const intake=await previewIntake(...files),b=basis(intake);exact(p.basis,Object.keys(b),'basis');need(Object.keys(b).every(k=>p.basis[k]===b[k]),'Stale owned disposal basis');
 const td=select(intake,p.thermalDestinationId,'THERMAL'),ld=select(intake,p.landfillDestinationId,'LANDFILL');
 const thermal=thermalScreen(td,p.thermal),landfill=landfillScreen(ld,p.landfill,b),bio=adRaw===null?null:await previewOwnedBiological(...files,adRaw,coRaw);
 const ids=[td.id,ld.id,...(bio?[bio.ad.destinationId,bio.compost.destinationId]:[])];need(new Set(ids).size===ids.length,'Duplicate owned process destination');
 const otherUnprocessed=intake.destinations.filter(x=>!ids.includes(x.id)).map(x=>({id:x.id,kind:x.kind,daily:x.daily}));
 const tl=thermal.ledger,al=bio?.ad.ledger,cl=bio?.compost.ledger,externalWater=bio?.selectedBoundary.externalWaterTonnesPerDay??0,oxygen=bio?.selectedBoundary.externalConsumedOxygenTonnesPerDay??0;
 const selected=intake.closure.selected,ei=elementInventory(selected);ei.H+=externalWater*wh;ei.O+=externalWater*wo+oxygen+tl.externalOxygenTonnesPerDay;ei.N+=tl.externalNitrogenTonnesPerDay;
 const eo=vector(e=>tl.elementOutputTonnesPerDay[e]+landfill.elementStoredTonnesPerDay[e]+(al?al.elementOutputKgPerDay[e]/1000:0)+(cl?cl.elementOutputTonnesPerDay[e]:0)+sum(otherUnprocessed.map(x=>elementInventory(x.daily)[e])));
 for(const e of ELEMENTS)close(ei[e],eo[e],'joint '+e);
 const outputs={thermalTonnesPerDay:tl.outputTonnesPerDay,directStoredTonnesPerDay:ld.daily.wetMass,adReactorTonnesPerDay:al?al.outputKgPerDay/1000:0,compostReactionTonnesPerDay:cl?cl.outputTonnesPerDay:0,pendingTonnesPerDay:sum(otherUnprocessed.map(x=>x.daily.wetMass))};
 const input=selected.wetMass+externalWater+oxygen+tl.externalDryAirTonnesPerDay,output=sum(Object.values(outputs));close(input,output,'joint selected mass');
 return {schema:'openenviro-owned-disposal-report-v1',status:'PREVIEW',scope:bio?'PROJECT_BOUND_OWNED_FOUR_PROCESS_DESIGN_DAY':SCOPE,basis:b,disposalPlanSha256:await projectSha256(raw),thermal,landfill,biological:bio?{ad:bio.ad,compost:bio.compost}:null,otherUnprocessed,selectedBoundary:{unit:'t/day',selectedWetTonnesPerDay:selected.wetMass,outsideSelectionWetTonnesPerDay:intake.closure.outsideSelectionWetMass,externalWaterTonnesPerDay:externalWater,externalConsumedOxygenTonnesPerDay:oxygen,externalDryAirTonnesPerDay:tl.externalDryAirTonnesPerDay,inputTonnesPerDay:input,outputs,outputTonnesPerDay:output,massResidualTonnesPerDay:input-output,elementInputTonnesPerDay:ei,elementOutputTonnesPerDay:eo},annualProcess:null,application:'NOT_APPLIED',authenticity:'NOT_ESTABLISHED',limitations:['CONCEPTUAL_WTE_COMPLETE_OXIDATION','INERT_P_AND_UNKNOWN_DRY_NO_CHLORINE_ASSUMED','NO_AUXILIARY_FUEL_OR_CHEMICAL_SCRUBBING','ASH_AND_BIOLOGICAL_OUTPUTS_NOT_ROUTED','DIRECT_LANDFILL_STORAGE_NOT_GAS_OR_LEACHATE_MODEL','COVER_AND_RESERVE_VOLUME_ONLY','NO_ANNUAL_PROCESS_ESTIMATE','NO_SITE_OR_EMISSION_COMPLIANCE']};
}
async function inputFile(path,max){const s=await lstat(path);need(s.isFile()&&!s.isSymbolicLink()&&s.size<=max,'Invalid input file or size');const f=await open(path,'r');try{const b=Buffer.alloc(max+1);let n=0;while(n<b.length){const {bytesRead}=await f.read(b,n,b.length-n,null);if(!bytesRead)break;n+=bytesRead;}need(n<=max,'Input grew beyond size limit');return b.subarray(0,n);}finally{await f.close();}}
async function main(){const [cmd,a,r,c,i,target,...rest]=process.argv.slice(2);need(['inspect','preview','joint'].includes(cmd)&&a&&r&&c&&i&&target,'Usage: owned_disposal.mjs inspect ARCHIVE ROUTING CONNECTED INTAKE THERMAL_ID LANDFILL_ID | preview ... PLAN | joint ... PLAN AD_PLAN COMPOST_PLAN [--out FILE]');const args=rest.slice(),extra=cmd==='inspect'?[args.shift()]:cmd==='joint'?[args.shift(),args.shift()]:[];need(extra.every(Boolean)&&(args.length===0||(args.length===2&&args[0]==='--out')),'Invalid arguments');const files=[await inputFile(a,1048576),await inputFile(r,LIMIT),await inputFile(c,LIMIT),await inputFile(i,LIMIT)];const report=cmd==='inspect'?await inspectOwnedDisposal(...files,target,extra[0]):await previewOwnedDisposal(...files,await inputFile(target,LIMIT),...(cmd==='joint'?await Promise.all(extra.map(x=>inputFile(x,LIMIT))):[]));const data=Buffer.from(JSON.stringify(report)+'\n');need(data.length<=4*1024*1024,'Report size limit');if(args.length)await writeFile(args[1],data,{flag:'wx'});else process.stdout.write(data);}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))try{await main();}catch(error){console.error('OWNED DISPOSAL STOP:',error.message);process.exitCode=1;}
