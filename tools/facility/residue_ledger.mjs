/** Pure owned-residue ledger. Browser and source CLI share this exact evaluator. */
export const RESIDUE_SCHEMA='openenviro-owned-residue-plan-v1';
export const RESIDUE_IDS=['digestate','compost-reaction-remainder','bottom-ash','captured-ash'];
const ELEMENTS=['C','H','O','N','S','P'];
const PPM=1000000, POLICY='UNIFORM_INERT_ASH_P_SPLIT_SCREENING_ONLY';
const need=(ok,message)=>{if(!ok)throw new RangeError(message);};
const vec=fn=>Object.fromEntries(ELEMENTS.map(e=>[e,fn(e)]));
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const exact=(x,keys,label)=>{need(x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)),'Unexpected fields: '+label);return x;};
function quantity(x,max=1e15){need(typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=max,'Invalid residue quantity');return x===0?0:x;}
function text(x){need(typeof x==='string'&&[...x].length<=512&&/[^\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]/u.test(x)&&!/[\x00-\x1f\x7f]/.test(x)&&![...x].some(c=>c.length===1&&c.charCodeAt(0)>=0xd800&&c.charCodeAt(0)<=0xdfff),'Explicit residue assumption required');}
const tolerance=(a,b)=>1e-9+1e-10*Math.max(Math.abs(a),Math.abs(b));
function close(a,b,label){need(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tolerance(a,b),'Residue balance: '+label);}
function subtract(a,b){const x=a-b;need(x>=0||Math.abs(x)<=tolerance(a,b),'Negative residue inventory');return quantity(Math.max(0,x));}
function scale(a,f){const v=quantity(a*f);need(a===0||f===0||v>0,'Positive residue inventory underflow');return v;}
function parcel(id,mass,elements){mass=quantity(mass);for(const e of ELEMENTS)quantity(elements[e]);const known=sum(Object.values(elements));need(known<=mass||Math.abs(known-mass)<=tolerance(known,mass),'Element inventory exceeds parcel mass');return {id,wetTonnesPerDay:mass,elementsTonnesPerDay:elements,uncharacterizedTonnesPerDay:subtract(mass,known)};}
function total(id,rows){return parcel(id,sum(rows.map(x=>x.wetTonnesPerDay)),vec(e=>sum(rows.map(x=>x.elementsTonnesPerDay[e]))));}
function split(row,ppm){const f=ppm/PPM,a=parcel(row.id,scale(row.wetTonnesPerDay,f),vec(e=>scale(row.elementsTonnesPerDay[e],f))),b=parcel(row.id,scale(row.wetTonnesPerDay,1-f),vec(e=>scale(row.elementsTonnesPerDay[e],1-f)));close(a.wetTonnesPerDay+b.wetTonnesPerDay,row.wetTonnesPerDay,'split mass');for(const e of ELEMENTS)close(a.elementsTonnesPerDay[e]+b.elementsTonnesPerDay[e],row.elementsTonnesPerDay[e],'split '+e);return [a,b];}
const gas=(id,m,formula)=>parcel(id,m,vec(e=>m*(formula[e]??0)/sum(Object.values(formula))));
const co2={C:12.01,O:32},ch4={C:12.01,H:4*1.008},nh3={N:14.01,H:3*1.008},h2s={S:32.06,H:2*1.008};
const wetElements=v=>vec(e=>v.elementMasses[e]+(e==='H'?v.waterMass*2*1.008/18.016:e==='O'?v.waterMass*16/18.016:0));
function remainder(id,m,all,removed){return parcel(id,m,vec(e=>subtract(all[e],removed.elementsTonnesPerDay[e])));}
function sumMatches(rows,m,elements){const t=total('boundary',rows);close(t.wetTonnesPerDay,m,'boundary mass');for(const e of ELEMENTS)close(t.elementsTonnesPerDay[e],elements[e],'boundary '+e);return t;}
/** Only used with an exact four-process replay and its already validated intake declaration. */
export function createResidueContext(r,intake,fingerprint){
 need(r.scope==='PROJECT_BOUND_OWNED_FOUR_PROCESS_DESIGN_DAY'&&r.status==='PREVIEW'&&r.application==='NOT_APPLIED','Full four-process preview required');
 const a=r.biological.ad.ledger,c=r.biological.compost.ledger,t=r.thermal.ledger,l=r.landfill,s=r.selectedBoundary;
 const ag=total('ad-gas',[gas('methane',a.outputs.methaneKgPerDay/1000,ch4),gas('carbon-dioxide',a.outputs.carbonDioxideKgPerDay/1000,co2),gas('separate-ammonia',a.outputs.separateAmmoniaEquivalentKgPerDay/1000,nh3),gas('separate-sulfide',a.outputs.separateSulfideEquivalentKgPerDay/1000,h2s)]);
 const dg=remainder(RESIDUE_IDS[0],a.outputs.digestateKgPerDay/1000,vec(e=>a.elementOutputKgPerDay[e]/1000),ag);
 sumMatches([dg,ag],a.outputKgPerDay/1000,vec(e=>a.elementOutputKgPerDay[e]/1000));
 const cg=total('compost-gas',[gas('carbon-dioxide',c.outputs.carbonDioxideTonnesPerDay,co2),gas('ammonia',c.outputs.ammoniaEquivalentTonnesPerDay,nh3)]);
 const cr=remainder(RESIDUE_IDS[1],c.outputs.remainingDryTonnesPerDay+c.outputs.freeWaterTonnesPerDay,c.elementOutputTonnesPerDay,cg);
 sumMatches([cr,cg],c.outputTonnesPerDay,c.elementOutputTonnesPerDay);
 const ash=t.inertAshTonnesPerDay,ph=t.phosphorusInAshTonnesPerDay;
 const ashParcel=(id,m)=>parcel(id,m,vec(e=>e==='P'&&ash>0?scale(ph,m/ash):0));
 const bottom=ashParcel(RESIDUE_IDS[2],t.outputs.bottomAshTonnesPerDay),captured=ashParcel(RESIDUE_IDS[3],t.outputs.capturedDryAshTonnesPerDay),dust=ashParcel('stack-dust',t.outputs.stackDustTonnesPerDay);
 const allAsh=total('ash',[bottom,captured,dust]);close(allAsh.wetTonnesPerDay,ash,'ash mass');close(allAsh.elementsTonnesPerDay.P,ph,'ash phosphorus');
 const tg=remainder('stack-gas',t.outputs.stackGasTonnesPerDay,t.elementOutputTonnesPerDay,allAsh);sumMatches([bottom,captured,dust,tg],t.outputTonnesPerDay,t.elementOutputTonnesPerDay);
 const direct=parcel('direct-landfill',l.directStoredDaily.wetMass,l.elementStoredTonnesPerDay);
 const pending=r.otherUnprocessed.map(x=>({...parcel('pending:'+x.id,x.daily.wetMass,wetElements(x.daily)),kind:x.kind}));
 const transferable=[dg,cr,bottom,captured],other=[ag,cg,tg,dust,...pending];
 const boundary=sumMatches([direct,...transferable,...other],s.inputTonnesPerDay,s.elementInputTonnesPerDay);
 const destination=intake.destinations.find(x=>x.id===l.destinationId&&x.kind==='LANDFILL');need(destination,'Missing receiving destination');
 const basis={...r.basis,disposalPlanSha256:r.disposalPlanSha256,adPlanSha256:r.biological.ad.planSha256,compostPlanSha256:r.biological.compost.planSha256,residueModelFingerprint:fingerprint};
 return {basis,transferable,other,direct,boundary,landfill:{destinationId:l.destinationId,capacityWetTonnesPerDay:destination.capacityWetTonnesPerDay,...l.declared,directAnnualAirspace:l.annualAirspace,repeatDays:l.annualAirspace===null?null:r.basis.representedDays},summary:{selectedWetTonnesPerDay:s.selectedWetTonnesPerDay,outsideSelectionWetTonnesPerDay:s.outsideSelectionWetTonnesPerDay,externalWaterTonnesPerDay:s.externalWaterTonnesPerDay,externalConsumedOxygenTonnesPerDay:s.externalConsumedOxygenTonnesPerDay,externalDryAirTonnesPerDay:s.externalDryAirTonnesPerDay,methaneNm3PerDay:r.biological.ad.methaneNm3PerDay,compostMoistureFraction:r.biological.compost.initialMoistureFraction,compostCarbonNitrogenRatio:r.biological.compost.initialCarbonNitrogenRatio,netElectricKwhPerDay:r.thermal.result.energy.netElectricKwhPerDay}};
}
export function residueTemplate(context){return {schema:RESIDUE_SCHEMA,basis:{...context.basis},ashPolicy:POLICY,receivingDestinationId:context.landfill.destinationId,source:'',repeatAssumption:null,allocations:context.transferable.map(x=>({id:x.id,storagePartsPerMillion:0,compactedDensity:null}))};}
export function percentToPpm(raw){need(typeof raw==='string'&&/^\d{1,3}(?:[.,]\d{1,4})?$/.test(raw.trim()),'Enter 0–100 percent (up to four decimals)');const [whole,part='']=raw.trim().replace(',','.').split('.');const n=Number(whole)*10000+Number(part.padEnd(4,'0'));need(n>=0&&n<=PPM,'Percentage outside 0–100');return n;}
export function densityFromText(raw){need(typeof raw==='string'&&/^\d{1,3}(?:[.,]\d{1,6})?$/.test(raw.trim()),'Enter density in t/m3 (decimal point or comma)');const v=Number(raw.replace(',','.'));need(v>=1e-6&&v<=100,'Density outside 0.000001–100 t/m3');return v;}
export function previewResiduePlan(context,p){
 exact(p,['schema','basis','ashPolicy','receivingDestinationId','source','repeatAssumption','allocations'],'residue plan');need(p.schema===RESIDUE_SCHEMA&&p.ashPolicy===POLICY,'Explicit ash phosphorus partition assumption required');
 exact(p.basis,Object.keys(context.basis),'basis');need(Object.keys(context.basis).every(k=>context.basis[k]===p.basis[k]),'Stale or mismatched residue basis');need(p.receivingDestinationId===context.landfill.destinationId,'Wrong receiving destination');text(p.source);
 const days=context.landfill.repeatDays,repeat=p.repeatAssumption!==null;if(repeat){text(p.repeatAssumption);need(Number.isSafeInteger(days)&&days>0&&days<=366,'Upstream represented-year repeat required');}
 need(Array.isArray(p.allocations)&&p.allocations.length===RESIDUE_IDS.length,'Exactly four ordered residue allocations required');
 const rows=context.transferable.map((x,j)=>{const a=exact(p.allocations[j],['id','storagePartsPerMillion','compactedDensity'],'allocation');need(a.id===x.id&&a.id===RESIDUE_IDS[j],'Wrong or duplicate residue allocation');const n=a.storagePartsPerMillion;need(Number.isSafeInteger(n)&&n>=0&&n<=PPM,'Invalid integer ppm allocation');if(a.compactedDensity!==null){quantity(a.compactedDensity,100);need(a.compactedDensity>=1e-6,'Positive declared density required');}if(repeat&&n>0&&x.wetTonnesPerDay>0)need(a.compactedDensity!==null,'Density required for every stored residue in annual repeat');const [stored,remaining]=split(x,n);return {id:x.id,available:x,stored,remaining,compactedDensity:a.compactedDensity,storagePartsPerMillion:n};});
 const landfill=total('combined-landfill',[context.direct,...rows.map(x=>x.stored)]),remaining=total('unallocated-residues',rows.map(x=>x.remaining)),other=total('other-boundary',context.other),totalOut=sumMatches([landfill,remaining,other],context.boundary.wetTonnesPerDay,context.boundary.elementsTonnesPerDay);
 const cap=context.landfill.capacityWetTonnesPerDay,margin=cap===null?null:cap-landfill.wetTonnesPerDay;const intakeStatus=margin===null?'UNKNOWN':margin>=0?'WITHIN_DECLARED_LIMIT':'EXCEEDS_DECLARED_LIMIT';
 let annual=null;if(repeat){const directVolume=scale(context.direct.wetTonnesPerDay,days)/context.landfill.compactedDensity;const residueVolumes=rows.map(x=>({id:x.id,wasteVolume:x.stored.wetTonnesPerDay===0?0:scale(x.stored.wetTonnesPerDay,days)/x.compactedDensity}));const wasteVolume=quantity(directVolume+sum(residueVolumes.map(x=>x.wasteVolume))),coverVolume=scale(wasteVolume,context.landfill.coverFractionOfWasteVolume),occupiedVolume=quantity(wasteVolume+coverVolume),reserveVolume=scale(occupiedVolume,context.landfill.reserveFraction),targetAirspace=quantity(occupiedVolume+reserveVolume),availableAirspace=context.landfill.availableAirspace;
 annual={representedDays:days,designYear:context.basis.designYear,annualStoredTonnes:scale(landfill.wetTonnesPerDay,days),directWasteVolume:directVolume,residueVolumes,wasteVolume,coverVolume,occupiedVolume,reserveVolume,targetAirspace,availableAirspace,occupiedMargin:availableAirspace===null?null:availableAirspace-occupiedVolume,targetMargin:availableAirspace===null?null:availableAirspace-targetAirspace};}
 return {schema:'openenviro-owned-residue-report-v1',scope:'PROJECT_BOUND_SECONDARY_STORAGE_SCREENING',status:'PREVIEW',application:'NOT_APPLIED',authenticity:'NOT_ESTABLISHED',basis:{...context.basis},plan:JSON.parse(JSON.stringify(p)),summary:context.summary,rows,other:context.other,direct:context.direct,landfill,remaining,boundary:{input:context.boundary,output:totalOut,massResidualTonnesPerDay:context.boundary.wetTonnesPerDay-totalOut.wetTonnesPerDay},receiving:{capacityWetTonnesPerDay:cap,marginTonnesPerDay:margin,intakeStatus,directAnnualAirspace:context.landfill.directAnnualAirspace},annual,annualProcess:null,limitations:['SECONDARY_STORAGE_SCENARIO_ONLY','NO_RESIDUE_CLASSIFICATION_OR_SITE_ACCEPTANCE','ASH_P_UNIFORM_INERT_SPLIT_ASSUMPTION','NO_MATURE_COMPOST_YIELD','NO_GAS_OR_STACK_DUST_TRANSFER','NO_ANNUAL_PROCESS_ENERGY_OR_GAS_ESTIMATE','OUTSIDE_SELECTION_NOT_ALLOCATED','NOT_APPLIED']};
}
