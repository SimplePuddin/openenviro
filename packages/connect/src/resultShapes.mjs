/** Public data contracts complement the common result envelope and finite JSON guard. */
import {WATER_DATA_SCHEMAS} from './waterShapes.mjs';
import {MRF_DATA_SCHEMAS} from './mrfShapes.mjs';
import {AD_DATA_SCHEMAS} from './adModels.mjs';
import {WTE_DATA_SCHEMAS} from './wteModels.mjs';
import {THERMAL_DATA_SCHEMAS} from './thermalModels.mjs';
import {CITY_THERMAL_DATA_SCHEMA} from './cityThermalModels.mjs';
import {MATERIAL_ROUTING_DATA_SCHEMAS} from './materialRoutingModels.mjs';
import {MATERIAL_DECISION_DATA_SCHEMAS} from './materialDecisionModels.mjs';
const n={type:'number'},nonnegative={type:'number',minimum:0},text={type:'string'},strings={type:'array',items:text},record={type:'object'};
const object=(properties,required=Object.keys(properties),additionalProperties=false)=>({type:'object',properties,required,additionalProperties});
const nullable=schema=>({anyOf:[schema,{type:'null'}]});
const values=(schema,extra={})=>object({values:schema,units:record,limitations:strings,...extra});
const status={enum:['READY','MISSING_INPUT','INVALID']};
const model=object({id:text,fingerprint:text});
const metadata=object({archiveVersion:{type:'integer',minimum:1,maximum:9},scope:text,documentKind:text,model,modelChain:{type:'array',minItems:1,maxItems:9,items:object({path:text,id:text,fingerprint:text})},projectIdentity:record,calendar:record,declaredProvenance:record,integrity:record,scientificStatus:record});
const base={status,issues:{type:'array',items:record},metadata,warnings:strings};
const project=(extra,required=Object.keys(extra))=>object({...base,...extra},[...Object.keys(base),...required]);
const gasRow=object({year:{type:'integer'},acceptedMass:nonnegative,methaneVolume:nonnegative,carbonDioxideVolume:nonnegative,totalGasVolume:nonnegative,methaneVolumePerHour:nonnegative,carbonDioxideVolumePerHour:nonnegative,totalGasVolumePerHour:nonnegative,cumulativeMethaneVolume:nonnegative});
export const DATA_SCHEMAS={
  ...AD_DATA_SCHEMAS,
  ...WTE_DATA_SCHEMAS,
  ...THERMAL_DATA_SCHEMAS,
  screen_city_thermal_alternative:CITY_THERMAL_DATA_SCHEMA,
  ...MATERIAL_ROUTING_DATA_SCHEMAS,
  ...MATERIAL_DECISION_DATA_SCHEMAS,
  ...MRF_DATA_SCHEMAS,
  ...WATER_DATA_SCHEMAS,
  project_population:values(object({arithmetic:nonnegative,geometric:nonnegative,arithmeticGrowth:n,geometricGrowth:n})),
  calculate_waste:values(object({dailyWaste:nonnegative})),
  design_landfill:values(object({occupiedVolume:nonnegative,grossVolume:nonnegative,totalSiteArea:nonnegative,targetAirspace:nonnegative,targetAdequate:{type:'boolean'},siteAreaAdequate:{type:['boolean','null']},maxSiteArea:nullable(nonnegative)},undefined,true)),
  simulate_methane:values(object({startYear:{type:'integer'},closureYear:{type:'integer'},endYear:{type:'integer'},decayRate:nonnegative,methanePotential:nonnegative,methaneFraction:{type:'number',exclusiveMinimum:0,maximum:1},totalAcceptedMass:nonnegative,ultimateMethanePotential:nonnegative,firstYearFactor:nonnegative,annualDecayFactor:nonnegative,cumulativeMethaneVolume:nonnegative,peak:nullable(gasRow),rows:{type:'array',minItems:1,maxItems:500,items:gasRow}}),{volumeBasis:text,conventions:object({firstContribution:text,ageSubsteps:{const:10},hoursPerYear:{const:8760}}),scientificStatus:{const:'OPEN_REFERENCE_DISCREPANCY'}}),
  explain_parameter:object({parameter:text,specification:record,source:text,suggestedValue:{type:'null'},limitations:strings}),
  validate_scenario:project({schemaValid:{const:true},calculationReady:{type:'boolean'}}),
  inspect_project:project({project:record,replay:record}),
  replay_project:project({result:nullable(record),replay:record}),
  compare_scenarios:object({status,issues:{type:'array',items:record},compatible:{type:'boolean'},baseline:{const:0},scenarios:{type:'array',minItems:2,maxItems:8,items:record},comparisons:{type:'array',maxItems:7,items:record},warnings:strings}),
  generate_report:project({format:{enum:['json','html']},report:object({kind:{const:'openenviro-project-report'},schemaVersion:{const:1},locale:{enum:['en','tr','de']},project:record,result:nullable(record),replay:record,metrics:{type:'array',items:record}},undefined,true),html:text},['format','report']),
  export_project:project({archiveBase64:{type:'string',minLength:4,maxLength:1398104,pattern:'^[A-Za-z0-9+/]*={0,2}$'},sha256:{type:'string',pattern:'^[0-9a-f]{64}$'},bytes:{type:'integer',minimum:1,maximum:1048576},mimeType:{const:'application/vnd.openenviro.project+zip'}}),
};
