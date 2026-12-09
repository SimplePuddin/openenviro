/** Conceptual complete-oxidation, daily WtE mass and LHV screening.
 * Not a combustion design, emission forecast, permit, or operating instruction.
 * Wet kg/calendar day; dry elemental fractions include inert ash.
 */
export const WTE_MODEL_ID='explicit-combustion-screening-v1';
export const WTE_MODEL_VERSION='1.0.0';
export const WTE_NORMAL_MOLAR_VOLUME=22.414;
export const WTE_WATER_LATENT_MJ_PER_KG=2.442;
export const WTE_ELEMENTS=['C','H','O','N','S','Cl','ash'] as const;
export type WteSource={kind:'SYNTHETIC'|'ASSUMPTION'|'PUBLISHED'|'MEASURED';citation:string};
export type WteFeed={id:string;wetKgPerDay:number;moistureFraction:number;dry:Record<typeof WTE_ELEMENTS[number],number>;fossilCarbonFraction:number;heatingValue:{basis:'DRY_HHV'|'DRY_LHV'|'AS_RECEIVED_LHV';mjPerKg:number};source:WteSource};
export type WteInput={feeds:WteFeed[];auxiliaryFuel:WteFeed|null;capacityKgPerHour:number;scheduledHoursPerDay:number;availabilityFraction:number;minimumWasteLhvMjPerKg:number;excessAirRatio:number;boilerEfficiency:number;electricFractionOfRecovered:number;heatFractionOfRecovered:number;heatUtilizationFraction:number;auxElectricKwhPerDay:number;flyAshFraction:number;flyAshCaptureFraction:number;calciumHydroxideKgPerDay:number;hclCaptureFraction:number;so2CaptureFraction:number;source:WteSource};
const A={C:12.01,H:1.008,O:16,N:14.01,S:32.06,Cl:35.45,Ca:40.078};
const M={CO2:A.C+2*A.O,H2O:2*A.H+A.O,N2:2*A.N,O2:2*A.O,SO2:A.S+2*A.O,HCl:A.H+A.Cl,CaOH2:A.Ca+2*(A.O+A.H),CaCl2:A.Ca+2*A.Cl,CaSO3:A.Ca+A.S+3*A.O};
const feedKeys=['id','wetKgPerDay','moistureFraction','dry','fossilCarbonFraction','heatingValue','source'];
const inputKeys=['feeds','auxiliaryFuel','capacityKgPerHour','scheduledHoursPerDay','availabilityFraction','minimumWasteLhvMjPerKg','excessAirRatio','boilerEfficiency','electricFractionOfRecovered','heatFractionOfRecovered','heatUtilizationFraction','auxElectricKwhPerDay','flyAshFraction','flyAshCaptureFraction','calciumHydroxideKgPerDay','hclCaptureFraction','so2CaptureFraction','source'];
function exact(x:unknown,keys:readonly string[],label:string):void{
 if(x===null||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x))||Reflect.ownKeys(x).length!==keys.length||!keys.every(k=>Object.hasOwn(x,k)&&'value' in Object.getOwnPropertyDescriptor(x,k)!))throw new RangeError(label+': exact fields required');
}
function n(x:unknown,lo:number,hi:number,label:string):number{if(typeof x!=='number'||!Number.isFinite(x)||x<lo||x>hi||(x!==0&&Math.abs(x)<1e-12))throw new RangeError(label+': outside bounds');return x===0?0:x;}
function f(x:unknown,label:string){return n(x,0,1,label);}
function txt(x:unknown,limit:number,label:string){if(typeof x!=='string'||!x.trim()||x.length>limit||/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(x))throw new RangeError(label+': invalid text');}
function source(x:WteSource){exact(x,['kind','citation'],'source');if(!['SYNTHETIC','ASSUMPTION','PUBLISHED','MEASURED'].includes(x.kind))throw new RangeError('source kind');txt(x.citation,2000,'citation');}
const sum=(x:readonly number[])=>x.reduce((a,b)=>a+b,0);
const ratio=(a:number,b:number)=>b===0?null:a/b;
function balance(a:number,b:number,label:string){if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>1e-8*Math.max(1,Math.abs(a),Math.abs(b)))throw new RangeError(label+': balance failed');return a-b;}
function rest(a:number,b:number,label:string){if(b>a+1e-10*Math.max(Math.abs(a),Math.abs(b)))throw new RangeError(label+': insufficient inventory');return Math.max(0,a-b);}
// Reaction species are kmol per kg dry fuel; HCl uses its hydrogen before water.
function chemistry(d:WteFeed['dry']){
 const c=d.C/A.C,h=d.H/A.H,o=d.O/A.O,n2=d.N/M.N2,s=d.S/A.S,cl=d.Cl/A.Cl;
 const water=rest(h,cl,'hydrogen for HCl')/2;
 const oxygen=c+water/2+s-o/2;
 if(oxygen< -1e-12)throw new RangeError('negative theoretical oxygen demand');
 return {c,water,n2,s,cl,oxygen:Math.max(0,oxygen)};
}
function validateFeed(feed:WteFeed){
 exact(feed,feedKeys,'fuel');txt(feed.id,160,'fuel id');n(feed.wetKgPerDay,0,1e9,'wet feed');f(feed.moistureFraction,'moisture');f(feed.fossilCarbonFraction,'fossil share');exact(feed.dry,WTE_ELEMENTS,'dry composition');for(const e of WTE_ELEMENTS)f(feed.dry[e],e);
 if(Math.abs(sum(WTE_ELEMENTS.map(e=>feed.dry[e]))-1)>1e-10)throw new RangeError('dry fractions must sum to one');
 const z=chemistry(feed.dry);exact(feed.heatingValue,['basis','mjPerKg'],'heating value');if(!['DRY_HHV','DRY_LHV','AS_RECEIVED_LHV'].includes(feed.heatingValue.basis))throw new RangeError('heating value basis');
 const v=n(feed.heatingValue.mjPerKg,feed.heatingValue.basis==='AS_RECEIVED_LHV'?-WTE_WATER_LATENT_MJ_PER_KG:0,150,'heating value');
 const dry=1-feed.moistureFraction,loss=WTE_WATER_LATENT_MJ_PER_KG*feed.moistureFraction;
 const lhv=feed.heatingValue.basis==='AS_RECEIVED_LHV'?v:(v-(feed.heatingValue.basis==='DRY_HHV'?z.water*M.H2O*WTE_WATER_LATENT_MJ_PER_KG:0))*dry-loss;
 // Inert dry matter has no declared positive chemical energy. A negative wet LHV can be legitimate.
 const dryChemical=lhv+loss;
 if(dryChemical < -1e-10||dryChemical>150*dry+1e-10)throw new RangeError('inconsistent heating value and dry matter');
 if(feed.dry.C+feed.dry.H+feed.dry.S===0&&Math.abs(dryChemical)>1e-10)throw new RangeError('inert fuel cannot declare chemical energy');
 source(feed.source);return {z,lhv};
}
export function calculateWasteToEnergy(input:WteInput){
 exact(input,inputKeys,'WtE input');source(input.source);
 if(!Array.isArray(input.feeds)||Object.getPrototypeOf(input.feeds)!==Array.prototype||input.feeds.length<1||input.feeds.length>30||Reflect.ownKeys(input.feeds).length!==input.feeds.length+1||!Array.from({length:input.feeds.length},(_,i)=>String(i)).every(k=>Object.hasOwn(input.feeds,k)&&'value' in Object.getOwnPropertyDescriptor(input.feeds,k)!))throw new RangeError('feed count must be 1..30 plain data entries');
 const ids=new Set<string>();const validated:ReturnType<typeof validateFeed>[]=[];for(const feed of input.feeds){const v=validateFeed(feed);if(ids.has(feed.id))throw new RangeError('duplicate feed id');ids.add(feed.id);validated.push(v);}
 const aux=input.auxiliaryFuel===null?null:validateFeed(input.auxiliaryFuel);if(input.auxiliaryFuel&&ids.has(input.auxiliaryFuel.id))throw new RangeError('duplicate auxiliary id');
 n(input.capacityKgPerHour,0,1e9,'capacity');n(input.scheduledHoursPerDay,0,24,'hours');n(input.minimumWasteLhvMjPerKg,0,150,'minimum LHV');n(input.excessAirRatio,1,5,'air ratio');n(input.auxElectricKwhPerDay,0,1e12,'aux electricity');n(input.calciumHydroxideKgPerDay,0,1e9,'reagent');
 for(const key of ['availabilityFraction','boilerEfficiency','electricFractionOfRecovered','heatFractionOfRecovered','heatUtilizationFraction','flyAshFraction','flyAshCaptureFraction','hclCaptureFraction','so2CaptureFraction'] as const)f(input[key],key);
 if(input.electricFractionOfRecovered+input.heatFractionOfRecovered>1)throw new RangeError('energy fractions exceed unity');
 const requested=sum(input.feeds.map(x=>x.wetKgPerDay));n(requested,0,1e9,'combined requested waste');
 const capacity=input.capacityKgPerHour*input.scheduledHoursPerDay*input.availabilityFraction;
 const processed=Math.min(requested,capacity),share=requested===0?0:processed/requested;
 const auxMass=input.auxiliaryFuel?.wetKgPerDay??0;
 n(processed+auxMass,0,1e9,'combined combusted mass');
 if(processed===0&&(auxMass!==0||input.calciumHydroxideKgPerDay!==0))throw new RangeError('inactive waste throughput cannot include fuel or reagent');
 const component=(feed:WteFeed,v:ReturnType<typeof validateFeed>,wet:number)=>{
  const dryKgPerDay=wet*(1-feed.moistureFraction),waterKgPerDay=wet-dryKgPerDay;
  const {z,lhv}=v,co2=z.c*dryKgPerDay*M.CO2;
  return {id:feed.id,requestedWetKgPerDay:feed.wetKgPerDay,processedWetKgPerDay:wet,unprocessedWetKgPerDay:feed.wetKgPerDay-wet,dryKgPerDay,waterKgPerDay,lhvMjPerKgAsReceived:lhv,energyKwhPerDay:wet*lhv/3.6,oxygenKmolPerDay:z.oxygen*dryKgPerDay,co2KgPerDay:co2,fossilCo2KgPerDay:co2*feed.fossilCarbonFraction,biogenicCo2KgPerDay:co2*(1-feed.fossilCarbonFraction),combustionWaterKgPerDay:z.water*dryKgPerDay*M.H2O,fuelNitrogenKmolPerDay:z.n2*dryKgPerDay,so2KmolPerDay:z.s*dryKgPerDay,hclKmolPerDay:z.cl*dryKgPerDay,ashKgPerDay:feed.dry.ash*dryKgPerDay};
 };
 const feeds=input.feeds.map((feed,i)=>component(feed,validated[i],feed.wetKgPerDay*share));
 const auxiliaryFuel=input.auxiliaryFuel&&aux?component(input.auxiliaryFuel,aux,auxMass):null;
 const all=auxiliaryFuel?[...feeds,auxiliaryFuel]:feeds;
 const total=(k:Exclude<keyof typeof feeds[number],'id'>)=>sum(all.map(x=>x[k]));
 const wasteEnergy=sum(feeds.map(x=>x.energyKwhPerDay)),fuelEnergy=auxiliaryFuel?.energyKwhPerDay??0,chemical=wasteEnergy+fuelEnergy;
 const wasteLhv=ratio(wasteEnergy*3.6,processed),thresholdStatus=wasteLhv===null?'NO_THROUGHPUT':wasteLhv<input.minimumWasteLhvMjPerKg?'BELOW_DECLARED_MINIMUM':'MEETS_DECLARED_MINIMUM';
 const oxygen=total('oxygenKmolPerDay'),airO2=oxygen*input.excessAirRatio,airN2=airO2*79/21,airKg=airO2*M.O2+airN2*M.N2;
 const rawHcl=total('hclKmolPerDay'),rawSo2=total('so2KmolPerDay'),capturedHcl=rawHcl*input.hclCaptureFraction,capturedSo2=rawSo2*input.so2CaptureFraction;
 const used=(capturedHcl/2+capturedSo2)*M.CaOH2,reagent=input.calciumHydroxideKgPerDay,unused=rest(reagent,used,'calcium hydroxide');
 const ash=total('ashKgPerDay'),fly=ash*input.flyAshFraction,bottom=ash-fly,capturedFly=fly*input.flyAshCaptureFraction,stackDust=fly-capturedFly;
 const calciumChloride=capturedHcl/2*M.CaCl2,calciumSulfite=capturedSo2*M.CaSO3,scrubberWater=(capturedHcl+capturedSo2)*M.H2O;
 const residues=capturedFly+calciumChloride+calciumSulfite+unused;
 const raw={co2KgPerDay:total('co2KgPerDay'),waterVaporKgPerDay:total('waterKgPerDay')+total('combustionWaterKgPerDay'),nitrogenKgPerDay:(airN2+total('fuelNitrogenKmolPerDay'))*M.N2,oxygenKgPerDay:(airO2-oxygen)*M.O2,so2KgPerDay:rawSo2*M.SO2,hclKgPerDay:rawHcl*M.HCl};
 const stack={...raw,waterVaporKgPerDay:raw.waterVaporKgPerDay+scrubberWater,so2KgPerDay:(rawSo2-capturedSo2)*M.SO2,hclKgPerDay:(rawHcl-capturedHcl)*M.HCl};
 const dryNm3=(stack.co2KgPerDay/M.CO2+stack.nitrogenKgPerDay/M.N2+stack.oxygenKgPerDay/M.O2+stack.so2KgPerDay/M.SO2+stack.hclKgPerDay/M.HCl)*WTE_NORMAL_MOLAR_VOLUME;
 const rawMass=sum(Object.values(raw)),stackMass=sum(Object.values(stack));
 const combustionError=balance(processed+auxMass+airKg,rawMass+ash,'combustion mass');
 const cleaningError=balance(rawMass+fly+reagent,stackMass+stackDust+residues,'cleaning mass');
 const totalError=balance(requested+auxMass+airKg+reagent,requested-processed+bottom+residues+stackMass+stackDust,'total mass');
 const available=Math.max(0,chemical),deficit=Math.max(0,-chemical),recovered=available*input.boilerEfficiency,grossElectric=recovered*input.electricFractionOfRecovered,grossHeat=recovered*input.heatFractionOfRecovered,usefulHeat=grossHeat*input.heatUtilizationFraction;
 const losses=rest(available,grossElectric+usefulHeat,'energy allocation');
 return {modelId:WTE_MODEL_ID,modelVersion:WTE_MODEL_VERSION,scope:'CONCEPTUAL_COMPLETE_OXIDATION',feeds,auxiliaryFuel,throughput:{requestedWetKgPerDay:requested,capacityWetKgPerDay:capacity,processedWetKgPerDay:processed,unprocessedWetKgPerDay:requested-processed,auxiliaryFuelWetKgPerDay:auxMass,effectiveOperatingHoursPerDay:input.scheduledHoursPerDay*input.availabilityFraction,capacityUtilization:ratio(processed,capacity)},energy:{wasteLhvMjPerKgAsReceived:wasteLhv,thresholdStatus,wasteKwhPerDay:wasteEnergy,auxFuelKwhPerDay:fuelEnergy,signedChemicalKwhPerDay:chemical,thermalDeficitKwhPerDay:deficit,recoveredKwhPerDay:recovered,grossElectricKwhPerDay:grossElectric,auxElectricKwhPerDay:input.auxElectricKwhPerDay,netElectricKwhPerDay:grossElectric-input.auxElectricKwhPerDay,grossHeatKwhPerDay:grossHeat,usefulHeatKwhPerDay:usefulHeat,unrecoveredOrUnusedKwhPerDay:losses},combustion:{theoreticalOxygenKgPerDay:oxygen*M.O2,dryAirKgPerDay:airKg,fossilCo2KgPerDay:total('fossilCo2KgPerDay'),biogenicCo2KgPerDay:total('biogenicCo2KgPerDay'),rawGas:raw,rawGasKgPerDay:rawMass},cleaning:{bottomAshKgPerDay:bottom,flyAshKgPerDay:fly,capturedFlyAshKgPerDay:capturedFly,stackDustKgPerDay:stackDust,calciumHydroxideUsedKgPerDay:used,calciumHydroxideUnusedKgPerDay:unused,calciumChlorideKgPerDay:calciumChloride,calciumSulfiteKgPerDay:calciumSulfite,reactionWaterKgPerDay:scrubberWater,dryCleaningResidueKgPerDay:residues,stackGas:stack,stackGasKgPerDay:stackMass,stackDryNm3PerDay:dryNm3,idealSo2MgPerDryNm3:ratio(stack.so2KgPerDay*1e6,dryNm3),idealHclMgPerDryNm3:ratio(stack.hclKgPerDay*1e6,dryNm3),idealDustMgPerDryNm3:ratio(stackDust*1e6,dryNm3)},balances:{combustionKgPerDay:combustionError,cleaningKgPerDay:cleaningError,totalKgPerDay:totalError,carbonDioxideKgPerDay:balance(raw.co2KgPerDay,total('fossilCo2KgPerDay')+total('biogenicCo2KgPerDay'),'carbon split'),energyKwhPerDay:balance(available,grossElectric+usefulHeat+losses,'energy')}};
}
export type WteResult=ReturnType<typeof calculateWasteToEnergy>;
