/** Versioned local study transaction. The existing engine is the only calculator.
 * Selection is not an archive change, physical application, or certification. */
export const CONNECTED_STUDY_ADAPTER='connected-material-preview-v1.1';
export function createConnectedSession({previewConnected,decodePlan,encodePlan}){
 const check=(ok,msg)=>{if(!ok)throw new RangeError(msg);};
 const copy=(b,max)=>{check(b instanceof Uint8Array&&b.length>0&&b.length<=max,'Invalid study file size');return new Uint8Array(b);};
 const clone=v=>structuredClone(v);
 const exact=(v,keys)=>{check(v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)),'Unexpected study fields');return v;};
 const eq=(a,b)=>new TextDecoder().decode(encodePlan(a))===new TextDecoder().decode(encodePlan(b));
 const safeInt=n=>Number.isSafeInteger(n)&&n>=0;
 const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
 const id=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(s);
 const boundaries=['DISPOSAL','OTHER_BOUNDARY','UNRESOLVED'];
 const fields=['wetMass','waterMass','dryMass'];
 let generation=0,head=0,sequence=0,studyId=null,history=[],cursor=-1,pending=null,source=null;
 const selected=()=>history[cursor]??null;
 const state=()=>({head,studyId,sequence,decision:selected()?.decision??null,current:selected()?clone(selected().report):null,pending:pending?{id:pending.id,head:pending.head,report:clone(pending.option.report),difference:clone(pending.difference)}:null,canUndo:cursor>0,canRedo:cursor>=0&&cursor<history.length-1});
 const expect=h=>check(h===head&&selected(),'Stale or missing study head');
 function begin(){pending=null;return ++generation;}
 function still(token){check(token===generation,'Stale or cancelled study request');}
 function record(option,seq,decision=option.decision){const r=option.report;return {schema:'openenviro-connected-study-v1',scope:'SELECTED_DESIGN_DAY_OPTION',projectId:r.projectBasis.projectId,archiveProjectRevision:r.projectBasis.projectRevision,studyId,studySequence:seq,inputs:{archiveSha256:r.basis.archiveSha256,routingPlanSha256:r.basis.routingPlanSha256,connectedPlanSha256:r.connectedPlanSha256},models:{material:r.projectBasis.materialModelFingerprint,mrf:r.basis.mrfProjectFingerprint,adapter:CONNECTED_STUDY_ADAPTER},decision,application:'NOT_APPLIED',authenticity:'NOT_ESTABLISHED'};}
 function checkSide(bytes,expected){
  const v=exact(decodePlan(copy(bytes,16384)),Object.keys(expected));
  exact(v.inputs,Object.keys(expected.inputs));exact(v.models,Object.keys(expected.models));
  check(id(v.studyId)&&safeInt(v.studySequence)&&v.studySequence<Number.MAX_SAFE_INTEGER&&Number.isSafeInteger(v.archiveProjectRevision)&&v.archiveProjectRevision>0&&Object.values(v.inputs).every(hex),'Invalid study identity');
  check(['SELECTED','PREVIEW_ONLY'].includes(v.decision)&&eq(v,{...expected,studyId:v.studyId,studySequence:v.studySequence,decision:v.decision}),'Study sidecar differs from replayed inputs or models');return v;
 }
 async function replay(a,r,c){const report=await previewConnected(a,r,c);check(report.status==='PREVIEW'&&report.application==='NOT_APPLIED'&&report.authenticity==='NOT_ESTABLISHED'&&report.closure.status==='BALANCED_WITHIN_TOLERANCE','Balanced unapplied preview required');check(new TextEncoder().encode(JSON.stringify(report)).length<=4194304,'Study report exceeds 4 MiB');return {bytes:c,report,decision:'PREVIEW_ONLY'};}
 function diff(a,b){
  check(eq(a.basis,b.basis)&&eq(a.projectBasis,b.projectBasis),'Study source, period or model differs');
  const byDisposition=Object.fromEntries(boundaries.map(k=>[k,Object.fromEntries(fields.map(f=>[f,b.closure.byDisposition[k][f]-a.closure.byDisposition[k][f]]))]));
  const ids=[...new Set([...a.facilities,...b.facilities].map(x=>x.id))];
  const facilities=ids.map(id=>{const x=a.facilities.find(f=>f.id===id),y=b.facilities.find(f=>f.id===id);return {id,reference:x?{feed:x.feed.wetMass,bypass:x.capacityBypassWetMass,stages:clone(x.stages)}:null,alternative:y?{feed:y.feed.wetMass,bypass:y.capacityBypassWetMass,stages:clone(y.stages)}:null};});
  return {byDisposition,facilities,application:'NOT_APPLIED'};
 }
 async function open(archive,routing,connected,side=null){
  const token=begin(),a=copy(archive,1048576),r=copy(routing,524288),c=copy(connected,524288),s=side===null?null:copy(side,16384);
  const option=await replay(a,r,c);still(token);
  const identity=option.report.connectedPlanSha256;
  const imported=s?checkSide(s,{...record(option,0),studyId:null}):null;
  // Commit all inputs at once, only after every file has been validated.
  source={a,r};studyId=imported?.studyId??('study-'+identity.slice(0,32));sequence=imported?.studySequence??0;
  history=[option];cursor=0;head++;return state();
 }
 async function propose(connected,expectedHead){
  expect(expectedHead);const token=begin(),c=copy(connected,524288),base=selected();
  const option=await replay(source.a,source.r,c);still(token);expect(expectedHead);
  pending={id:'proposal-'+token,head,option,difference:diff(base.report,option.report)};return state();
 }
 function approve(proposalId,expectedHead){
  expect(expectedHead);check(pending&&pending.id===proposalId&&pending.head===head,'Stale or missing proposal');
  check(cursor<7,'Study history limit: export and start a new study');check(sequence<Number.MAX_SAFE_INTEGER-1,'Study sequence limit');
  const option={...pending.option,decision:'SELECTED'};history=history.slice(0,cursor+1);history.push(option);cursor++;sequence++;head++;begin();return state();
 }
 function undo(expectedHead){expect(expectedHead);check(cursor>0,'Nothing to undo');check(sequence<Number.MAX_SAFE_INTEGER-1,'Study sequence limit');cursor--;sequence++;head++;begin();return state();}
 function redo(expectedHead){expect(expectedHead);check(cursor<history.length-1,'Nothing to redo');check(sequence<Number.MAX_SAFE_INTEGER-1,'Study sequence limit');cursor++;sequence++;head++;begin();return state();}
 function cancel(){begin();return state();}
 function exportFiles(){const option=selected();check(option,'No study is open');const sidecar=encodePlan(record(option,sequence));check(sidecar.length<=16384,'Study sidecar too large');return {archive:new Uint8Array(source.a),routing:new Uint8Array(source.r),connected:new Uint8Array(option.bytes),sidecar};}
 return {state,open,propose,approve,undo,redo,cancel,exportFiles};
}
