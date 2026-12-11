/** Read-only alternative comparison. The caller supplies the same portable archive/plan engine.
 * No external reports, files, providers, inferred treatment, or project mutation. */
const decisionKinds=['FACILITY_INLET','DISPOSAL','OTHER_BOUNDARY','UNRESOLVED'];
const decisionFields=['wetMass','waterMass','dryMass','uncharacterizedDryMass','biodegradableDryMass','remainingDryMass'];
const decisionElements=['C','H','O','N','S','P'];
const decisionSchema='openenviro-material-routing-decision-v1';
const decisionCheck=(ok,message)=>{if(!ok)throw new RangeError(message);};
function decisionVector(){return {...Object.fromEntries(decisionFields.map(k=>[k,0])),elementMasses:Object.fromEntries(decisionElements.map(k=>[k,0]))};}
function decisionAdd(a,b){for(const k of decisionFields)a[k]+=b[k];for(const k of decisionElements)a.elementMasses[k]+=b.elementMasses[k];}
function decisionDelta(a,b){const v=decisionVector();for(const k of decisionFields)v[k]=b[k]-a[k];for(const k of decisionElements)v.elementMasses[k]=b.elementMasses[k]-a.elementMasses[k];return v;}
function decisionTotals(result){const by=Object.fromEntries(decisionKinds.map(k=>[k,decisionVector()]));for(const d of result.destinations){decisionCheck(Object.hasOwn(by,d.disposition),'Unknown boundary');decisionAdd(by[d.disposition],d.vector);}return by;}
const decisionText=bytes=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
/** Compare two explicit plans against one exact V5 archive, recalculating both.
 * Plans in the record are canonical JSON objects; hashes cover their canonical bytes. */
export async function compareMaterialPlans(archive,referencePlan,alternativePlan,engine){
 decisionCheck(archive instanceof Uint8Array&&archive.length>0&&archive.length<=1048576,'V5 archive required');
 const owned=new Uint8Array(archive),rBytes=engine.encodePlan(referencePlan),aBytes=engine.encodePlan(alternativePlan);
 const r=await engine.previewRouting(owned,rBytes),a=await engine.previewRouting(owned,aBytes);
 decisionCheck(r.status==='PREVIEW'&&a.status==='PREVIEW'&&r.application==='NOT_APPLIED'&&a.application==='NOT_APPLIED'&&r.closure.status==='BALANCED_WITHIN_TOLERANCE'&&a.closure.status==='BALANCED_WITHIN_TOLERANCE','Two balanced, unapplied previews required');
 decisionCheck(decisionText(engine.encodePlan(r.basis))===decisionText(engine.encodePlan(a.basis)),'Different project/source basis');
 const rt=decisionTotals(r),at=decisionTotals(a);
 const record={schema:decisionSchema,scope:'SAME_PROJECT_MATERIAL_ROUTING_COMPARISON',basis:r.basis,reference:{plan:engine.decodePlan(rBytes),planSha256:r.planSha256},alternative:{plan:engine.decodePlan(aBytes),planSha256:a.planSha256},boundaries:decisionKinds.map(disposition=>({disposition,reference:rt[disposition],alternative:at[disposition],delta:decisionDelta(rt[disposition],at[disposition])})),unresolvedPresent:r.closure.unresolvedWetMass>0||a.closure.unresolvedWetMass>0,application:'NOT_APPLIED',authenticity:'NOT_ESTABLISHED',limitations:['DECLARED_BOUNDARY_DIFFERENCES_ONLY','FACILITY_INLET_IS_NOT_RECOVERY','NO_CAPACITY_PROCESS_COST_OR_ANNUALIZATION','NO_AUTOMATIC_RECOMMENDATION']};
 // Enforce the existing bounded JSON format at creation, not only on import.
 engine.encodePlan(record);return record;
}
/** Reject corrupt, stale, forged, or extra fields; never trust imported totals. */
export async function replayMaterialDecision(archive,bytes,engine){
 decisionCheck(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=524288,'Decision record exceeds 512 KiB');
 const imported=engine.decodePlan(bytes);
 decisionCheck(imported?.schema===decisionSchema&&imported.reference?.plan&&imported.alternative?.plan,'Unsupported decision record');
 const fresh=await compareMaterialPlans(archive,imported.reference.plan,imported.alternative.plan,engine);
 decisionCheck(decisionText(engine.encodePlan(imported))===decisionText(engine.encodePlan(fresh)),'Decision record differs from recalculated result');return fresh;
}
