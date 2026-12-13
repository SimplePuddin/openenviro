/** Shared portable PR31A routing engine. Archive replay and equations are unchanged. */
import {inspectMaterialArchive} from '../../packages/core/src/materialArchive.ts';
import {readProjectJson,projectJsonBytes,projectSha256} from '../../packages/core/src/projectArchiveFormat.ts';
const SCHEMA='openenviro-material-routing-plan-v1';
const SCOPE='PROJECT_BOUND_MATERIAL_ROUTING_PREVIEW';
const ELEMENTS=['C','H','O','N','S','P'];
const FIELDS=['wetMass','waterMass','dryMass','uncharacterizedDryMass','biodegradableDryMass','remainingDryMass'];
const DISPOSITIONS=['FACILITY_INLET','DISPOSAL','OTHER_BOUNDARY','UNRESOLVED'];
const MAX_MASS=1e9; // t/day = 1e12 kg/day, same upper scale as facility ledger.
const need=(ok,message)=>{if(!ok)throw new RangeError(message);};
function exact(value,keys,label){need(value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k)),`Unexpected fields: ${label}`);return value;}
function finite(n,high=MAX_MASS){need(typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=high,'Invalid mass or fraction');return n===0?0:n;}
function close(a,b,rel=1e-10){need(Math.abs(a-b)<=Math.max(1e-7,rel*Math.max(Math.abs(a),Math.abs(b))),`Material balance mismatch: ${a} vs ${b}`);}
function zero(){return {...Object.fromEntries(FIELDS.map(k=>[k,0])),elementMasses:Object.fromEntries(ELEMENTS.map(k=>[k,0]))};}
function scale(v,f){const r=zero();for(const k of FIELDS)r[k]=finite(v[k])*f;for(const k of ELEMENTS)r.elementMasses[k]=finite(v.elementMasses[k])*f;return r;}
function add(a,b){for(const k of FIELDS)a[k]=finite(a[k]+b[k]);for(const k of ELEMENTS)a.elementMasses[k]=finite(a.elementMasses[k]+b.elementMasses[k]);return a;}
function balance(v){close(v.wetMass,v.waterMass+v.dryMass);close(v.dryMass,v.uncharacterizedDryMass+ELEMENTS.reduce((s,k)=>s+v.elementMasses[k],0));close(v.dryMass,v.biodegradableDryMass+v.remainingDryMass);return v;}
function equalVector(a,b){for(const k of FIELDS)close(a[k],b[k]);for(const k of ELEMENTS)close(a.elementMasses[k],b.elementMasses[k]);}
function destinationId(s){need(typeof s==='string'&&s.length<=64&&/^[A-Za-z]/.test(s)&&!/[^A-Za-z0-9_-]/.test(s),'Invalid destination ID');return s;}
async function source(archive){archive=ownMaterialBytes(archive,1048576);const {document,replay}=await inspectMaterialArchive(archive);need(replay.status==='READY'&&replay.result,'V5 project replay must be READY');const r=replay.result,p=document.transport.operations.engineering.project,s=r.source;
 need(s.unit==='t/day'&&s.stream.startsWith('municipal.'),'Overlapping fleet/service load is not a municipal routing source');
 finite(s.availableWetMass);finite(s.effectiveWetMass);finite(s.share,1);need(s.effectiveWetMass<=s.availableWetMass,'Selected mass exceeds available mass');
 const basis={archiveSha256:await projectSha256(archive),projectId:p.id,projectRevision:p.revision,designYear:r.designYear,representedDays:r.representedDays,materialModelFingerprint:document.model.fingerprint,sourceStream:s.stream,selectedShare:s.share,unit:'t/day'};
 const components=r.streams.map((v,index)=>({componentIndex:index,componentName:v.name,vector:balance(scale(v,1))}));
 const total=balance(components.reduce((sum,row)=>add(sum,row.vector),zero()));
 // The existing physical characterization accepts composition sums within 1e-9.
 close(total.wetMass,s.effectiveWetMass,1e-9);
 return {basis,source:{availableWetMass:s.availableWetMass,selectedWetMass:s.effectiveWetMass,outsideSelectionWetMass:s.availableWetMass-s.effectiveWetMass,vector:total,components,provenance:document.provenance}};
}
export async function inspectRouting(archive){const s=await source(archive);return {status:'PLAN_REQUIRED',scope:SCOPE,...s,planTemplate:{schema:SCHEMA,basis:s.basis,destinations:[],allocations:s.source.components.map(c=>({componentIndex:c.componentIndex,componentName:c.componentName,shares:[]}))}};}
export async function previewRouting(archive,planBytes){archive=ownMaterialBytes(archive,1048576);planBytes=ownMaterialBytes(planBytes,524288);const p=exact(decodePlan(planBytes),['schema','basis','destinations','allocations'],'plan');const s=await source(archive);need(p.schema===SCHEMA,'Unsupported plan schema');
 exact(p.basis,Object.keys(s.basis),'basis');need(Object.keys(s.basis).every(k=>p.basis[k]===s.basis[k]),'Stale or mismatched project/source basis');
 need(Array.isArray(p.destinations)&&p.destinations.length>=1&&p.destinations.length<=16,'One to sixteen explicit destinations required');
 const dest=new Map();for(const raw of p.destinations){const d=exact(raw,['id','disposition'],'destination'),id=destinationId(d.id);need(!dest.has(id)&&DISPOSITIONS.includes(d.disposition),'Duplicate destination or invalid disposition');dest.set(id,{id,disposition:d.disposition,vector:zero()});}
 need(Array.isArray(p.allocations)&&p.allocations.length===s.source.components.length,'Each component needs one allocation');
 const routes=[];
 for(const [i,c] of s.source.components.entries()){
  const row=exact(p.allocations[i],['componentIndex','componentName','shares'],'allocation');need(row.componentIndex===i&&row.componentName===c.componentName,'Component identity or order differs');need(Array.isArray(row.shares)&&row.shares.length>=1&&row.shares.length<=dest.size,'Explicit component shares required');
  const used=new Set(),allocated=zero();let fraction=0;
  for(const raw of row.shares){const share=exact(raw,['destinationId','fraction'],'share'),id=destinationId(share.destinationId);need(dest.has(id)&&!used.has(id),'Unknown or duplicate destination in allocation');used.add(id);const f=finite(share.fraction,1);fraction+=f;const v=balance(scale(c.vector,f));add(allocated,v);add(dest.get(id).vector,v);routes.push({componentIndex:i,componentName:c.componentName,destinationId:id,fraction:f,vector:v});}
  need(Math.abs(fraction-1)<=1e-12,'Every component must allocate 100% explicitly; declare unresolved as needed');equalVector(allocated,c.vector);
 }
 const destinations=[...dest.values()].map(d=>({...d,vector:balance(d.vector)}));const total=balance(destinations.reduce((sum,d)=>add(sum,d.vector),zero()));equalVector(total,s.source.vector);
 const unresolvedWetMass=destinations.filter(d=>d.disposition==='UNRESOLVED').reduce((n,d)=>n+d.vector.wetMass,0);
 return {status:'PREVIEW',scope:SCOPE,...s,planSha256:await projectSha256(planBytes),routes,destinations,closure:{status:'BALANCED_WITHIN_TOLERANCE',allocated:total,unresolvedWetMass},application:'NOT_APPLIED',authenticity:'NOT_ESTABLISHED',limitations:['ONE_SELECTED_MUNICIPAL_STREAM_ONLY','NO_PROCESS_TRANSFORMATION_OR_CAPACITY','ELEMENTAL_AND_BIODEGRADABLE_ARE_PARALLEL_DRY_MASS_VIEWS','OUTSIDE_SELECTION_COMPOSITION_UNKNOWN','DESTINATION_SUITABILITY_NOT_VERIFIED']};
}

