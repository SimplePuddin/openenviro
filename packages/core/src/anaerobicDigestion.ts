/** Conceptual steady-state anaerobic digestion, not a kinetic or safety design.
 * Daily masses are kg/day. All fractions and physical assumptions are explicit.
 * CHONS is the composition of the eligible VS substrate, not bulk wet waste.
 * Normal gas: ideal dry gas, 0 degC, 101.325 kPa; CH4 and CO2 only.
 */
export const AD_MODEL_ID = 'explicit-chons-ad-screening-v1';
export const AD_MODEL_VERSION = '1.0.0';
export const AD_NORMAL_MOLAR_VOLUME = 22.414; // m3/kmol, rounded ideal gas
export const AD_ELEMENTS = ['C','H','O','N','S'] as const;
export type AdElement = typeof AD_ELEMENTS[number];
export type AdSource = {kind:'SYNTHETIC'|'ASSUMPTION'|'PUBLISHED'|'MEASURED';citation:string};
export type AdFeed = {
  id:string;wetKgPerDay:number;totalSolidsFraction:number;volatileFractionOfSolids:number;
  degradableFractionOfVs:number;conversionFraction:number;
  substrate:Record<AdElement,number>;source:AdSource;
};
export type AdInput = {
  feeds:AdFeed[];addedWaterKgPerDay:number;slurryDensityKgPerM3:number;
  minHrtDays:number;maxOlrKgVsPerM3Day:number;workingVolumeFraction:number;
  regime:'MESOPHILIC'|'THERMOPHILIC';inletTempC:number;reactorTempC:number;
  slurryHeatCapacityKjPerKgK:number;heatLossKwhPerDay:number;auxElectricKwhPerDay:number;
  gasCaptureFraction:number;chpFractionOfCaptured:number;flareFractionOfCaptured:number;
  chpDestructionFraction:number;flareDestructionFraction:number;
  methaneLhvKwhPerNm3:number;chpElectricEfficiency:number;chpHeatEfficiency:number;
  ammoniaRetainedFraction:number;sulfideRetainedFraction:number;
  cakeSolidsFraction:number;cakeWaterFraction:number;cakeSolutesFraction:number;
  source:AdSource;
};
const atomic = {C:12.01,H:1.008,O:16,N:14.01,S:32.06};
const feedKeys=['id','wetKgPerDay','totalSolidsFraction','volatileFractionOfSolids','degradableFractionOfVs','conversionFraction','substrate','source'];
const inputKeys=['feeds','addedWaterKgPerDay','slurryDensityKgPerM3','minHrtDays','maxOlrKgVsPerM3Day','workingVolumeFraction','regime','inletTempC','reactorTempC','slurryHeatCapacityKjPerKgK','heatLossKwhPerDay','auxElectricKwhPerDay','gasCaptureFraction','chpFractionOfCaptured','flareFractionOfCaptured','chpDestructionFraction','flareDestructionFraction','methaneLhvKwhPerNm3','chpElectricEfficiency','chpHeatEfficiency','ammoniaRetainedFraction','sulfideRetainedFraction','cakeSolidsFraction','cakeWaterFraction','cakeSolutesFraction','source'];
export const AD_LIMITS = Object.freeze({feeds:30, massKgPerDay:1e9, volumeM3:1e12, energyKwhPerDay:1e12, minPositive:1e-9});
function obj(x:unknown,keys:readonly string[],label:string):void {
  if(x===null||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x))||Reflect.ownKeys(x).length!==keys.length||!keys.every(k=>Object.hasOwn(x,k)&&Object.getOwnPropertyDescriptor(x,k)?.get===undefined&&Object.getOwnPropertyDescriptor(x,k)?.set===undefined))throw new RangeError(label+': exact fields required');
}
function num(x:unknown,lo:number,hi:number,label:string):number {
  if(typeof x!=='number'||!Number.isFinite(x)||x<lo||x>hi||(x>0&&x<1e-12))throw new RangeError(label+': outside bounds');
  return x===0?0:x;
}
function frac(x:unknown,label:string):number{return num(x,0,1,label);}
function positive(x:unknown,hi:number,label:string):number{return num(x,AD_LIMITS.minPositive,hi,label);}
function string(x:unknown,max:number,label:string):string {
  if(typeof x!=='string'||!x.trim()||x.length>max||/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(x))throw new RangeError(label+': invalid text');
  return x;
}
function source(x:AdSource):void {
  obj(x,['kind','citation'],'source');
  if(!['SYNTHETIC','ASSUMPTION','PUBLISHED','MEASURED'].includes(x.kind))throw new RangeError('source kind');
  string(x.citation,2000,'citation');
}
function sum(xs:readonly number[]):number{return xs.reduce((a,b)=>a+b,0);}
function close(a:number,b:number,label:string):void {
  if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>1e-8*Math.max(1,Math.abs(a),Math.abs(b)))throw new RangeError(label+': balance failed');
}
function remainder(total:number,used:number,label:string):number {
  if(used>total+1e-10*Math.max(Math.abs(total),Math.abs(used)))throw new RangeError(label+': insufficient inventory');
  return Math.max(0,total-used);
}
function ratio(a:number,b:number):number|null{return b===0?null:a/b;}
function validateFeed(f:AdFeed):void {
  obj(f,feedKeys,'feed');string(f.id,160,'feed ID');num(f.wetKgPerDay,0,AD_LIMITS.massKgPerDay,'wet mass');
  for(const key of ['totalSolidsFraction','volatileFractionOfSolids','degradableFractionOfVs','conversionFraction'] as const)frac(f[key],key);
  obj(f.substrate,AD_ELEMENTS,'CHONS substrate');for(const e of AD_ELEMENTS)frac(f.substrate[e],e);
  if(Math.abs(sum(AD_ELEMENTS.map(e=>f.substrate[e]))-1)>1e-10||f.substrate.C<=0)throw new RangeError('CHONS fractions must sum to one and contain carbon');
  source(f.source);
}
function stoich(kg:number,c:AdFeed['substrate']){
  const a=kg*c.C/atomic.C,b=kg*c.H/atomic.H,o=kg*c.O/atomic.O,n=kg*c.N/atomic.N,s=kg*c.S/atomic.S;
  const rawCh4=a/2+b/8-o/4-3*n/8-s/4,rawCo2=a/2-b/8+o/4+3*n/8+s/4;
  const tolerance=1e-12*Math.max(a,b,o,n,s);
  if(rawCh4 < -tolerance||rawCo2 < -tolerance)throw new RangeError('Negative gas coefficient: outside CHONS stoichiometric model');
  const ch4=Math.abs(rawCh4)<=tolerance?0:rawCh4,co2=Math.abs(rawCo2)<=tolerance?0:rawCo2,rawWater=a-b/4-o/2+3*n/4+s/2,water=Math.abs(rawWater)<=tolerance?0:rawWater;
  const methaneKgPerDay=ch4*(atomic.C+4*atomic.H),carbonDioxideKgPerDay=co2*(atomic.C+2*atomic.O),
    ammoniaEquivalentKgPerDay=n*(atomic.N+3*atomic.H),sulfideEquivalentKgPerDay=s*(atomic.S+2*atomic.H),reactionWaterKgPerDay=water*(2*atomic.H+atomic.O);
  const reactionErrorKgPerDay=kg+reactionWaterKgPerDay-methaneKgPerDay-carbonDioxideKgPerDay-ammoniaEquivalentKgPerDay-sulfideEquivalentKgPerDay;
  close(kg+reactionWaterKgPerDay,methaneKgPerDay+carbonDioxideKgPerDay+ammoniaEquivalentKgPerDay+sulfideEquivalentKgPerDay,'reaction mass');
  const atomErrorsKmolPerDay={C:a-ch4-co2,H:b+2*water-4*ch4-3*n-2*s,O:o+water-2*co2,N:n-n,S:s-s};
  for(const e of AD_ELEMENTS)if(Math.abs(atomErrorsKmolPerDay[e])>1e-10*Math.max(1,a,b,o,n,s,Math.abs(water)))throw new RangeError('reaction atoms '+e);
  return {methaneNm3PerDay:ch4*AD_NORMAL_MOLAR_VOLUME,carbonDioxideNm3PerDay:co2*AD_NORMAL_MOLAR_VOLUME,methaneKgPerDay,carbonDioxideKgPerDay,ammoniaEquivalentKgPerDay,sulfideEquivalentKgPerDay,reactionWaterKgPerDay,reactionErrorKgPerDay,atomErrorsKmolPerDay};
}
export function calculateAnaerobicDigestion(input:AdInput){
  obj(input,inputKeys,'AD input');
  if(!Array.isArray(input.feeds)||input.feeds.length<1||input.feeds.length>AD_LIMITS.feeds)throw new RangeError('Feed count must be 1..30');
  const ids=new Set<string>();for(const f of input.feeds){validateFeed(f);if(ids.has(f.id))throw new RangeError('Duplicate feed ID');ids.add(f.id);}
  source(input.source);
  num(input.addedWaterKgPerDay,0,AD_LIMITS.massKgPerDay,'added water');positive(input.slurryDensityKgPerM3,5000,'slurry density');positive(input.minHrtDays,10000,'HRT');positive(input.maxOlrKgVsPerM3Day,10000,'OLR');positive(input.workingVolumeFraction,1,'working volume fraction');
  if(!['MESOPHILIC','THERMOPHILIC'].includes(input.regime))throw new RangeError('Temperature regime');
  num(input.inletTempC,0,100,'inlet temperature');num(input.reactorTempC,input.regime==='MESOPHILIC'?30:50,input.regime==='MESOPHILIC'?40:65,'reactor temperature');
  positive(input.slurryHeatCapacityKjPerKgK,10,'heat capacity');num(input.heatLossKwhPerDay,0,AD_LIMITS.energyKwhPerDay,'heat loss');num(input.auxElectricKwhPerDay,0,AD_LIMITS.energyKwhPerDay,'aux electricity');positive(input.methaneLhvKwhPerNm3,20,'methane LHV');
  for(const key of ['gasCaptureFraction','chpFractionOfCaptured','flareFractionOfCaptured','chpDestructionFraction','flareDestructionFraction','chpElectricEfficiency','chpHeatEfficiency','ammoniaRetainedFraction','sulfideRetainedFraction','cakeSolidsFraction','cakeWaterFraction','cakeSolutesFraction'] as const)frac(input[key],key);
  if(input.chpFractionOfCaptured+input.flareFractionOfCaptured>1||input.chpElectricEfficiency+input.chpHeatEfficiency>1)throw new RangeError('Gas routing or energy efficiencies exceed unity');
  const feeds=input.feeds.map(f=>{
    const wetKgPerDay=f.wetKgPerDay,solidsKgPerDay=wetKgPerDay*f.totalSolidsFraction,waterKgPerDay=wetKgPerDay-solidsKgPerDay,vsKgPerDay=solidsKgPerDay*f.volatileFractionOfSolids,
      eligibleVsKgPerDay=vsKgPerDay*f.degradableFractionOfVs,convertedVsKgPerDay=eligibleVsKgPerDay*f.conversionFraction;
    // Validate even an inactive feed's declared chemistry at unit substrate mass.
    stoich(1,f.substrate);
    const theoretical=stoich(eligibleVsKgPerDay,f.substrate),actual=stoich(convertedVsKgPerDay,f.substrate);
    return {id:f.id,wetKgPerDay,solidsKgPerDay,waterKgPerDay,vsKgPerDay,eligibleVsKgPerDay,convertedVsKgPerDay,theoretical,actual,
      theoreticalMethaneNm3PerKgVs:ratio(theoretical.methaneNm3PerDay,vsKgPerDay),actualMethaneNm3PerKgVs:ratio(actual.methaneNm3PerDay,vsKgPerDay)};
  });
  const total=(key:'wetKgPerDay'|'solidsKgPerDay'|'waterKgPerDay'|'vsKgPerDay'|'eligibleVsKgPerDay'|'convertedVsKgPerDay')=>sum(feeds.map(f=>f[key]));
  const wet=total('wetKgPerDay'),solids=total('solidsKgPerDay'),water=total('waterKgPerDay')+input.addedWaterKgPerDay,vs=total('vsKgPerDay'),eligible=total('eligibleVsKgPerDay'),converted=total('convertedVsKgPerDay'),slurry=wet+input.addedWaterKgPerDay;
  num(slurry,0,AD_LIMITS.massKgPerDay,'combined slurry');
  const flow=slurry/input.slurryDensityKgPerM3,hrtVolume=flow*input.minHrtDays,olrVolume=vs/input.maxOlrKgVsPerM3Day,workingVolume=Math.max(hrtVolume,olrVolume),grossVolume=workingVolume/input.workingVolumeFraction;
  num(grossVolume,0,AD_LIMITS.volumeM3,'gross volume');
  const gasSum=(key:Exclude<keyof ReturnType<typeof stoich>,'atomErrorsKmolPerDay'>)=>sum(feeds.map(f=>f.actual[key]));
  const methaneNm3PerDay=gasSum('methaneNm3PerDay'),carbonDioxideNm3PerDay=gasSum('carbonDioxideNm3PerDay'),methaneKgPerDay=gasSum('methaneKgPerDay'),carbonDioxideKgPerDay=gasSum('carbonDioxideKgPerDay'),ammonia=gasSum('ammoniaEquivalentKgPerDay'),sulfide=gasSum('sulfideEquivalentKgPerDay'),reactionWater=gasSum('reactionWaterKgPerDay');
  const freeWater=remainder(water,reactionWater,'reaction water');
  const residualSolids=remainder(solids,converted,'residual structural solids'),residualVs=remainder(vs,converted,'residual VS'),retainedAmmonia=ammonia*input.ammoniaRetainedFraction,retainedSulfide=sulfide*input.sulfideRetainedFraction;
  const retained=retainedAmmonia+retainedSulfide,sideAmmonia=ammonia-retainedAmmonia,sideSulfide=sulfide-retainedSulfide,digestateMass=residualSolids+freeWater+retained;
  const split=(sf:number,wf:number,df:number)=>({structuralSolidsKgPerDay:residualSolids*sf,residualVsKgPerDay:residualVs*sf,freeWaterKgPerDay:freeWater*wf,ammoniaEquivalentKgPerDay:retainedAmmonia*df,sulfideEquivalentKgPerDay:retainedSulfide*df,wetKgPerDay:residualSolids*sf+freeWater*wf+retained*df});
  const cake=split(input.cakeSolidsFraction,input.cakeWaterFraction,input.cakeSolutesFraction),liquid=split(1-input.cakeSolidsFraction,1-input.cakeWaterFraction,1-input.cakeSolutesFraction);
  const captured=methaneNm3PerDay*input.gasCaptureFraction,fugitive=methaneNm3PerDay-captured,chp=captured*input.chpFractionOfCaptured,flare=captured*input.flareFractionOfCaptured,other=remainder(captured,chp+flare,'captured gas routing'),chpOx=chp*input.chpDestructionFraction,flareOx=flare*input.flareDestructionFraction,slip=(chp-chpOx)+(flare-flareOx),emitted=fugitive+slip;
  const chpEnergy=chpOx*input.methaneLhvKwhPerNm3,electric=chpEnergy*input.chpElectricEfficiency,heat=chpEnergy*input.chpHeatEfficiency,sensible=slurry*input.slurryHeatCapacityKjPerKgK*Math.max(0,input.reactorTempC-input.inletTempC)/3600,heatDemand=sensible+input.heatLossKwhPerDay;
  num(chpEnergy,0,AD_LIMITS.energyKwhPerDay,'CHP energy');num(heatDemand,0,AD_LIMITS.energyKwhPerDay,'heat demand');
  const output=digestateMass+methaneKgPerDay+carbonDioxideKgPerDay+sideAmmonia+sideSulfide;
  close(slurry,output,'whole digester mass');close(digestateMass,cake.wetKgPerDay+liquid.wetKgPerDay,'digestate split');close(methaneNm3PerDay,emitted+chpOx+flareOx+other,'methane routing');
  const theoreticalMethaneNm3PerDay=sum(feeds.map(f=>f.theoretical.methaneNm3PerDay));
  const warnings=['CONCEPTUAL_STEADY_STATE_NOT_KINETICS_OR_FIELD_DESIGN','CHONS_ELIGIBLE_VS_IS_EXPLICIT_NOT_BULK_WASTE_CHEMISTRY','NH3_H2S_EQUIVALENT_PARTITION_IS_ASSUMED_NOT_EQUILIBRIUM','DIGESTATE_STRUCTURAL_SOLIDS_NOT_MEASURED_TS','NO_SAFETY_HYGIENE_EMISSIONS_OR_PRODUCT_CERTIFICATION','SOURCE_DECLARATIONS_NOT_INDEPENDENTLY_VERIFIED'];
  if(sum(feeds.map(f=>f.theoretical.reactionWaterKgPerDay))>water+1e-8*Math.max(1,water))warnings.push('THEORETICAL_CONVERSION_REQUIRES_ADDITIONAL_WATER');
  if(slurry===0)warnings.push('ZERO_SLURRY');if(other>0)warnings.push('CAPTURED_OTHER_METHANE_FATE_UNASSIGNED');if(heat<heatDemand)warnings.push('NET_HEAT_DEFICIT');if(electric<input.auxElectricKwhPerDay)warnings.push('NET_ELECTRIC_DEFICIT');
  return {modelId:AD_MODEL_ID,modelVersion:AD_MODEL_VERSION,volumeBasis:'dry ideal gas at 0 C and 101.325 kPa; CH4 and CO2 only',feeds,
    feedTotals:{wetKgPerDay:wet,addedWaterKgPerDay:input.addedWaterKgPerDay,slurryKgPerDay:slurry,structuralSolidsKgPerDay:solids,freeWaterKgPerDay:water,vsKgPerDay:vs,eligibleVsKgPerDay:eligible,convertedVsKgPerDay:converted,slurrySolidsFraction:ratio(solids,slurry)},
    reactor:{flowM3PerDay:flow,hrtVolumeM3:hrtVolume,olrVolumeM3:olrVolume,workingVolumeM3:workingVolume,grossVolumeM3:grossVolume,achievedHrtDays:ratio(workingVolume,flow),achievedOlrKgVsPerM3Day:ratio(vs,workingVolume)},
    gas:{theoreticalMethaneNm3PerDay,methaneNm3PerDay,carbonDioxideNm3PerDay,methaneKgPerDay,carbonDioxideKgPerDay,totalDryCh4Co2Nm3PerDay:methaneNm3PerDay+carbonDioxideNm3PerDay,methaneFraction:ratio(methaneNm3PerDay,methaneNm3PerDay+carbonDioxideNm3PerDay),actualMethaneNm3PerKgVs:ratio(methaneNm3PerDay,vs),theoreticalMethaneNm3PerKgVs:ratio(theoreticalMethaneNm3PerDay,vs),ammoniaEquivalentKgPerDay:ammonia,sulfideEquivalentKgPerDay:sulfide,reactionWaterKgPerDay:reactionWater},
    digestate:{wetKgPerDay:digestateMass,structuralSolidsKgPerDay:residualSolids,residualVsKgPerDay:residualVs,freeWaterKgPerDay:freeWater,retainedAmmoniaEquivalentKgPerDay:retainedAmmonia,retainedSulfideEquivalentKgPerDay:retainedSulfide,separateAmmoniaEquivalentKgPerDay:sideAmmonia,separateSulfideEquivalentKgPerDay:sideSulfide,cake,liquid},
    methaneManagement:{capturedNm3PerDay:captured,fugitiveNm3PerDay:fugitive,chpFeedNm3PerDay:chp,flareFeedNm3PerDay:flare,otherCapturedNm3PerDay:other,chpOxidizedNm3PerDay:chpOx,flareOxidizedNm3PerDay:flareOx,slipNm3PerDay:slip,emittedNm3PerDay:emitted,emittedKgPerDay:emitted*(atomic.C+4*atomic.H)/AD_NORMAL_MOLAR_VOLUME},
    energy:{chpFuelKwhPerDay:chpEnergy,grossElectricKwhPerDay:electric,grossHeatKwhPerDay:heat,unrecoveredChpKwhPerDay:Math.max(0,chpEnergy-electric-heat),auxElectricKwhPerDay:input.auxElectricKwhPerDay,sensibleHeatKwhPerDay:sensible,heatLossKwhPerDay:input.heatLossKwhPerDay,totalHeatDemandKwhPerDay:heatDemand,netElectricKwhPerDay:electric-input.auxElectricKwhPerDay,netHeatKwhPerDay:heat-heatDemand},
    balances:{massErrorKgPerDay:slurry-output,waterErrorKgPerDay:water-reactionWater-freeWater,digestateErrorKgPerDay:digestateMass-cake.wetKgPerDay-liquid.wetKgPerDay,methaneErrorNm3PerDay:methaneNm3PerDay-emitted-chpOx-flareOx-other},warnings};
}
export type AdResult=ReturnType<typeof calculateAnaerobicDigestion>;
