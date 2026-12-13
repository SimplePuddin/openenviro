/** Portable exact connected-material solver. Node and browser supply the same model dependencies. */
export function createConnectedMaterialEngine({previewRouting,decodePlan,projectSha256,calculateMrf,MRF_PROJECT_MODEL_FINGERPRINT}){
const SCHEMA='openenviro-connected-material-plan-v1';
const SCOPE='PROJECT_BOUND_CONNECTED_MATERIAL_PREVIEW';
const LIMIT=512*1024;
const FIELDS=['wetMass','waterMass','dryMass','uncharacterizedDryMass','biodegradableDryMass','remainingDryMass'];
const ELEMENTS=['C','H','O','N','S','P'];
const TERMINALS=['DISPOSAL','OTHER_BOUNDARY','UNRESOLVED'];
const need=(ok,msg)=>{if(!ok)throw new RangeError(msg);};
function exact(v,keys,label){need(v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)),`Unexpected fields: ${label}`);return v;}
function rows(v,min,max,label){need(Array.isArray(v)&&v.length>=min&&v.length<=max,`Invalid row count: ${label}`);return v;}
function id(v){need(typeof v==='string'&&v.length<=64&&/^[A-Za-z]/.test(v)&&!/[^A-Za-z0-9_-]/.test(v),'Invalid identifier');return v;}
function zero(){return {...Object.fromEntries(FIELDS.map(k=>[k,0])),elementMasses:Object.fromEntries(ELEMENTS.map(k=>[k,0]))};}
function mass(n){need(Number.isFinite(n)&&n>=0&&n<=1e9,'Invalid connected mass');return n;}
function plus(a,b){for(const k of FIELDS)a[k]=mass(a[k]+b[k]);for(const k of ELEMENTS)a.elementMasses[k]=mass(a.elementMasses[k]+b.elementMasses[k]);return a;}
function sum(v){return v.reduce(plus,zero());}
function same(a,b){for(const [x,y] of [...FIELDS.map(k=>[a[k],b[k]]),...ELEMENTS.map(k=>[a.elementMasses[k],b.elementMasses[k]])])need(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=Math.max(1e-7,1e-10*Math.max(Math.abs(x),Math.abs(y))),'Connected material closure mismatch');}
function declaration(v){exact(v,['kind','citation'],'provenance');need(['SYNTHETIC','ASSUMPTION','MEASURED','PUBLISHED'].includes(v.kind)&&typeof v.citation==='string'&&v.citation.trim()&&[...v.citation].length<=512&&!/[\x00-\x1f\x7f]/.test(v.citation),'Explicit facility provenance required');return v;}
function allocation(v){for(const a of rows(v,1,30,'allocations')){exact(a,['componentId','fraction'],'allocation');id(a.componentId);}}
function validateStage(s){exact(s,['id','capacityTonnesPerHour','operatingHours','availabilityFraction','products','otherOutflow'],'stage');id(s.id);for(const p of rows(s.products,1,8,'products')){exact(p,['id','targetComponentIds','allocations'],'product');id(p.id);for(const c of rows(p.targetComponentIds,1,30,'targets'))id(c);allocation(p.allocations);}exact(s.otherOutflow,['id','allocations'],'other outflow');id(s.otherOutflow.id);allocation(s.otherOutflow.allocations);}
function boundPlan(bytes){need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=LIMIT,'Invalid connected plan size');return decodePlan(bytes);}
function basis(r){return {archiveSha256:r.basis.archiveSha256,routingPlanSha256:r.planSha256,mrfProjectFingerprint:MRF_PROJECT_MODEL_FINGERPRINT,periodDays:1,unit:'t/day'};}
function componentMap(r){return r.source.components.map(c=>({id:`c${c.componentIndex}`,componentIndex:c.componentIndex,componentName:c.componentName}));}
async function inspectConnected(archive,routingPlan){const r=await previewRouting(archive,routingPlan);return {status:'PLAN_REQUIRED',scope:SCOPE,basis:basis(r),projectBasis:r.basis,components:componentMap(r),inlets:r.destinations.filter(d=>d.disposition==='FACILITY_INLET'),planTemplate:{schema:SCHEMA,basis:basis(r),entryRoutes:[],facilities:[]}};}
async function previewConnected(archive,routingPlan,planBytes){
 need(planBytes instanceof Uint8Array&&planBytes.length>0&&planBytes.length<=LIMIT,'Invalid connected plan size');planBytes=new Uint8Array(planBytes);
 const p=exact(boundPlan(planBytes),['schema','basis','entryRoutes','facilities'],'connected plan');
 const r=await previewRouting(archive,routingPlan),b=basis(r);
 need(p.schema===SCHEMA,'Unsupported connected plan');exact(p.basis,Object.keys(b),'basis');need(Object.keys(b).every(k=>p.basis[k]===b[k]),'Stale or mismatched connected plan basis');
 const cmap=componentMap(r),initial=()=>cmap.map(c=>({id:c.id,...zero()}));
 const facilities=rows(p.facilities,1,4,'facilities'),index=new Map(),incoming=new Map(),inCount=new Map();let stages=0;
 for(const [i,f] of facilities.entries()) {exact(f,['id','provenance','stages','outputs'],'facility');id(f.id);need(!index.has(f.id),'Duplicate facility ID');index.set(f.id,i);incoming.set(f.id,initial());inCount.set(f.id,0);declaration(f.provenance);stages+=rows(f.stages,1,8,'stages').length;for(const s of f.stages)validateStage(s);rows(f.outputs,1,81,'output routes');}
 need(stages<=8,'At most eight stages across connected facilities');
 const inletIds=r.destinations.filter(d=>d.disposition==='FACILITY_INLET').map(d=>d.id),entries=new Map();
 for(const e of rows(p.entryRoutes,1,16,'entry routes')){exact(e,['destinationId','facilityId'],'entry route');id(e.destinationId);id(e.facilityId);need(inletIds.includes(e.destinationId)&&index.has(e.facilityId)&&!entries.has(e.destinationId),'Unknown or duplicate inlet ownership');entries.set(e.destinationId,e.facilityId);}
 need(entries.size===inletIds.length,'Each facility inlet must have one explicit owner');
 const links=[],terminal=initial(),boundaries=Object.fromEntries(TERMINALS.map(k=>[k,zero()]));
 function route(origin,target,components,fromIndex){
  exact(target,['kind','id'],'target');id(target.id);const total=sum(components);
  if(target.kind==='FACILITY'){need(index.has(target.id)&&index.get(target.id)>fromIndex,'Unknown, cyclic or backward facility route');const dest=incoming.get(target.id);need(components.length===dest.length,'Component inventory changed');for(const [i,c] of components.entries()){need(c.id===dest[i].id,'Component order changed');plus(dest[i],c);}inCount.set(target.id,inCount.get(target.id)+1);}
  else {need(TERMINALS.includes(target.kind),'Unknown terminal classification');need(components.length===terminal.length,'Component inventory changed');for(const [i,c] of components.entries()){need(c.id===terminal[i].id,'Component order changed');plus(terminal[i],c);}plus(boundaries[target.kind],total);}
  links.push({origin,target,components,vector:total});
 }
 for(const d of r.destinations){const parts=initial();for(const row of r.routes)if(row.destinationId===d.id)plus(parts[row.componentIndex],row.vector);same(sum(parts),d.vector);route({kind:'PROJECT_ROUTING',destinationId:d.id},d.disposition==='FACILITY_INLET'?{kind:'FACILITY',id:entries.get(d.id)}:{kind:d.disposition,id:d.id},parts,-1);}
 const results=[];
 for(const [i,f] of facilities.entries()){
  need(inCount.get(f.id)>0,'Facility must have explicit upstream ownership');
  const input=incoming.get(f.id);const result=calculateMrf({periodDays:1,components:input,stages:f.stages});
  const outputMap=new Map();for(const o of f.outputs){exact(o,['streamKey','target'],'output route');need(typeof o.streamKey==='string'&&!outputMap.has(o.streamKey),'Duplicate or invalid output stream key');outputMap.set(o.streamKey,o.target);}
  need(outputMap.size===result.terminalStreams.length,'Every facility output, including zero, must be routed exactly once');
  for(const stream of result.terminalStreams){need(outputMap.has(stream.key),'Missing or unknown facility output');same(sum(stream.components),stream.totals);route({kind:'FACILITY_OUTPUT',facilityId:f.id,streamKey:stream.key},outputMap.get(stream.key),stream.components,i);}
  results.push({id:f.id,provenance:f.provenance,feed:result.totals.input,output:result.totals.output,stages:result.stages.map(s=>({id:s.id,capacityWetMass:s.capacityWetMass,processedWetMass:s.processedTotals.wetMass,bypassWetMass:s.capacityBypass.totals.wetMass,unusedCapacityWetMass:s.unusedCapacityWetMass})),productWetMass:result.totals.products.wetMass,capacityBypassWetMass:result.totals.capacityBypass.wetMass});
  same(result.totals.input,result.totals.output);
 }
 for(const [i,c] of r.source.components.entries())same(c.vector,terminal[i]);
 const total=sum(terminal);same(total,r.source.vector);same(total,sum(Object.values(boundaries)));
 return {status:'PREVIEW',scope:SCOPE,schema:'openenviro-connected-material-report-v1',basis:b,projectBasis:r.basis,connectedPlanSha256:await projectSha256(planBytes),components:cmap,source:{vector:r.source.vector,outsideSelectionWetMass:r.source.outsideSelectionWetMass,provenance:r.source.provenance},facilities:results,links,closure:{status:'BALANCED_WITHIN_TOLERANCE',terminalComponents:terminal,terminal:total,byDisposition:boundaries},application:'NOT_APPLIED',authenticity:'NOT_ESTABLISHED',limitations:['ONE_SELECTED_MUNICIPAL_DESIGN_DAY_ONLY','EXPLICIT_ACYCLIC_MRF_SEPARATION_ONLY','NO_CHEMICAL_OR_ENERGY_TRANSFORMATION','NO_ANNUALIZATION_OR_AVOIDED_DISPOSAL_CLAIM','PRODUCT_IS_NOT_VERIFIED_RECOVERY','OUTSIDE_SELECTION_COMPOSITION_UNKNOWN']};
}
return {inspectConnected,previewConnected};
}