/** Convert an explicit editor draft to the original exact plan contract. No normalization. */
export function percentFraction(text){
 need(typeof text==='string'&&/^\d+(?:[.,]\d+)?(?:[eE][+-]?\d+)?$/.test(text.trim()),'Enter an explicit percentage (0–100), decimal point or comma; no grouping');
 const n=Number(text.trim().replace(',','.'));need(Number.isFinite(n)&&n>=0&&n<=100,'Percentage must be between 0 and 100');const f=n/100;need((f>0)||(n===0&&!/[1-9]/.test(text.trim().split(/[eE]/)[0])),'Percentage underflows numeric precision');return f;
}
export function editorPlan(inspection,destinations,rows){
 need(inspection?.status==='PLAN_REQUIRED'&&Array.isArray(destinations)&&destinations.length>=1&&destinations.length<=16,'Select an archive and one to sixteen destinations');
 const ids=new Set();for(const d of destinations){destinationId(d.id);need(DISPOSITIONS.includes(d.disposition)&&!ids.has(d.id),'Classify each unique destination');ids.add(d.id);}
 need(Array.isArray(rows)&&rows.length===inspection.source.components.length,'Every component requires an allocation');
 const allocations=inspection.source.components.map((c,i)=>{
  need(Array.isArray(rows[i])&&rows[i].length===destinations.length,'Each percentage must be explicit');
  const shares=destinations.map((d,j)=>({destinationId:d.id,fraction:percentFraction(rows[i][j])}));
  need(Math.abs(shares.reduce((sum,x)=>sum+x.fraction,0)-1)<=1e-12,'Every component must allocate exactly 100%');
  return {componentIndex:c.componentIndex,componentName:c.componentName,shares};
 });return {schema:SCHEMA,basis:inspection.basis,destinations:destinations.map(d=>({id:d.id,disposition:d.disposition})),allocations};
}
// TextEncoder may be supplied by another realm (the embedded VM harness).
// Return a local Uint8Array so the strict byte-ingress checks remain valid.
export function encodePlan(plan){return new Uint8Array(projectJsonBytes(plan));}
/** Snapshot before any await; never hash caller-owned mutable buffers. */
export function ownMaterialBytes(bytes,max){need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=max,'Invalid material file size');return new Uint8Array(bytes);}
/** The shared archive reader normalizes signed zero. Plan ingestion must also
 * reject a mathematically nonzero numeric token that rounded to zero. Strings
 * are skipped; existing strict JSON syntax/duplicate-key checks remain intact. */
export function decodePlan(bytes){
 const owned=ownMaterialBytes(bytes,524288),p=readProjectJson(owned);
 const text=new TextDecoder('utf-8',{fatal:true}).decode(owned);
 for(const m of text.matchAll(/"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g)){
  const token=m[0];if(token[0]!=='"')need(Number(token)!==0||!/[1-9]/.test(token.split(/[eE]/)[0]),'Numeric plan token underflow');
 }return p;
}
