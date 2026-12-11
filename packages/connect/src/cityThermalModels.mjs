/** Bind a replayed thermal study to exactly one shared-city V1 design-day residual. */
import {createHash} from 'node:crypto';
import {calculateCityThermalAlternative} from '../../core/src/cityThermalAlternative.ts';
import {thermalTools,THERMAL_DATA_SCHEMAS} from './thermalModels.mjs';
import {digest} from './safety.mjs';

const obj=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const text={type:'string'},n={type:'number'},integer={type:'integer'},nonnegative={type:'number',minimum:0};
const nullable=s=>({anyOf:[s,{type:'null'}]});
const sha={type:'string',pattern:'^sha256:[0-9a-f]{64}$'};
const id={type:'string',minLength:1,maxLength:64,pattern:'^[A-Za-z][A-Za-z0-9_-]*$'};
const disposition={enum:['DISPOSAL','OTHER_BOUNDARY','UNRESOLVED']};
const terminal=obj({id,disposition});
const routingInput=thermalTools.route_thermal_facility.inputSchema.properties;
const routingOutput=THERMAL_DATA_SCHEMAS.route_thermal_facility.properties.values.properties;
const declaredSource=routingOutput.network.properties.nodes.items.properties.source;
const alternative=obj({...routingInput,residualDestination:id,terminalDispositions:{type:'array',minItems:1,maxItems:128,items:terminal}});
const project={type:'object',required:['kind','schemaVersion'],properties:{kind:{const:'openenviro-project'},schemaVersion:{const:1}},description:'Complete canonical shared-city project document V1, including all parameter values and source references. Use inspect_project on a V1 archive if needed. Runtime exact parser rejects other formats and extra fields.'};
const baselineFields=['generatedKgPerDay','recycledKgPerDay','compostRetainedKgPerDay','landfillKgPerDay'];
const alternativeFields=['requestedKgPerDay','processedKgPerDay','bypassKgPerDay','unallocatedKgPerDay','externalAgentKgPerDay','declaredDisposalKgPerDay','otherBoundaryKgPerDay','unresolvedKgPerDay'];
const quantities=keys=>Object.fromEntries(keys.map(k=>[k,nonnegative]));
const basis=obj({projectId:text,projectRevision:integer,projectSha256:sha,projectModelFingerprint:sha,designYear:integer,representedDays:integer});
const alternativeResult=obj({operation:routingOutput.operation,thermalModelFingerprint:sha,thermalRecordSha256:sha,thermalFeedDeclaration:declaredSource,...quantities(alternativeFields),baselineMinusDeclaredDisposalKgPerDay:nullable(n),terminalDispositions:{type:'array',minItems:1,maxItems:128,items:obj({...terminal.properties,kgPerDay:nonnegative})},network:routingOutput.network,ledger:routingOutput.ledger,authenticity:{const:'NOT_ESTABLISHED'}});
const values=obj({basis,baseline:obj(quantities(baselineFields)),alternative:nullable(alternativeResult)});
const scope='CITY_DESIGN_DAY_DECLARED_THERMAL_ALTERNATIVE';
const units={
 'values.basis.projectRevision':'count','values.basis.designYear':'calendar year','values.basis.representedDays':'day/year',
 ...Object.fromEntries(baselineFields.map(k=>['values.baseline.'+k,'kg/day'])),
 ...Object.fromEntries([...alternativeFields,'baselineMinusDeclaredDisposalKgPerDay'].map(k=>['values.alternative.'+k,'kg/day'])),
 'values.alternative.terminalDispositions[].kgPerDay':'kg/day',
 ...Object.fromEntries(Object.entries(THERMAL_DATA_SCHEMAS.route_thermal_facility.properties.units.properties).map(([k,v])=>[k.replace(/^values\./,'values.alternative.'),v.const])),
};
const limitations=Object.freeze([
 'One design-day counterfactual of a complete shared-city V1 project only. Never add these results to the unchanged original landfill baseline or combine with another alternative. No allocation to a live project or V2-V9 archive.',
 'The city residual is derived once from the original daily final-landfill model; all unallocated mass and thermal bypass require explicit destinations. Thermal feed composition and yields are caller declarations, not inferred from the city or measured performance.',
 'Disposal and other-boundary classifications are declarations, not verified final fate, recovery, sale, environmental compliance or plant suitability. A positive unresolved mass suppresses the disposal difference. Gross terminal mass includes added agents; it is not the recovered fraction of municipal waste.',
 'No annualization, site sizing, chemistry prediction, cost, energy credit or external scientific acceptance. Local stream IDs are not global ownership across projects.'
]);
const ready=obj({values,units:obj(Object.fromEntries(Object.entries(units).map(([k,v])=>[k,{const:v}]))),scientificStatus:{const:scope},limitations:{type:'array',minItems:1,items:text}});
const incomplete=obj({status:{enum:['MISSING_INPUT','INVALID']},issues:{type:'array',minItems:1,items:obj({field:text,code:text,message:text})},limitations:{type:'array',minItems:1,items:text}});
export const CITY_THERMAL_DATA_SCHEMA={oneOf:[ready,incomplete]};
async function result(a){
 const r=await calculateCityThermalAlternative(a,{project:digest,text:text=>'sha256:'+createHash('sha256').update(text,'utf8').digest('hex')});
 return 'values' in r?{values:r.values,units,scientificStatus:scope,limitations:[...limitations]}:{...r,limitations:[...limitations]};
}
export const cityThermalTools={screen_city_thermal_alternative:{description:'Replay one complete shared-city V1 design day; use alternative:null for the baseline, or an exact thermal record with all product, bypass, unallocated residual destinations and terminal dispositions. Explicitly replaces a portion of baseline residual in a read-only alternative; no live project edits, annualization, inferred chemistry or recovery credit.',inputSchema:obj({project,alternative:nullable(alternative)}),modelId:'city-design-day-thermal-alternative-v1',modelVersion:1,run:result}};
