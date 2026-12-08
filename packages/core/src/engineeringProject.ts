/** Connected City + actual landfill/gas settings. Internal project API, not a public SDK export. */
import {parseProjectDocument, type ProjectDocument} from './projectSchema.ts';
import {replayProjectDocument, type ProjectSummary} from './projectReplay.ts';
import {calculateLandfillScenario, type LandfillScenarioInput} from './landfillScenario.ts';
import {calculateGasScenario, type GasScenarioInput} from './gasScenario.ts';
import type {ExpertStatus} from './syntheticExpertDefaults.ts';
import {ENGINEERING_MODEL_ID, ENGINEERING_MODEL_FINGERPRINT} from './engineeringIdentity.ts';
export {ENGINEERING_MODEL_ID, ENGINEERING_MODEL_FINGERPRINT, ENGINEERING_MODEL_SOURCES} from './engineeringIdentity.ts';

export const ENGINEERING_SCOPE = 'connected-city-landfill-gas-v1' as const;
export type EngineeringLandfillSettings = Required<Omit<LandfillScenarioInput, 'projection'|'geometry'>> & {
  geometry: Required<LandfillScenarioInput['geometry']>;
};
export type EngineeringGasSettings = Omit<GasScenarioInput, 'waste'|'energy'> & {
  energy: Required<GasScenarioInput['energy']>;
};
export type EngineeringProvenance = {status: ExpertStatus; note: string};
export type EngineeringProject = {
  kind: 'openenviro-engineering-project'; schemaVersion: 1;
  model: {id: typeof ENGINEERING_MODEL_ID; fingerprint: string};
  project: ProjectDocument;
  landfill: EngineeringLandfillSettings; gas: EngineeringGasSettings;
  provenance: {landfill: EngineeringProvenance; gas: EngineeringProvenance};
};
export type EngineeringIssue = {section:'project'|'landfill'|'gas'; code:'MISSING_INPUT'|'INVALID_INPUT'|'CALCULATION'};
export type EngineeringCell = number|boolean|null;
export type EngineeringTable = {columns: readonly string[]; units: readonly string[]; rows: EngineeringCell[][]};
const fail = (message:string):never => {throw new RangeError('Engineering project: '+message);};
function object(value:unknown, keys:readonly string[], label:string):Record<string,unknown> {
  if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))return fail(label+': plain object required');
  if(Reflect.ownKeys(value).length!==keys.length)return fail(label+': unsupported or missing field');
  const result:Record<string,unknown>={};
  for(const key of keys){const d=Object.getOwnPropertyDescriptor(value,key);if(!d||!('value' in d))return fail(label+': missing or accessor field');result[key]=d.value;}
  return result;
}
function finite(value:unknown,label:string):number {if(typeof value!=='number'||!Number.isFinite(value))return fail(label+': finite number required');return value===0?0:value;}
function integer(value:number,min:number,max:number,label:string){if(!Number.isSafeInteger(value)||value<min||value>max)return fail(label+': invalid integer');}
function text(value:unknown,max:number,label:string):string{if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(value))return fail(label+': invalid text');return value;}
function numbers<K extends string>(value:unknown,keys:readonly K[],label:string):Record<K,number>{
  const r=object(value,keys,label);return Object.fromEntries(keys.map(k=>[k,finite(r[k],label+'.'+k)])) as Record<K,number>;
}
const LANDFILL_NUMBERS=['compactedDensity','coverFraction','reserveFraction','aspectRatio','dimensionIncrement','maxSiteArea','liftHeight','yearsPerPhase'] as const;
const GEOMETRY=['baseLength','baseWidth','height','sideSlope','supportAreaFraction'] as const;
const STRESS=['compactedDensity','coverFraction','compostRejectFraction','annualPopulationGrowth'] as const;
const GAS_NUMBERS=['methanePotential','methaneFraction','decayRate','postClosureYears','collectionStartYear','collectionEndYear','additionalProjectTCO2ePerYear','additionalBaselineTCO2ePerYear'] as const;
const MANAGEMENT=['collectionFraction','coverOxidationFraction','energyFractionOfCollected','flareDestructionFraction','energyDestructionFraction'] as const;
const ENERGY=['methaneLhvMJPerM3','electricalEfficiency','thermalRecoveryEfficiency','usefulHeatFraction','parasiticFraction','availabilityFraction','methaneDestructionFraction','installedCapacityKW','electricityPricePerMWh','usefulHeatPricePerMWh','variableCostPerGrossMWh','fixedAnnualCost'] as const;
const CLIMATE=['methaneDensityKgPerM3','methaneGwp','electricityDisplacementTCO2ePerMWh','heatDisplacementTCO2ePerMWh'] as const;
const MATERIAL=['wetMass','moistureFraction','carbonFraction','nitrogenFraction','hydrogenFraction','oxygenFraction','biodegradationFraction'] as const;
function picked<K extends string>(r:Record<string,unknown>,keys:readonly K[],label:string):Record<K,number>{return Object.fromEntries(keys.map(k=>[k,finite(r[k],label+'.'+k)])) as Record<K,number>;}
function provenance(value:unknown):EngineeringProvenance{
  const p=object(value,['status','note'],'Provenance');
  if(p.status!=='SYNTHETIC'&&p.status!=='HISTORICAL_REFERENCE'&&p.status!=='EDITED_ASSUMPTIONS')return fail('Unsupported declared provenance status');
  return {status:p.status,note:text(p.note,2000,'Provenance note')};
}
/** Exact schema and UI representability, without silently normalizing hidden controls.
 * Physics/coupled-domain failures remain explicit replay INVALID results. */
