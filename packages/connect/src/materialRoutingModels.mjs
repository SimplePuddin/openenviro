/** Read-only access to the exact portable V5 routing engine. No file or network authority. */
import {inspectRouting,previewRouting,encodePlan} from '../../../tools/studios/material-routing.mjs';
import {fail} from './safety.mjs';
const obj=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const text={type:'string'},integer={type:'integer',minimum:0},fraction={type:'number',minimum:0,maximum:1};
const mass={type:'number',minimum:0,maximum:1e9,description:'Metric tonnes per design day; not annual mass.'};
const hash={type:'string',pattern:'^[0-9a-f]{64}$'};
const sha={type:'string',pattern:'^sha256:[0-9a-f]{64}$'};
const id={type:'string',minLength:1,maxLength:64,pattern:'^[A-Za-z][A-Za-z0-9_-]*$'};
const componentName={type:'string',minLength:1,maxLength:160};
const disposition={enum:['FACILITY_INLET','DISPOSAL','OTHER_BOUNDARY','UNRESOLVED']};
const list=(items,maxItems,minItems=1)=>({type:'array',items,minItems,maxItems});
const quantities=keys=>Object.fromEntries(keys.map(k=>[k,mass]));
const vector=obj({...quantities(['wetMass','waterMass','dryMass','uncharacterizedDryMass','biodegradableDryMass','remainingDryMass']),elementMasses:obj(quantities(['C','H','O','N','S','P']))});
const scope={const:'PROJECT_BOUND_MATERIAL_ROUTING_PREVIEW'};
const basis=obj({archiveSha256:hash,projectId:text,projectRevision:integer,designYear:{type:'integer',minimum:1,maximum:9999},representedDays:{type:'integer',minimum:1},materialModelFingerprint:sha,sourceStream:{enum:['municipal.generated','municipal.residual','municipal.compostAllocated','municipal.directLandfill','municipal.landfill']},selectedShare:fraction,unit:{const:'t/day'}});
const component={componentIndex:{type:'integer',minimum:0,maximum:29},componentName};
const declaration=obj({status:{enum:['SYNTHETIC','HISTORICAL_REFERENCE','EDITED_ASSUMPTIONS']},note:{type:'string',maxLength:2000}});
const source=obj({...quantities(['availableWetMass','selectedWetMass','outsideSelectionWetMass']),vector,components:list(obj({...component,vector}),30),provenance:obj({physical:declaration,elemental:declaration,biodegradability:declaration})});
const destination=obj({id,disposition});
const share=obj({destinationId:id,fraction});
const plan=(template=false)=>obj({schema:{const:'openenviro-material-routing-plan-v1'},basis,destinations:template?{type:'array',maxItems:0,items:destination}:list(destination,16),allocations:list(obj({...component,shares:template?{type:'array',maxItems:0,items:share}:list(share,16)}),30)});
const inspect=obj({status:{const:'PLAN_REQUIRED'},scope,basis,source,planTemplate:plan(true)});
const preview=obj({status:{const:'PREVIEW'},scope,basis,source,planSha256:hash,routes:list(obj({...component,destinationId:id,fraction,vector}),480),destinations:list(obj({...destination.properties,vector}),16),closure:obj({status:{const:'BALANCED_WITHIN_TOLERANCE'},allocated:vector,unresolvedWetMass:mass}),application:{const:'NOT_APPLIED'},authenticity:{const:'NOT_ESTABLISHED'},limitations:{type:'array',minItems:1,items:text}});
const archiveLimit=1024*1024,planLimit=512*1024;
const encoded=(max,description)=>({type:'string',minLength:4,maxLength:4*Math.ceil(max/3),pattern:'^[A-Za-z0-9+/]*={0,2}$',description});
const archiveBase64=encoded(archiveLimit,'Exact bytes of one complete V5 .openenviro archive as canonical padded base64. Never a file path or URL.');
const planBase64=encoded(planLimit,'Exact UTF-8 JSON plan bytes as canonical padded base64; SHA-256 covers these bytes.');
const previewInput={type:'object',properties:{archiveBase64,plan:{...plan(),description:'Explicit complete plan from inspection; canonical project JSON bytes will be hashed. Every component must allocate 100%; no implicit destinations.'},planBase64},required:['archiveBase64'],additionalProperties:false,not:{required:['plan','planBase64'],properties:{plan:{},planBase64:{}}},oneOf:[{required:['plan'],properties:{plan:{}}},{required:['planBase64'],properties:{planBase64:{}}}]};
function decode(value,max,path){
 if(typeof value!=='string'||value.length===0||value.length%4!==0||value.length>4*Math.ceil(max/3)||/[^A-Za-z0-9+/=]/.test(value))fail('INVALID_BASE64','Canonical padded base64 is required.',path);
 const bytes=Buffer.from(value,'base64');if(!bytes.length||bytes.length>max)fail('INPUT_LIMIT','Decoded byte limit exceeded.',path);if(bytes.toString('base64')!==value)fail('INVALID_BASE64','Noncanonical base64.',path);return bytes;
}
async function inspectMaterial(a){return inspectRouting(decode(a.archiveBase64,archiveLimit,'/archiveBase64'));}
async function previewMaterial(a){const archive=decode(a.archiveBase64,archiveLimit,'/archiveBase64');const bytes=Object.hasOwn(a,'planBase64')?decode(a.planBase64,planLimit,'/planBase64'):encodePlan(a.plan);if(bytes.length>planLimit)fail('INPUT_LIMIT','Plan bytes exceed the supported limit.','/plan');return previewRouting(archive,bytes);}
const model={modelId:'project-bound-material-routing-v1',modelVersion:1};
export const materialRoutingTools={
 inspect_material_routing:{...model,description:'Replay one exact V5 material archive and return its selected municipal design-day mass vector, declared provenance and empty plan template. READY means inspection completed; data.status PLAN_REQUIRED means allocations still needed. No inferred shares or file access.',inputSchema:obj({archiveBase64}),run:inspectMaterial},
 preview_material_routing:{...model,description:'Recompute one V5 routing preview from the exact archive plus an explicit plan object OR exact planBase64. All component shares and destination classifications required. Returns conserved t/day vectors, original archive and plan hashes, unresolved wet mass; NOT_APPLIED. Never infer facility capacity, recovery, annualization or verified fate.',inputSchema:previewInput,run:previewMaterial}
};
export const MATERIAL_ROUTING_DATA_SCHEMAS={inspect_material_routing:inspect,preview_material_routing:preview};
