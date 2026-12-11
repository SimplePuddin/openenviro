/** Bind a replayed thermal study to exactly one shared-city V1 design-day residual. */
import {createHash} from 'node:crypto';
import {parseProjectDocument} from '../../core/src/projectSchema.ts';
import {replayProjectDocument} from '../../core/src/projectReplay.ts';
import {makeThermalFacilityNetwork,validateFacilityNetwork} from '../../core/src/facilityNetwork.ts';
import {thermalTools,THERMAL_DATA_SCHEMAS} from './thermalModels.mjs';
import {digest,fail} from './safety.mjs';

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
const reserved=new Set(['feed','thermal','city-residual']);
function checkId(value){if(typeof value!=='string'||value.length>64||!/^[A-Za-z]/.test(value)||/[^A-Za-z0-9_-]/.test(value)||reserved.has(value))fail('INVALID_TERMINAL','Invalid or reserved terminal ID.','/alternative');}
function result(a){
 const doc=parseProjectDocument(a.project),replay=replayProjectDocument(doc);
 if(replay.status!=='READY')return {status:replay.status,issues:replay.issues.map(i=>({...i,message:'Complete or repair this shared-city input before comparing alternatives.'})),limitations:[...limitations]};
 const year=replay.scenario.designYear,p=replay.scenario.projection,row=replay.annual[year-p.startYear];
 const basis={projectId:doc.id,projectRevision:doc.revision,projectSha256:digest(doc),projectModelFingerprint:doc.model.fingerprint,designYear:year,representedDays:p.daysInYear};
 const baseline={generatedKgPerDay:row.dailyGenerated*1000,recycledKgPerDay:row.dailyRecycled*1000,compostRetainedKgPerDay:row.dailyCompostRetained*1000,landfillKgPerDay:row.dailyLandfill*1000};
 if(Object.values(baseline).some(v=>!Number.isFinite(v)||v<0||v>1e12))fail('MODEL_DOMAIN','Design-day kg/day exceeds the supported routing domain.','/project');
 const finish=alternative=>({values:{basis,baseline,alternative},units,scientificStatus:scope,limitations:[...limitations]});
 if(a.alternative===null)return finish(null);
 const alt=a.alternative;
 checkId(alt.residualDestination);for(const id of Object.values(alt.destinations))checkId(id);
 const detached=makeThermalFacilityNetwork(alt.recordText,alt.destinations);
 const network=detached.network;
 const feed=network.nodes.find(node=>node.id==='feed');
 const thermal=network.nodes.find(node=>node.id==='thermal');
 const requested=feed.externalKgPerDay,processed=feed.outputs.find(p=>p.id==='processed').kgPerDay,bypass=feed.outputs.find(p=>p.id==='bypass').kgPerDay;
 // Strict upper bound: a replayed detached study cannot consume more city residual than exists.
 if(requested>baseline.landfillKgPerDay)fail('CITY_RESIDUAL_EXCEEDED','Requested wet feed exceeds the replayed city design-day final landfill mass.','/alternative/recordText');
 const unallocated=baseline.landfillKgPerDay-requested,thermalFeedDeclaration=feed.externalSource;
 const citySource={kind:'ASSUMPTION',citation:`Computed shared-city V1 final landfill mass; project ${doc.id}, revision ${doc.revision}, design year ${year}; ${basis.projectSha256}. Declared projection, not measured.`};
 feed.id='city-residual';feed.externalStreamId='city-residual';feed.externalKgPerDay=baseline.landfillKgPerDay;feed.externalSource=citySource;feed.source=citySource;feed.outputs.push({id:'unallocated',kgPerDay:unallocated});
 for(const route of network.routes)if(route.fromNode==='feed')route.fromNode='city-residual';
 if(!network.nodes.some(node=>node.id===alt.residualDestination))network.nodes.push({id:alt.residualDestination,kind:'sink',externalKgPerDay:0,externalStreamId:null,externalSource:null,maxIncomingKgPerDay:null,capacitySource:null,outputs:[],source:{kind:'ASSUMPTION',citation:'Explicit terminal for unallocated city residual selected by caller; destination suitability is not verified.'}});
 network.routes.push({fromNode:'city-residual',fromPort:'unallocated',toNode:alt.residualDestination,kgPerDay:unallocated});
 const ledger=validateFacilityNetwork(network),sinks=ledger.nodes.filter(n=>n.kind==='sink');
 const classifications=new Map();
 for(const row of alt.terminalDispositions){checkId(row.id);if(classifications.has(row.id))fail('DUPLICATE_TERMINAL','Each terminal needs exactly one disposition.','/alternative/terminalDispositions');classifications.set(row.id,row.disposition);}
 if(classifications.size!==sinks.length||sinks.some(s=>!classifications.has(s.id)))fail('TERMINAL_DISPOSITION_MISMATCH','Classify every actual terminal, including zero-flow terminals, exactly once.','/alternative/terminalDispositions');
 const terminals=sinks.map(s=>({id:s.id,disposition:classifications.get(s.id),kgPerDay:s.terminalKgPerDay}));
 const total=kind=>terminals.filter(t=>t.disposition===kind).reduce((v,t)=>v+t.kgPerDay,0);
 const disposal=total('DISPOSAL'),other=total('OTHER_BOUNDARY'),unresolved=total('UNRESOLVED');
 return finish({operation:detached.operation,thermalModelFingerprint:detached.modelFingerprint,thermalRecordSha256:'sha256:'+createHash('sha256').update(alt.recordText,'utf8').digest('hex'),thermalFeedDeclaration,requestedKgPerDay:requested,processedKgPerDay:processed,bypassKgPerDay:bypass,unallocatedKgPerDay:unallocated,externalAgentKgPerDay:thermal.externalKgPerDay,declaredDisposalKgPerDay:disposal,otherBoundaryKgPerDay:other,unresolvedKgPerDay:unresolved,baselineMinusDeclaredDisposalKgPerDay:unresolved>0?null:baseline.landfillKgPerDay-disposal,terminalDispositions:terminals,network,ledger,authenticity:'NOT_ESTABLISHED'});
}
export const cityThermalTools={screen_city_thermal_alternative:{description:'Replay one complete shared-city V1 design day; use alternative:null for the baseline, or an exact thermal record with all product, bypass, unallocated residual destinations and terminal dispositions. Explicitly replaces a portion of baseline residual in a read-only alternative; no live project edits, annualization, inferred chemistry or recovery credit.',inputSchema:obj({project,alternative:nullable(alternative)}),modelId:'city-design-day-thermal-alternative-v1',modelVersion:1,run:result}};
