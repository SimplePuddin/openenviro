/** Actual connected city, fleet, compost, landfill and gas inputs. Internal portable project API. */
import {parseEngineeringProject,replayEngineeringProject,type EngineeringProject,type EngineeringResult,type EngineeringProvenance,type EngineeringIssue} from './engineeringProject.ts';
import {replayProjectDocument} from './projectReplay.ts';
import {compareFleetNetwork,SAKARYA_FLEET_ASSUMPTIONS,type FleetAssumptions,type FleetZone} from './fleetComparison.ts';
import {compareFleetEconomics,type FleetEconomicsInput,type VehicleEconomics} from './fleetEconomics.ts';
import {calculateCompostMix,type CompostMaterial} from './compostMix.ts';
import {scaleCompostFeed,calculateCompostRecipe,type FeedShare,type MaterialProperties,type RecipeChoice} from './compostScenario.ts';
import {calculateCompostAeration,type AerationSettings,type AerobicMaterial} from './compostAeration.ts';
import {calculateWindrowGeometry,calculateWindrowCapacity,type WindrowGeometryInput} from './windrowGeometry.ts';
import {calculateCompostFacility,type CompostFacilityInput} from './compostFacility.ts';
import {syntheticFleetNetwork} from './syntheticExpertDefaults.ts';
import {OPERATIONS_MODEL_ID,OPERATIONS_MODEL_FINGERPRINT} from './operationsIdentity.ts';
export {OPERATIONS_MODEL_ID,OPERATIONS_MODEL_FINGERPRINT,OPERATIONS_MODEL_SOURCES} from './operationsIdentity.ts';

export const OPERATIONS_SCOPE='connected-city-operations-v1' as const;
export type OperationsFleetBasis='synthetic'|'historical';
export type OperationsFleetAssumptions={hcs:Required<FleetAssumptions['hcs']>;scs:Required<FleetAssumptions['scs']>;transfer:Required<FleetAssumptions['transfer']>};
export type OperationsFleetSettings={basis:OperationsFleetBasis;zones:FleetZone[];assumptions:OperationsFleetAssumptions};
export type OperationsCompostProcess=Pick<CompostFacilityInput,'bulkDensity'|'activeDays'|'curingDays'|'volumeReductionFraction'|'supportAreaFraction'|'drySolidsLossFraction'|'productMoistureFraction'>;
export type OperationsCompostSettings={feed:FeedShare[];amendment:MaterialProperties;recipe:RecipeChoice;air:AerationSettings;geometry:WindrowGeometryInput;process:OperationsCompostProcess};
export type OperationsProject={
  kind:'openenviro-operations-project';schemaVersion:1;
  model:{id:typeof OPERATIONS_MODEL_ID;fingerprint:string};
  engineering:EngineeringProject;fleet:OperationsFleetSettings;economics:FleetEconomicsInput;compost:OperationsCompostSettings;
  provenance:{fleet:EngineeringProvenance;economics:EngineeringProvenance;compost:EngineeringProvenance};
};