export function parseEngineeringProject(value:unknown):EngineeringProject {
  const r=object(value,['kind','schemaVersion','model','project','landfill','gas','provenance'],'Document');
  if(r.kind!=='openenviro-engineering-project'||r.schemaVersion!==1)return fail('Unsupported document format');
  const model=object(r.model,['id','fingerprint'],'Model');
  if(model.id!==ENGINEERING_MODEL_ID||model.fingerprint!==ENGINEERING_MODEL_FINGERPRINT)return fail('Unsupported numerical source identity');
  const l=object(r.landfill,[...LANDFILL_NUMBERS,'geometry','stress','sizingMode'],'Landfill');
  if(l.sizingMode!=='manual'&&l.sizingMode!=='automatic')return fail('Unknown landfill sizing mode');
  const landfill:EngineeringLandfillSettings={...picked(l,LANDFILL_NUMBERS,'Landfill'),geometry:numbers(l.geometry,GEOMETRY,'Geometry'),stress:numbers(l.stress,STRESS,'Stress'),sizingMode:l.sizingMode};
  integer(landfill.yearsPerPhase,1,Number.MAX_SAFE_INTEGER,'Phase duration');
  if(landfill.sizingMode==='automatic'&&(landfill.geometry.baseLength!==1||landfill.geometry.baseWidth!==1))return fail('Automatic geometry must retain canonical 1 m placeholders');
  const g=object(r.gas,[...GAS_NUMBERS,'materials','potentialMode','management','energy','climate'],'Gas');
  if(g.potentialMode!=='manual'&&g.potentialMode!=='buswell')return fail('Unknown gas potential mode');
  if(!Array.isArray(g.materials)||g.materials.length<1||g.materials.length>20||Reflect.ownKeys(g.materials).length!==g.materials.length+1)return fail('Provide one to twenty plain material rows');
  const materials=Array.from({length:g.materials.length},(_,i)=>{
    const descriptor=Object.getOwnPropertyDescriptor(g.materials,i);if(!descriptor||!('value' in descriptor))return fail('Material rows cannot contain accessors or holes');
    const m=object(descriptor.value,['name',...MATERIAL],'Material'),name=text(m.name,160,'Material name');
    if(!name.trim()||name.includes('\u0085'))return fail('Material name must be nonblank and exclude U+0085');
    return {name,...picked(m,MATERIAL,'Material')};
  });
  const gas:EngineeringGasSettings={...picked(g,GAS_NUMBERS,'Gas'),materials,potentialMode:g.potentialMode,management:numbers(g.management,MANAGEMENT,'Management'),energy:numbers(g.energy,ENERGY,'Energy'),climate:numbers(g.climate,CLIMATE,'Climate')};
  integer(gas.postClosureYears,0,200,'Post-closure years');integer(gas.collectionStartYear,1,9999,'First collection year');integer(gas.collectionEndYear,1,9999,'Last collection year');
  if(gas.potentialMode==='buswell'&&(gas.methanePotential!==0||gas.methaneFraction!==.5))return fail('Buswell mode must retain canonical manual-potential placeholders');
  if(gas.management.energyDestructionFraction!==gas.energy.methaneDestructionFraction)return fail('One running-engine destruction value must supply both actual controls');
  const p=object(r.provenance,['landfill','gas'],'Provenance groups');
  return {kind:'openenviro-engineering-project',schemaVersion:1,model:{id:ENGINEERING_MODEL_ID,fingerprint:ENGINEERING_MODEL_FINGERPRINT},project:parseProjectDocument(r.project),landfill,gas,provenance:{landfill:provenance(p.landfill),gas:provenance(p.gas)}};
}
export function createEngineeringProject(project:ProjectDocument,landfill:EngineeringLandfillSettings,gas:EngineeringGasSettings,declared:EngineeringProject['provenance']={landfill:{status:'EDITED_ASSUMPTIONS',note:'Captured engineering assumptions; independently unverified.'},gas:{status:'EDITED_ASSUMPTIONS',note:'Captured engineering assumptions; independently unverified.'}}):EngineeringProject{
  return parseEngineeringProject({kind:'openenviro-engineering-project',schemaVersion:1,model:{id:ENGINEERING_MODEL_ID,fingerprint:ENGINEERING_MODEL_FINGERPRINT},project,landfill,gas,provenance:declared});
}

