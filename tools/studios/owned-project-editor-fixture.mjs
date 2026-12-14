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