const HCS=['nominalPayload','utilization','pickupMinutes','unloadingMinutes','siteMinutes','localDistanceKm','localA','localB','haulA','haulB','shiftHours','offRouteFraction','depotMinutes'] as const;
const SCS=['containerVolume','utilization','looseDensity','vehicleVolume','compactionFactor','maxPayload','serviceMinutes','betweenMinutes','betweenDistanceKm','siteMinutes','haulA','haulB','shiftHours','offRouteFraction','depotMinutes'] as const;
const TRANSFER=['nominalPayload','utilization','loadingMinutes','unloadingMinutes','siteMinutes','haulA','haulB','shiftHours','offRouteFraction','depotMinutes'] as const;
const ECONOMICS=['fuelLitresPer100Km','extraFuelLitresPerTrip','crewCostPerVehicleDay','maintenanceCostPerKm','purchaseCostPerVehicle','usefulLifeYears'] as const;
const MATERIAL=['moistureFraction','carbonFraction','nitrogenFraction','hydrogenFraction','oxygenFraction','oxidationFraction'] as const;
const AIR=['oxygenMassFraction','airDensity','airFactor','deliveryHours'] as const;
const GEOMETRY=['baseWidth','topWidth','height','length','aisleWidth','endClearance'] as const;
const PROCESS=['bulkDensity','activeDays','curingDays','volumeReductionFraction','supportAreaFraction','drySolidsLossFraction','productMoistureFraction'] as const;
const fail=(message:string):never=>{throw new RangeError('Operations project: '+message);};
function plain(value:unknown,label:string):object {
  if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))return fail(label+': plain object required');
  return value;
}
function object(value:unknown,keys:readonly string[],label:string):Record<string,unknown>{
  const source=plain(value,label);if(Reflect.ownKeys(source).length!==keys.length)return fail(label+': unsupported or missing field');
  return Object.fromEntries(keys.map(key=>{const d=Object.getOwnPropertyDescriptor(source,key);if(!d||!('value' in d))return fail(label+': missing or accessor field');return [key,d.value];}));
}
function finite(value:unknown,label:string):number{if(typeof value!=='number'||!Number.isFinite(value))return fail(label+': finite number required');return value===0?0:value;}
function picked<K extends string>(value:Record<string,unknown>,keys:readonly K[],label:string):Record<K,number>{return Object.fromEntries(keys.map(k=>[k,finite(value[k],label+'.'+k)])) as Record<K,number>;}
function numbers<K extends string>(value:unknown,keys:readonly K[],label:string):Record<K,number>{return picked(object(value,keys,label),keys,label);}
function text(value:unknown,max:number,label:string):string{if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(value))return fail(label+': invalid text');return value;}
function name(value:unknown,label:string){const n=text(value,160,label);if(!n.trim()||n.includes('\u0085'))return fail(label+': name must be nonblank and exclude U+0085');return n;}
function array<T>(value:unknown,max:number,label:string,parse:(row:unknown)=>T):T[]{
  if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||value.length<1||value.length>max||Reflect.ownKeys(value).length!==value.length+1)return fail(label+': invalid bounded plain array');
  return Array.from({length:value.length},(_,i)=>{const d=Object.getOwnPropertyDescriptor(value,i);if(!d||!('value' in d))return fail(label+': holes and accessors are unsupported');return parse(d.value);});
}
function declaration(value:unknown):EngineeringProvenance{
  const p=object(value,['status','note'],'Provenance');
  if(p.status!=='SYNTHETIC'&&p.status!=='HISTORICAL_REFERENCE'&&p.status!=='EDITED_ASSUMPTIONS')return fail('Unsupported source declaration');
  return {status:p.status,note:text(p.note,2000,'Provenance note')};
}
function requiredAssumptions(a:FleetAssumptions):OperationsFleetAssumptions{return {hcs:{...a.hcs,depotMinutes:a.hcs.depotMinutes??0},scs:{...a.scs,depotMinutes:a.scs.depotMinutes??0},transfer:{...a.transfer,depotMinutes:a.transfer.depotMinutes??0}};}
const BASE_ASSUMPTIONS={synthetic:requiredAssumptions(syntheticFleetNetwork().assumptions),historical:requiredAssumptions(SAKARYA_FLEET_ASSUMPTIONS)};
for(const groups of Object.values(BASE_ASSUMPTIONS)){for(const group of Object.values(groups))Object.freeze(group);Object.freeze(groups);}Object.freeze(BASE_ASSUMPTIONS);
/** Fresh effective coefficients; only the actual six editable network controls may vary. */
export function canonicalFleetAssumptions(basis:OperationsFleetBasis):OperationsFleetAssumptions{
  if(basis!=='synthetic'&&basis!=='historical')return fail('Unsupported fleet coefficient basis');
  const a=BASE_ASSUMPTIONS[basis];return {hcs:{...a.hcs},scs:{...a.scs},transfer:{...a.transfer}};
}
function fleetSettings(value:unknown):OperationsFleetSettings{
  const r=object(value,['basis','zones','assumptions'],'Fleet');if(r.basis!=='synthetic'&&r.basis!=='historical')return fail('Unsupported fleet coefficient basis');
  const a=object(r.assumptions,['hcs','scs','transfer'],'Fleet assumptions');
  const assumptions={hcs:numbers(a.hcs,HCS,'HCS'),scs:numbers(a.scs,SCS,'SCS'),transfer:numbers(a.transfer,TRANSFER,'Transfer')};
  const expected=canonicalFleetAssumptions(r.basis),editable={hcs:['nominalPayload','shiftHours','offRouteFraction'],scs:['vehicleVolume','maxPayload','shiftHours','offRouteFraction'],transfer:['nominalPayload','shiftHours','offRouteFraction']};
  for(const group of ['hcs','scs','transfer'] as const)for(const [key,value] of Object.entries(expected[group])){
    if(!editable[group].includes(key)&&(assumptions[group] as Record<string,number>)[key]!==value)return fail('Noneditable fleet coefficient differs from declared basis: '+group+'.'+key);
  }
  for(const key of ['shiftHours','offRouteFraction'] as const)if(assumptions.hcs[key]!==assumptions.scs[key]||assumptions.hcs[key]!==assumptions.transfer[key])return fail('One shared network control must supply '+key);
  const zones=array(r.zones,30,'Fleet zones',value=>{const z=object(value,['name','share','collectionKm','transferKm'],'Zone');return {name:name(z.name,'Zone name'),share:finite(z.share,'Zone share'),collectionKm:finite(z.collectionKm,'Collection distance'),transferKm:z.transferKm===null?null:finite(z.transferKm,'Transfer distance')};});
  return {basis:r.basis,zones,assumptions};
}
function material(value:unknown):MaterialProperties{const p=object(value,['name',...MATERIAL],'Material');return {name:name(p.name,'Material name'),...picked(p,MATERIAL,'Material')};}
function recipe(value:unknown):RecipeChoice{
  const source=plain(value,'Recipe'),d=Object.getOwnPropertyDescriptor(source,'mode');if(!d||!('value' in d))return fail('Missing recipe mode');
  if(d.value==='manual'){const r=object(source,['mode','amendmentMass','waterMass'],'Manual recipe');return {mode:'manual',amendmentMass:finite(r.amendmentMass,'Amendment mass'),waterMass:finite(r.waterMass,'Added water')};}
  if(d.value==='moisture'){const r=object(source,['mode','targetMoisture'],'Moisture recipe');return {mode:'moisture',targetMoisture:finite(r.targetMoisture,'Target moisture')};}
  if(d.value==='cn'){const r=object(source,['mode','targetCN'],'C/N recipe');return {mode:'cn',targetCN:finite(r.targetCN,'Target C/N')};}
  if(d.value==='joint'){const r=object(source,['mode','targetMoisture','targetCN'],'Joint recipe');return {mode:'joint',targetMoisture:finite(r.targetMoisture,'Target moisture'),targetCN:finite(r.targetCN,'Target C/N')};}
  return fail('Unsupported recipe mode');
}
/** Strict portable schema; physical validity is evaluated by the existing solvers. */
export function parseOperationsProject(value:unknown):OperationsProject{
  const r=object(value,['kind','schemaVersion','model','engineering','fleet','economics','compost','provenance'],'Document');
  if(r.kind!=='openenviro-operations-project'||r.schemaVersion!==1)return fail('Unsupported document format');
  const model=object(r.model,['id','fingerprint'],'Model');if(model.id!==OPERATIONS_MODEL_ID||model.fingerprint!==OPERATIONS_MODEL_FINGERPRINT)return fail('Unsupported numerical source identity');
  const e=object(r.economics,['operatingDays','fuelPricePerLitre','co2KgPerLitre','hcs','scs','transfer'],'Economics');
  const economics:FleetEconomicsInput={...picked(e,['operatingDays','fuelPricePerLitre','co2KgPerLitre'],'Economics'),hcs:numbers(e.hcs,ECONOMICS,'HCS economics'),scs:numbers(e.scs,ECONOMICS,'SCS economics'),transfer:numbers(e.transfer,ECONOMICS,'Transfer economics')};
  const c=object(r.compost,['feed','amendment','recipe','air','geometry','process'],'Compost');
  const compost:OperationsCompostSettings={feed:array(c.feed,12,'Compost feed',value=>{const row=object(value,['share','material'],'Feed share');return {share:finite(row.share,'Wet feed share'),material:material(row.material)};}),amendment:material(c.amendment),recipe:recipe(c.recipe),air:numbers(c.air,AIR,'Air'),geometry:numbers(c.geometry,GEOMETRY,'Windrow geometry'),process:numbers(c.process,PROCESS,'Compost process')};
  const p=object(r.provenance,['fleet','economics','compost'],'Provenance groups');
  return {kind:'openenviro-operations-project',schemaVersion:1,model:{id:OPERATIONS_MODEL_ID,fingerprint:OPERATIONS_MODEL_FINGERPRINT},engineering:parseEngineeringProject(r.engineering),fleet:fleetSettings(r.fleet),economics,compost,provenance:{fleet:declaration(p.fleet),economics:declaration(p.economics),compost:declaration(p.compost)}};
}
export function createOperationsProject(engineering:EngineeringProject,fleet:OperationsFleetSettings,economics:FleetEconomicsInput,compost:OperationsCompostSettings,declared:OperationsProject['provenance']={fleet:{status:'EDITED_ASSUMPTIONS',note:'Captured network settings; independently unverified.'},economics:{status:'EDITED_ASSUMPTIONS',note:'Illustrative monetary and fuel assumptions; independently unverified.'},compost:{status:'EDITED_ASSUMPTIONS',note:'Representative compost recipe and process assumptions; independently unverified.'}}):OperationsProject{
  return parseOperationsProject({kind:'openenviro-operations-project',schemaVersion:1,model:{id:OPERATIONS_MODEL_ID,fingerprint:OPERATIONS_MODEL_FINGERPRINT},engineering,fleet,economics,compost,provenance:declared});
}

