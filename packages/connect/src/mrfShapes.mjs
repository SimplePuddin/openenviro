/** Complete result shapes for the explicit serial MRF and potential-revenue tools. */
import {MRF_AMOUNT_FIELDS,MRF_ELEMENT_FIELDS} from './mrfModels.mjs';
const n={type:'number'},text={type:'string'},nullable=s=>({anyOf:[s,{type:'null'}]});
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const array=items=>({type:'array',items});
const fields=(names,schema=n)=>Object.fromEntries(names.map(k=>[k,schema]));
const amounts={...fields(MRF_AMOUNT_FIELDS),elementMasses:object(fields(MRF_ELEMENT_FIELDS))};
const component=object({id:text,...amounts});
const stream={key:text,kind:{enum:['product','other','capacity-bypass','final-reject']},stageId:text,id:text,components:array(component),totals:object(amounts)};
const product=object({...stream,kind:{const:'product'},targetComponentIds:array(text),...fields(['targetWetMass','nonTargetWetMass','originalTargetWetMass','processedTargetWetMass']),...fields(['purityFraction','targetRecoveryFraction','processedRecoveryFraction'],nullable(n))});
const stage=object({id:text,...fields(['capacityTonnesPerHour','operatingHours','availabilityFraction','availableHours','capacityWetMass','unusedCapacityWetMass']),processedFraction:nullable(n),capacityUtilizationFraction:nullable(n),feedComponents:array(component),feedTotals:object(amounts),processedComponents:array(component),processedTotals:object(amounts),products:array(product),otherOutflow:object({...stream,kind:{const:'other'}}),capacityBypass:object({...stream,kind:{const:'capacity-bypass'}}),rejectComponents:array(component),rejectTotals:object(amounts),balanceErrors:object(amounts),componentBalanceErrors:array(component)});
const envelope=values=>object({values,units:{type:'object',additionalProperties:text},scientificStatus:{const:'CONCEPTUAL_MRF'},limitations:array(text)});
export const MRF_DATA_SCHEMAS={
 calculate_mrf:envelope(object({unit:{const:'tonnes/period'},periodDays:n,stages:array(stage),terminalStreams:array({oneOf:[product,object({...stream,kind:{enum:['other','capacity-bypass','final-reject']}})]}),totals:object(Object.fromEntries(['input','products','otherOutflows','capacityBypass','finalReject','output','balanceErrors'].map(k=>[k,object(amounts)]))),componentBalanceErrors:array(component),productYieldFraction:nullable(n),warnings:array(text)})),
 estimate_mrf_revenue:envelope(object({unit:{const:'currency/period'},massUnit:{const:'tonnes/period'},periodDays:n,currency:text,priceDate:text,source:object({kind:{enum:['SYNTHETIC','ASSUMPTION','PUBLISHED','MEASURED']},citation:text}),products:array(object({productId:text,...fields(['producedWetMass','marketedFraction','marketedWetMass','unmarketedWetMass','pricePerTonne','potentialRevenue'])})),totals:object(fields(['producedWetMass','marketedWetMass','unmarketedWetMass','potentialRevenue'])),warnings:array(text)})),
};
