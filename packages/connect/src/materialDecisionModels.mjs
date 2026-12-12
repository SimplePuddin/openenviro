/** Exact same-project decision replay; no network or filesystem authority. */
import * as engine from '../../../tools/studios/material-routing.mjs';
import {compareMaterialPlans,replayMaterialDecision} from '../../../tools/studios/material-decision.mjs';
import {materialRoutingTools,MATERIAL_ROUTING_DATA_SCHEMAS} from './materialRoutingModels.mjs';
import {createHash} from 'node:crypto';
import {fail} from './safety.mjs';
const obj=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const {archiveBase64,plan}=materialRoutingTools.preview_material_routing.inputSchema.properties;
const {basis,source}=MATERIAL_ROUTING_DATA_SCHEMAS.preview_material_routing.properties;
const vector=source.properties.vector;
const hash={type:'string',pattern:'^[0-9a-f]{64}$'};
const signed={type:'number',description:'Alternative minus reference, metric tonnes per design day.'};
const delta=obj({...Object.fromEntries(Object.keys(vector.properties).filter(k=>k!=='elementMasses').map(k=>[k,signed])),elementMasses:obj(Object.fromEntries(Object.keys(vector.properties.elementMasses.properties).map(k=>[k,signed])))});
const member=obj({plan,planSha256:hash});
const kinds=['FACILITY_INLET','DISPOSAL','OTHER_BOUNDARY','UNRESOLVED'];
const record=obj({schema:{const:'openenviro-material-routing-decision-v1'},scope:{const:'SAME_PROJECT_MATERIAL_ROUTING_COMPARISON'},basis,reference:member,alternative:member,boundaries:{type:'array',minItems:4,maxItems:4,items:obj({disposition:{enum:kinds},reference:vector,alternative:vector,delta})},unresolvedPresent:{type:'boolean'},application:{const:'NOT_APPLIED'},authenticity:{const:'NOT_ESTABLISHED'},limitations:{type:'array',minItems:4,maxItems:4,items:{type:'string'}}});
const archiveLimit=1024*1024,recordLimit=512*1024;
const decisionBase64={type:'string',minLength:4,maxLength:4*Math.ceil(recordLimit/3),pattern:'^[A-Za-z0-9+/]*={0,2}$',description:'Exact UTF-8 decision JSON bytes, canonical padded base64. Requires the original V5 archive; no path or URL.'};
function decode(value,max,path){
 if(typeof value!=='string'||value.length===0||value.length%4!==0||value.length>4*Math.ceil(max/3)||/[^A-Za-z0-9+/=]/.test(value))fail('INVALID_BASE64','Canonical padded base64 required.',path);
 const b=Buffer.from(value,'base64');if(!b.length||b.length>max)fail('INPUT_LIMIT','Decoded byte limit exceeded.',path);if(b.toString('base64')!==value)fail('INVALID_BASE64','Noncanonical base64.',path);return b;
}
async function compare(a){return compareMaterialPlans(decode(a.archiveBase64,archiveLimit,'/archiveBase64'),a.referencePlan,a.alternativePlan,engine);}
async function replay(a){const bytes=decode(a.decisionBase64,recordLimit,'/decisionBase64');const fresh=await replayMaterialDecision(decode(a.archiveBase64,archiveLimit,'/archiveBase64'),bytes,engine);return {verification:'REPLAY_MATCH',recordSha256:createHash('sha256').update(bytes).digest('hex'),record:fresh};}
const model={modelId:'same-project-material-routing-decision-v1',modelVersion:1};
export const materialDecisionTools={
 compare_material_routing:{...model,description:'Compare two complete explicitly supplied routing plans against one exact V5 archive. Signed boundary differences are alternative minus reference in t/day. No preferred plan, recovery, capacity, costs, annualization or automatic application.',inputSchema:obj({archiveBase64,referencePlan:plan,alternativePlan:plan}),run:compare},
 replay_material_decision:{...model,description:'Recompute both plans from one exact V5 archive and verify every field of a saved decision JSON (exact bytes as base64). REPLAY_MATCH verifies reproducibility only, not author authenticity, facility suitability or approval. No file access or application.',inputSchema:obj({archiveBase64,decisionBase64}),run:replay}
};
export const MATERIAL_DECISION_DATA_SCHEMAS={compare_material_routing:record,replay_material_decision:obj({verification:{const:'REPLAY_MATCH'},recordSha256:hash,record})};