export type OperationsMix=ReturnType<typeof calculateCompostMix>;
export type OperationsRecipe={feasible:true;amendmentMass:number;waterMass:number;noIncomingFeed:boolean;materials:AerobicMaterial[];mix:OperationsMix}|{feasible:false;reason:'NO_FEASIBLE_RECIPE'};
export type OperationsCompostResult={feed:AerobicMaterial[];initial:OperationsMix;recipe:OperationsRecipe;aeration:ReturnType<typeof calculateCompostAeration>|null;geometry:ReturnType<typeof calculateWindrowGeometry>;capacity:ReturnType<typeof calculateWindrowCapacity>;facility:ReturnType<typeof calculateCompostFacility>|null};
export const OPERATIONS_FLOW_UNITS=Object.freeze({representedDays:'day/year',generated:'t/day',recycled:'t/day',residual:'t/day',compostAllocated:'t/day',compostReject:'t/day',compostRetained:'t/day',directLandfill:'t/day',landfill:'t/day',fleetServiceLoad:'t/day',fleetDirectDelivery:'t/day',fleetTransferLoad:'t/day',municipalMassBalanceError:'t/day',fleetMassBalanceError:'t/day',externalAmendment:'t/day',conditioningWater:'t/day',conditionedFeed:'t/day',processWaterAddition:'t/day',grossCompostProduct:'t/day',apparentDrySolidsLoss:'t/day',apparentWaterRemoval:'t/day',processMassBalanceError:'t/day'} as const);
export type OperationsFlowLedger=Record<keyof typeof OPERATIONS_FLOW_UNITS,number|null>;
export const OPERATIONS_FLOW_BASIS=Object.freeze({fleet:'generated-msw',compost:'allocated-msw-before-bookkeeping-rejects',landfill:'direct-msw-plus-bookkeeping-rejects',externalAdditions:'not-routed-to-landfill'} as const);
export type OperationsResult={engineering:EngineeringResult;designYear:number;flowBasis:typeof OPERATIONS_FLOW_BASIS;flows:OperationsFlowLedger;fleet:ReturnType<typeof compareFleetNetwork>;economics:ReturnType<typeof compareFleetEconomics>;compost:OperationsCompostResult;warnings:string[]};
export type OperationsIssue={section:EngineeringIssue['section']|'fleet'|'economics'|'compost';code:EngineeringIssue['code']};
export type OperationsReplay={status:'READY'|'MISSING_INPUT'|'INVALID';issues:OperationsIssue[];result:OperationsResult|null};
function blocked(section:OperationsIssue['section']):OperationsReplay{return {status:'INVALID',issues:[{section,code:'CALCULATION'}],result:null};}
function finiteResult(value:unknown):void{
  JSON.stringify(value,(_key,v:unknown)=>{if(typeof v==='number'&&!Number.isFinite(v))return fail('Nonfinite numerical result');return v;});
}
function mixSnapshot(input:CompostMaterial[]):OperationsMix{
  const {components,...totals}=calculateCompostMix(input);
  return {...totals,components:components.map(({name,wetMass,moistureFraction,carbonFraction,nitrogenFraction,waterMass,dryMass,carbonMass,nitrogenMass})=>({name,wetMass,moistureFraction,carbonFraction,nitrogenFraction,waterMass,dryMass,carbonMass,nitrogenMass}))};
}
function compostReplay(settings:OperationsCompostSettings,load:number):OperationsCompostResult{
  // CompostLab parses every property as a percentage before attempting a recipe.
  // Keep that boundary even when conditioning has no solution and aeration is skipped.
  for(const material of [...settings.feed.map(row=>row.material),settings.amendment])for(const key of MATERIAL){
    if(material[key]<0||material[key]>1)return fail('Material fractions must be from zero to one');
  }
  const feed=scaleCompostFeed(load,settings.feed),initial=mixSnapshot(feed),solved=calculateCompostRecipe(feed,settings.amendment,settings.recipe);
  const geometry=calculateWindrowGeometry(settings.geometry),capacity=calculateWindrowCapacity({geometry:settings.geometry,bulkDensity:settings.process.bulkDensity,requiredVolume:0});
  if(!solved.feasible)return {feed,initial,recipe:{feasible:false,reason:'NO_FEASIBLE_RECIPE'},aeration:null,geometry,capacity,facility:null};
  const recipe:OperationsRecipe={feasible:true,amendmentMass:solved.amendmentMass,waterMass:solved.waterMass,noIncomingFeed:solved.noIncomingFeed,materials:solved.materials,mix:mixSnapshot(solved.materials)};
  const aeration=calculateCompostAeration(solved.materials,settings.air),facility=calculateCompostFacility({...settings.process,conditionedWetMass:solved.mix.totalWetMass,initialMoistureFraction:solved.mix.moistureFraction??0,geometry:settings.geometry});
  return {feed,initial,recipe,aeration,geometry,capacity,facility};
}
/** Recalculate actual inputs; feasibility warnings are separate from validity and provenance. */
export function replayOperationsProject(value:OperationsProject):OperationsReplay{
  const document=parseOperationsProject(value),base=replayEngineeringProject(document.engineering);
  if(base.status!=='READY')return {status:base.status,issues:base.issues.map(issue=>({...issue})),result:null};
  const city=replayProjectDocument(document.engineering.project),year=document.engineering.project.parameters.designYear.value!;
  const row=city.annual![year-city.scenario!.projection.startYear];
  let fleet:OperationsResult['fleet'];try{
    fleet=compareFleetNetwork(row.dailyGenerated,document.fleet.zones,document.fleet.assumptions);
    // The portable contract requires both reported SCS capacity limits to be
    // safe integers, even when only the smaller one determines the route.
    // This boundary matches the unchanged Python SDK without altering either solver.
    if(fleet.rows.some(row=>!Number.isSafeInteger(row.scs.volumeLimit)||!Number.isSafeInteger(row.scs.massLimit)))return blocked('fleet');
    finiteResult(fleet);
  }catch{return blocked('fleet');}
  let economics:OperationsResult['economics'];try{economics=compareFleetEconomics(fleet,document.economics);finiteResult(economics);}catch{return blocked('economics');}
  let compost:OperationsCompostResult;try{compost=compostReplay(document.compost,row.dailyCompostFeed);finiteResult(compost);}catch{return blocked('compost');}
  const product=compost.facility?.product,recipe=compost.recipe;
  const flows:OperationsFlowLedger={representedDays:row.daysInYear,generated:row.dailyGenerated,recycled:row.dailyRecycled,residual:row.dailyResidual,compostAllocated:row.dailyCompostFeed,compostReject:row.dailyCompostReject,compostRetained:row.dailyCompostRetained,directLandfill:row.dailyDirectLandfill,landfill:row.dailyLandfill,fleetServiceLoad:fleet.dailyWaste,fleetDirectDelivery:fleet.directWaste,fleetTransferLoad:fleet.transferredWaste,municipalMassBalanceError:(row.dailyGenerated-row.dailyRecycled)-row.dailyCompostRetained-row.dailyLandfill,fleetMassBalanceError:fleet.massBalanceError,externalAmendment:recipe.feasible?recipe.amendmentMass:null,conditioningWater:recipe.feasible?recipe.waterMass:null,conditionedFeed:recipe.feasible?recipe.mix.totalWetMass:null,processWaterAddition:product?.netWaterAddition??null,grossCompostProduct:product?.grossWetProduct??null,apparentDrySolidsLoss:product?.apparentDrySolidsLoss??null,apparentWaterRemoval:product?.apparentWaterRemoval??null,processMassBalanceError:product?.massBalanceError??null};
  const warnings=[...base.result!.warnings,'REPRESENTATIVE_COMPOST_CHEMISTRY','FLEET_CO2_IS_DIRECT_COMBUSTION'];
  if(row.dailyCompostReject>0)warnings.push('COMPOST_REJECTS_NOT_PROCESS_SCREENING');
  if(document.economics.operatingDays!==row.daysInYear)warnings.push('FLEET_OPERATING_DAYS_DIFFER');
  if(!fleet.hcs.feasible)warnings.push('FLEET_HCS_INFEASIBLE');if(!fleet.scs.feasible)warnings.push('FLEET_SCS_INFEASIBLE');
  if(!recipe.feasible)warnings.push('COMPOST_RECIPE_INFEASIBLE');
  if(row.dailyCompostFeed===0)warnings.push('NO_INCOMING_COMPOST_FEED');
  if(recipe.feasible&&row.dailyCompostFeed===0&&(recipe.amendmentMass>0||recipe.waterMass>0))warnings.push('MANUAL_ADDITIONS_WITHOUT_FEED');
  if(product&&product.netWaterAddition>0)warnings.push('COMPOST_PROCESS_WATER_ADDITION');
  const result:OperationsResult={engineering:base.result!,designYear:year,flowBasis:{...OPERATIONS_FLOW_BASIS},flows,fleet,economics,compost,warnings};
  try{finiteResult(result);}catch{return blocked('compost');}
  return {status:'READY',issues:[],result};
}

// Exporting these existing types avoids duplicate structural interfaces in UI adapters.
export type {FleetEconomicsInput,VehicleEconomics,FeedShare,MaterialProperties,RecipeChoice,AerationSettings,WindrowGeometryInput};