export const ENGINEERING_TABLES={
  waste:{columns:['year','population','wasteRate','daysInYear','dailyGenerated','annualGenerated','annualRecycled','annualCompostFeed','annualDirectLandfill','annualCompostReject','annualCompostRetained','annualLandfill','annualMassBalanceError','cumulativeLandfill'],units:['year','person','kg/person/day','day/year','t/day','t/year','t/year','t/year','t/year','t/year','t/year','t/year','t/year','t']},
  landfill:{columns:['year','annualLandfill','wasteVolume','coverVolume','occupiedVolume','cumulativeOccupiedVolume'],units:['year','t/year','m3/year','m3/year','m3/year','m3']},
  phases:{columns:['phase','startYear','endYear','years','startX','endX','baseLength','baseArea','requiredVolume','designVolume','cumulativeDesignVolume','targetVolume','margin','reserveFraction','capacityAdequate','targetAdequate'],units:['index','year','year','year','m','m','m','m2','m3','m3','m3','m3','m3','ratio','boolean','boolean']},
  stress:{columns:['phase','startYear','endYear','requiredVolume','designVolume','margin','reserveFraction','capacityAdequate','targetAdequate','firstShortfallYear'],units:['index','year','year','m3','m3','m3','ratio','boolean','boolean','year']},
  gas:{columns:['year','acceptedMass','methaneVolume','carbonDioxideVolume','totalGasVolume','cumulativeMethaneVolume','collectedMethane','emittedMethane','destroyedMethane','oxidizedMethane','methaneReroutedToFlare','grossElectricityMWh','parasiticElectricityMWh','netElectricityMWh','usefulHeatMWh','operatingMargin','emittedMethaneTonnes','baselineEmissionsTCO2e','projectEmissionsTCO2e','avoidedEnergyTCO2e','netClimateBenefitTCO2e'],units:['year','t/year','m3/year','m3/year','m3/year','m3','m3/year','m3/year','m3/year','m3/year','m3/year','MWh/year','MWh/year','MWh/year','MWh/year','CU/year','t/year','tCO2e/year','tCO2e/year','tCO2e/year','tCO2e/year']}
} as const;
for(const spec of Object.values(ENGINEERING_TABLES)){Object.freeze(spec.columns);Object.freeze(spec.units);Object.freeze(spec);}
Object.freeze(ENGINEERING_TABLES);
type LandfillResult=ReturnType<typeof calculateLandfillScenario>;
type GasResult=ReturnType<typeof calculateGasScenario>;
export type EngineeringResult={
  summary:{
    city:ProjectSummary & {designYear:number;startYear:number;endYear:number};
    landfill:Omit<LandfillResult['capacity'],'rows'> & {totalSiteArea:number;siteAreaAdequate:boolean|null;liftCount:number;phaseCapacityAdequate:boolean|null;phaseTargetAdequate:boolean|null;stressCapacityAdequate:boolean|null;stressTargetAdequate:boolean|null;stressFirstShortfallYear:number|null};
    gas:Omit<GasResult['gas'],'rows'|'peak'> & {peakYear:number|null;peakTotalGasVolume:number;energyTotals:GasResult['energy']['totals'];climateTotals:GasResult['climate']['totals']};
  };
  geometry:LandfillResult['geometry'];
  tables:Record<keyof typeof ENGINEERING_TABLES,EngineeringTable>;
  warnings:string[];
};
export type EngineeringReplay={status:'READY'|'MISSING_INPUT'|'INVALID';issues:EngineeringIssue[];result:EngineeringResult|null};
function blocked(status:'MISSING_INPUT'|'INVALID',section:EngineeringIssue['section'],code:EngineeringIssue['code']):EngineeringReplay{return {status,issues:[{section,code}],result:null};}
function table(name:keyof typeof ENGINEERING_TABLES,rows:readonly Record<string,unknown>[]):EngineeringTable{
  const spec=ENGINEERING_TABLES[name];return {columns:[...spec.columns],units:[...spec.units],rows:rows.map(row=>spec.columns.map(key=>{
    const v=row[key];if(v===null||typeof v==='boolean')return v;if(typeof v==='number'&&Number.isFinite(v))return v===0?0:v;return fail('Nonfinite or missing replay column '+name+'.'+key);
  }))};
}
function snapshot(project:EngineeringProject,city:NonNullable<ReturnType<typeof replayProjectDocument>['summary']>,landfill:LandfillResult,gas:GasResult):EngineeringResult{
  const {rows:_capacityRows,...capacity}=landfill.capacity;
  const {rows:_gasRows,peak,...generation}=gas.gas;
  const warnings=['OPEN_REFERENCE_DISCREPANCY'];
  if(project.project.parameters.daysInYear.value!==365)warnings.push('NONSTANDARD_REPRESENTED_DAYS');
  if(!capacity.capacityAdequate)warnings.push('LANDFILL_CAPACITY_SHORTFALL');
  if(!capacity.targetAdequate)warnings.push('LANDFILL_RESERVE_SHORTFALL');
  if(landfill.siteAreaAdequate===false)warnings.push('SITE_AREA_SHORTFALL');
  if(landfill.stress?.capacityAdequate===false)warnings.push('FIXED_PHASE_STRESS_SHORTFALL');
  if(project.gas.potentialMode==='manual'&&project.gas.methanePotential>(gas.potential.methanePotential??0)+1e-8)warnings.push('MANUAL_L0_ABOVE_BUSWELL');
  if(project.gas.collectionStartYear>gas.gas.endYear||project.gas.collectionEndYear<gas.gas.startYear)warnings.push('COLLECTION_OUTSIDE_HORIZON');
  if(gas.gas.endYear===gas.gas.closureYear)warnings.push('NO_POST_CLOSURE');
  if(project.gas.potentialMode==='buswell'&&gas.potential.methaneFraction===null)warnings.push('NO_BUSWELL_GAS');
  return {
    summary:{city:{...city,designYear:project.project.parameters.designYear.value!,startYear:landfill.waste.startYear,endYear:landfill.waste.endYear},
      landfill:{...capacity,totalSiteArea:landfill.totalSiteArea,siteAreaAdequate:landfill.siteAreaAdequate,liftCount:landfill.lifts?.count??0,phaseCapacityAdequate:landfill.plan?.capacityAdequate??null,phaseTargetAdequate:landfill.plan?.targetAdequate??null,stressCapacityAdequate:landfill.stress?.capacityAdequate??null,stressTargetAdequate:landfill.stress?.targetAdequate??null,stressFirstShortfallYear:landfill.stress?.firstShortfallYear??null},
      gas:{...generation,peakYear:peak?.year??null,peakTotalGasVolume:peak?.totalGasVolume??0,energyTotals:{...gas.energy.totals},climateTotals:{...gas.climate.totals}}},
    geometry:landfill.geometry,
    tables:{waste:table('waste',landfill.waste.rows),landfill:table('landfill',landfill.capacity.rows),phases:table('phases',landfill.plan?.rows??[]),stress:table('stress',landfill.stress?.rows??[]),
      gas:table('gas',gas.rows.map(row=>({...row.gas,...row.energy,...row.climate,...row.management,methaneReroutedToFlare:row.methaneReroutedToFlare})))},warnings
  };
}
/** Actual local execution; imported recorded outputs never become a calculation cache. */
export function replayEngineeringProject(value:EngineeringProject):EngineeringReplay{
  const document=parseEngineeringProject(value),city=replayProjectDocument(document.project);
  if(city.status!=='READY')return blocked(city.status,'project',city.status==='MISSING_INPUT'?'MISSING_INPUT':'INVALID_INPUT');
  let landfill:LandfillResult;
  try{landfill=calculateLandfillScenario({...document.landfill,projection:city.scenario!.projection});}
  catch{return blocked('INVALID','landfill','CALCULATION');}
  let gas:GasResult;
  try{gas=calculateGasScenario({...document.gas,waste:landfill.waste.rows.map(({year,annualLandfill})=>({year,annualLandfill}))});}
  catch{return blocked('INVALID','gas','CALCULATION');}
  try{
    const result=snapshot(document,city.summary!,landfill,gas);
    JSON.stringify(result,(_key,v:unknown)=>{if(typeof v==='number'&&!Number.isFinite(v))return fail('Nonfinite numerical output');return v;});
    return {status:'READY',issues:[],result};
  }catch{return blocked('INVALID','gas','CALCULATION');}
}
