import {createHash} from 'node:crypto';
/** Test-only declarations from the accepted analytic fixtures, never shipped in HTML. */
const targets=['digester','compost','thermal','landfill','external','unresolved'];
export function intakeFields(plan){
 const values={annualization:plan.annualization,repeatAssumption:plan.repeatAssumption??''};
 for(const [i,id] of targets.entries()){
  const d=plan.destinations.find(d=>d.id===id);
  if(i<4)values[`destination.${i}.capacity`]=String(d?.capacityWetTonnesPerDay??'');
  values[`destination.${i}.provenance.kind`]=d?.provenance.kind??'';
  values[`destination.${i}.provenance.citation`]=d?.provenance.citation??'';
 }
 for(const [i,a] of plan.allocations.entries())for(const [j,id] of targets.entries())values[`share.${i}.${j}`]=a.shares.find(s=>s.destinationId===id)?String(a.shares.find(s=>s.destinationId===id).partsPerMillion/10000):'';
 return values;
}
export function processFields(plan){
 const result={};function walk(v,keys){if(v!==null&&typeof v==='object'){for(const [k,x] of Object.entries(v))walk(x,[...keys,k]);}else result[keys.join('.')]=v===null?'':String(v);}
 for(const [k,v] of Object.entries(plan))if(!['schema','basis','destinationId','thermalDestinationId','landfillDestinationId'].includes(k))walk(v,[k]);
 for(const key of Object.keys(result))if(/^(declarations|oxidation)\.\d+\.id$/.test(key))delete result[key];return result;
}
export const fieldId=key=>'field-'+key.replaceAll('.','-');

// Independent byte oracle for the local study container. Not shipped in HTML.
export const studySlots=['archive','routing','connected','intake','disposal','ad','compost','residue'];
export function studyManifest(parts){return {schema:'openenviro-own-project-bundle-v1',slots:parts.map((p,i)=>({bytes:p.length,sha256:createHash('sha256').update(p).digest('hex'),slot:studySlots[i]}))};}
export function studyBytes(parts,manifest=studyManifest(parts)){
 const text=Buffer.from(typeof manifest==='string'?manifest:JSON.stringify(manifest)+'\n');const header=Buffer.alloc(12);header.write('OEWORK1\n');header.writeUInt32BE(text.length,8);return Buffer.concat([header,text,...parts]);
}

// Explicit synthetic values for the bounded upstream editor; not product defaults.
export const guidedRoutingFields=()=>Object.fromEntries([['75','25','0','0'],['50','25','0','25']].flatMap((row,i)=>row.map((v,j)=>[`route.${i}.${j}`,v])));
export const guidedNetworkFields=()=>({'stage.capacityTonnesPerHour':'6,5','stage.operatingHours':'10','stage.availability':'100','facility.kind':'SYNTHETIC','facility.citation':'Independent synthetic screening case, not measured.', 'component.0.target':'YES','component.0.product':'80','component.0.other':'0','component.1.target':'NO','component.1.product':'0','component.1.other':'10','output.product':'OTHER_BOUNDARY','output.other':'UNRESOLVED','output.capacity-bypass':'UNRESOLVED','output.final-reject':'DISPOSAL'});

export function partialStudyBytes(parts,override){
 const entries=parts.flatMap((p,i)=>p===null?[]:[{p,slot:studySlots[i]}]);
 const manifest=override??{schema:'openenviro-own-project-partial-v2',slots:entries.map(({p,slot})=>({bytes:p.length,sha256:createHash('sha256').update(p).digest('hex'),slot}))};
 const text=Buffer.from(typeof manifest==='string'?manifest:JSON.stringify(manifest)+'\n'),header=Buffer.alloc(12);header.write('OEWORK2\n');header.writeUInt32BE(text.length,8);return Buffer.concat([header,text,...entries.map(x=>x.p)]);
}

// Independent two-product input fixture; no inferred measurements.
export const guidedNetwork2Fields=()=>({...guidedNetworkFields(),'component.0.target2':'NO','component.0.product2':'0','component.1.target2':'YES','component.1.product2':'50','output.product2':'OTHER_BOUNDARY'});

export function expectedNetwork2(basis){
 const shares=(a,b)=>[{componentId:'c0',fraction:a},{componentId:'c1',fraction:b}];
 return {schema:'openenviro-connected-material-plan-v1',basis,entryRoutes:[{destinationId:'sorting-inlet',facilityId:'sorting'}],facilities:[{id:'sorting',provenance:{kind:'SYNTHETIC',citation:'Independent synthetic screening case, not measured.'},stages:[{id:'sorting',capacityTonnesPerHour:6.5,operatingHours:10,availabilityFraction:1,products:[{id:'product',targetComponentIds:['c0'],allocations:shares(.8,0)},{id:'product2',targetComponentIds:['c1'],allocations:shares(0,.5)}],otherOutflow:{id:'other',allocations:shares(0,.1)}}],outputs:[['product','product','OTHER_BOUNDARY'],['product','product2','OTHER_BOUNDARY'],['other','other','UNRESOLVED'],['capacity-bypass','capacity-bypass','UNRESOLVED'],['final-reject','final-reject','DISPOSAL']].map(([kind,id,terminal])=>({streamKey:JSON.stringify([kind,'sorting',id]),target:{kind:terminal,id:'sorting-'+id}}))}]};
}
export function assertNetwork2Mass(assert,report){
 const outputs=report.links.filter(l=>l.origin.kind==='FACILITY_OUTPUT');const expected={'sorting-product':36,'sorting-product2':10,'sorting-other':2,'sorting-capacity-bypass':0,'sorting-final-reject':17};
 assert.equal(outputs.length,5);for(const l of outputs){assert.ok(Object.hasOwn(expected,l.target.id));assert.ok(Math.abs(l.vector.wetMass-expected[l.target.id])<1e-9,JSON.stringify(l));}
 assert.equal(new Set(outputs.map(x=>x.target.id)).size,5);assert.equal(report.closure.status,'BALANCED_WITHIN_TOLERANCE');assert.equal(report.closure.terminal.wetMass,100);
 assert.equal(report.closure.byDisposition.OTHER_BOUNDARY.wetMass,46);assert.ok(Math.abs(report.closure.byDisposition.DISPOSAL.wetMass-42)<1e-9);assert.ok(Math.abs(report.closure.byDisposition.UNRESOLVED.wetMass-12)<1e-9);
}
