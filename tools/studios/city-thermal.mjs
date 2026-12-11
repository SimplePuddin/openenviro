/** Portable city/thermal decision studio. No main app storage, network or implicit terminal choices. */
import {calculateCityThermalAlternative} from '../../packages/core/src/cityThermalAlternative.ts';
import {parseProjectDocument} from '../../packages/core/src/projectSchema.ts';
import {inspectProjectArchive} from '../../packages/core/src/projectArchive.ts';
import {parseProjectJson,serializeProjectJson,projectSha256,PROJECT_ARCHIVE_MAX_BYTES,PROJECT_ARCHIVE_PART_MAX_BYTES} from '../../packages/core/src/projectArchiveFormat.ts';
import {makeThermalRecord,replayThermalRecord,THERMAL_JSON_LIMIT} from '../../packages/core/src/thermalRecord.ts';
const encode=new TextEncoder(),decode=new TextDecoder('utf-8',{fatal:true});
const sha=async text=>'sha256:'+await projectSha256(encode.encode(text));
const hashes={project:doc=>sha(serializeProjectJson(doc).slice(0,-1)),text:sha};
const dispositions=['DISPOSAL','OTHER_BOUNDARY','UNRESOLVED'];
const check=(ok,message)=>{if(!ok)throw new RangeError(message);};
export async function inspectCity(bytes,name){
 check(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=PROJECT_ARCHIVE_MAX_BYTES,'City file size limit');
 let document;
 if(/\.openenviro$/i.test(name))document=(await inspectProjectArchive(bytes)).document;
 else {check(/\.json$/i.test(name)&&bytes.length<=PROJECT_ARCHIVE_PART_MAX_BYTES,'Use a V1 .openenviro or project .json file');document=parseProjectDocument(parseProjectJson(decode.decode(bytes)));}
 const report=await calculateCityThermalAlternative({project:document,alternative:null},hashes);
 check(report.values,'Shared city is incomplete or invalid: '+(report.issues??[]).map(x=>x.field+': '+x.code).join(', '));
 return {document,basis:report.values.basis,baseline:report.values.baseline};
}
export function inspectThermal(text){
 check(typeof text==='string'&&encode.encode(text).length<=THERMAL_JSON_LIMIT,'Thermal record size limit');
 const {record}=replayThermalRecord(text),t=record.result.throughput;
 const outputs=[{key:'unallocated',mass:null},{key:'bypass',mass:t.bypassWetKgPerDay},...Object.entries(record.result.products).map(([key,value])=>({key,mass:value.massKgPerDay}))];
 return {recordText:text,operation:record.operation,requestedKgPerDay:t.requestedWetKgPerDay,processedKgPerDay:t.processedWetKgPerDay,outputs,feedSource:record.input.feed.source,yieldSource:record.input.yieldSource,agentKgPerDay:t.agentKgPerDay};
}
export function exampleRecord(example){return JSON.stringify(makeThermalRecord(example.operation,example.input));}
export async function compareCityThermal(document,recordText,choices){
 const study=inspectThermal(recordText),keys=study.outputs.map(x=>x.key);
 check(choices&&typeof choices==='object'&&!Array.isArray(choices)&&Object.keys(choices).length===keys.length&&keys.every(key=>Object.hasOwn(choices,key)&&dispositions.includes(choices[key])),'Explicitly classify every output, including zero-flow outputs');
 // A separate terminal per stream prevents unintentional merging. Classification
 // describes a declared boundary, never an inferred recovery or sale.
 const destinations=Object.fromEntries(keys.filter(k=>k!=='unallocated').map(k=>[k,'terminal-'+k]));
 const request={project:parseProjectDocument(document),alternative:{recordText,destinations,residualDestination:'terminal-unallocated',terminalDispositions:keys.map(key=>({id:'terminal-'+key,disposition:choices[key]}))}};
 const calculation=await calculateCityThermalAlternative(request,hashes);
 check(calculation.values?.alternative,'Shared city is incomplete or invalid');
 return {schemaVersion:'openenviro-city-thermal-study-v1',scope:'DECLARED_DESIGN_DAY_SCREENING',request,calculation,limitations:['One counterfactual design day; do not add to the original city residual.','Feed chemistry, yields and terminal fates are declarations, not observed data.','Gross terminal mass includes external agents. A positive unresolved mass suppresses disposal difference.','No annualization, plant design, verified recovery, cost, emissions or external acceptance.']};
}
