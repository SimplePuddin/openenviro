/** Complete finite-JSON result shapes for the three explicit water tools. */
import {WATER_AMOUNT_FIELDS,TREATMENT_WATER_FIELDS,TREATMENT_LOAD_FIELDS,TREATMENT_CONCENTRATION_FIELDS} from './waterModels.mjs';
const n={type:'number'},text={type:'string'},integer={type:'integer'},nullable=s=>({anyOf:[s,{type:'null'}]});
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const array=items=>({type:'array',items});
const fields=(names,schema=n)=>Object.fromEntries(names.map(k=>[k,schema]));
const calendar={year:integer,month:nullable(integer),days:integer};
const annual={year:integer,days:integer,periodCount:integer,completeYear:{type:'boolean'}};
const totals={days:integer,periodCount:integer};
const timeStep={enum:['monthly','annual']};
const amounts=fields(WATER_AMOUNT_FIELDS),water=fields(TREATMENT_WATER_FIELDS);
const pollutant=object({id:text,...fields(TREATMENT_LOAD_FIELDS),...fields(TREATMENT_CONCENTRATION_FIELDS,nullable(n))});
const loadSummary=object({id:text,loadKg:n,flowWeightedConcentrationMgL:nullable(n)});
const envelope=values=>object({values,units:{type:'object',additionalProperties:{type:'string'}},scientificStatus:{const:'CONCEPTUAL_NOT_HELP'},limitations:array(text)});
export const WATER_DATA_SCHEMAS={
 calculate_water_balance:envelope(object({timeStep,rows:array(object({...calendar,...amounts,surfaces:array(object({id:text,state:{enum:['active','closed']},areaM2:n,...amounts}))})),annual:array(object({...annual,...amounts})),totals:object({...totals,...amounts}),finalStorage:array(object({id:text,storageM3:n}))})),
 calculate_leachate_loads:envelope(object({timeStep,rows:array(object({...calendar,volumeM3:n,pollutants:array(object({id:text,concentrationMgL:n,loadKg:n}))})),annual:array(object({...annual,volumeM3:n,pollutants:array(loadSummary)})),totals:object({...totals,volumeM3:n,pollutants:array(loadSummary)})})),
 screen_leachate_treatment:envelope(object({timeStep,rows:array(object({...calendar,operatingDays:n,...water,pollutants:array(pollutant)})),annual:array(object({...annual,operatingDays:n,...water,pollutants:array(pollutant)})),totals:object({...totals,operatingDays:n,...water,pollutants:array(pollutant)})})),
};
