/** Detached AD draft controller. Never applies or writes a city scenario. */
import {createAdProject,parseAdProject,replayAdProject,type AdProject,type AdSettings,type AdProjectReplay} from '../../../packages/core/src/adProject.ts'
import {encodeAdArchive,inspectAdConnectedArchive} from '../../../packages/core/src/adArchive.ts'
import {calculateAnaerobicDigestion,type AdInput,type AdResult} from '../../../packages/core/src/anaerobicDigestion.ts'
import {makeAdRecord,parseAdJson,replayAdRecord} from '../../../packages/core/src/adRecord.ts'
import {replayMrfProject} from '../../../packages/core/src/mrfProject.ts'
import {PROJECT_ARCHIVE_MAX_BYTES,projectJsonBytes} from '../../../packages/core/src/projectArchiveFormat.ts'
import {parseCanonicalEngineeringNumber} from '../../../packages/core/src/localizedNumber.ts'
export type DraftValue=null|number|string|DraftValue[]|{[key:string]:DraftValue}
export type DraftPath=(string|number)[]
export type AdDraft={base:AdProject|null;settings:DraftValue;raw:Record<string,string>;origin:AdProject['provenance']['ad']}
export type AdEvaluation={status:'READY'|'MISSING_INPUT'|'INVALID';result:AdResult|null;project:AdProjectReplay|null;document:AdProject|null;record:ReturnType<typeof makeAdRecord>|null;message:string}
export const AD_PROCESS_FIELDS=['addedWaterKgPerDay','slurryDensityKgPerM3','minHrtDays','maxOlrKgVsPerM3Day','workingVolumeFraction','regime','inletTempC','reactorTempC','slurryHeatCapacityKjPerKgK','heatLossKwhPerDay','auxElectricKwhPerDay','gasCaptureFraction','chpFractionOfCaptured','flareFractionOfCaptured','chpDestructionFraction','flareDestructionFraction','methaneLhvKwhPerNm3','chpElectricEfficiency','chpHeatEfficiency','ammoniaRetainedFraction','sulfideRetainedFraction','cakeSolidsFraction','cakeWaterFraction','cakeSolutesFraction','source'] as const
const blankSource=()=>({kind:'',citation:''})
const blankChemistry=()=>({volatileFractionOfSolids:null,degradableFractionOfVs:null,conversionFraction:null,substrate:{C:null,H:null,O:null,N:null,S:null},source:blankSource()})
export const blankAdFeed=()=>({id:'',wetKgPerDay:null,totalSolidsFraction:null,...blankChemistry()})
const blankProcess=()=>Object.fromEntries(AD_PROCESS_FIELDS.map(key=>[key,key==='regime'?'':key==='source'?blankSource():null])) as Record<string,DraftValue>
const edited=():AdDraft['origin']=>({status:'EDITED_ASSUMPTIONS',note:''})
export function blankAdDraft(base:AdProject|null=null):AdDraft{return {base,settings:null,raw:{},origin:edited()}}
export function projectAdDraft(document:AdProject):AdDraft{const d=parseAdProject(document);return {base:d,settings:structuredClone(d.ad) as DraftValue,raw:{},origin:structuredClone(d.provenance.ad)}}
export function adStreams(draft:AdDraft){if(!draft.base)return [];const r=replayMrfProject(draft.base.mrf);return r.status==='READY'&&r.result?r.result.process.terminalStreams.map(s=>({key:s.key,kind:s.kind,id:s.id,periodDays:r.result!.process.periodDays,wetMass:s.totals.wetMass,components:s.components.map(c=>({id:c.id,wetMass:c.wetMass,dryMass:c.dryMass,biodegradableDryMass:c.biodegradableDryMass}))})):[]}
export function chooseAdManual(draft:AdDraft):AdDraft{return {...draft,settings:{kind:'manual',input:{feeds:[blankAdFeed()],...blankProcess()}},raw:{},origin:edited()}}
export function chooseAdStream(draft:AdDraft,key:string):AdDraft{const s=adStreams(draft).find(x=>x.key===key);if(!s)throw new RangeError('Unknown terminal stream');return {...draft,settings:{kind:'mrf-terminal',streamKey:key,declarations:s.components.map(c=>({id:c.id,routeFraction:null,...blankChemistry()})),settings:blankProcess()},raw:{},origin:edited()}}
export function explicitAdExample(draft:AdDraft,input:AdInput):AdDraft{calculateAnaerobicDigestion(input);return {...draft,settings:{kind:'manual',input:structuredClone(input) as DraftValue},raw:{},origin:{status:'SYNTHETIC',note:'Explicit original stoichiometric teaching example; not measured plant data.'}}}
export function draftAt(root:DraftValue,path:DraftPath):DraftValue{let node=root;for(const key of path){if(!node||typeof node!=='object'||!Object.hasOwn(node,key))throw new RangeError('Unknown draft field');node=(node as Record<string|number,DraftValue>)[key]}return node}
function replaceAt(root:DraftValue,path:DraftPath,value:DraftValue):DraftValue{if(!path.length)return value;const next=structuredClone(root),owner=draftAt(next,path.slice(0,-1)),key=path[path.length-1];if(!owner||typeof owner!=='object'||!Object.hasOwn(owner,key))throw new RangeError('Unknown draft field');(owner as Record<string|number,DraftValue>)[key]=value;return next}
export const adPathKey=(path:DraftPath)=>path.join('.')
export function editAdField(draft:AdDraft,path:DraftPath,text:string,numeric:boolean):AdDraft{
 if(text.length>2000)throw new RangeError('Draft field too long');if(path[0]==='kind'||path[0]==='streamKey'||path[0]==='declarations'&&path.at(-1)==='id')throw new RangeError('Use explicit source selection');
 const current=draftAt(draft.settings,path);if(current!==null&&typeof current!=='number'&&typeof current!=='string')throw new RangeError('Scalar field required');const key=adPathKey(path),number=numeric?parseCanonicalEngineeringNumber(text):NaN;
 const raw={...draft.raw};if(numeric)raw[key]=text;else delete raw[key];return {...draft,settings:replaceAt(draft.settings,path,numeric?(Number.isFinite(number)?number:null):text),raw,origin:{...draft.origin,status:'EDITED_ASSUMPTIONS'}}
}
export function changeAdFeedCount(draft:AdDraft,index:number|null):AdDraft{
 const path=['input','feeds'],feeds=draftAt(draft.settings,path);if(!Array.isArray(feeds))throw new RangeError('Manual feed required');
 if(index===null&&feeds.length>=30||index!==null&&(feeds.length<=1||index<0||index>=feeds.length||!Number.isInteger(index)))throw new RangeError('Feed count outside bounds');
 const next=index===null?[...feeds,blankAdFeed()]:feeds.filter((_,i)=>i!==index),raw:Record<string,string>={};
 // Preserve malformed raw text of unaffected rows through removal/reindexing.
 for(const [key,value] of Object.entries(draft.raw)){const match=/^input\.feeds\.(\d+)\.(.*)$/.exec(key);if(index!==null&&match){const i=Number(match[1]);if(i===index)continue;raw[`input.feeds.${i>index?i-1:i}.${match[2]}`]=value}else raw[key]=value}
 return {...draft,settings:replaceAt(draft.settings,path,next),raw,origin:{...draft.origin,status:'EDITED_ASSUMPTIONS'}}
}
function incomplete(v:DraftValue):boolean{return v===null||v===''||typeof v==='object'&&v!==null&&Object.values(v).some(incomplete)}
export function evaluateAdDraft(draft:AdDraft):AdEvaluation{
 const empty={result:null,project:null,document:null,record:null};
 if(Object.values(draft.raw).some(text=>text.trim()!==''&&!Number.isFinite(parseCanonicalEngineeringNumber(text))))return {...empty,status:'INVALID',message:'Malformed numerical input.'};
 if(incomplete(draft.settings))return {...empty,status:'MISSING_INPUT',message:'Explicit AD fields are incomplete.'};
 try{const settings=parseAdJson(JSON.stringify(draft.settings)) as AdSettings;
 if(draft.base){const document=createAdProject(draft.base.mrf,settings,{ad:draft.origin}),project=replayAdProject(document);return {...empty,status:project.status,result:project.result?.ad.result??null,document,project,message:project.issues.map(i=>i.code+' '+i.path).join('; ')}}
 if(settings.kind!=='manual')throw new RangeError('A linked feed requires a V7 or V8 project');const result=calculateAnaerobicDigestion(settings.input);return {...empty,status:'READY',result,record:makeAdRecord('calculate',settings.input),message:''}
 }catch(e){return {...empty,status:'INVALID',message:e instanceof Error?e.message.slice(0,500):'Invalid AD input'}}
}
export async function inspectAdWorkspaceFile(name:string,bytes:Uint8Array){
 if(bytes.length>PROJECT_ARCHIVE_MAX_BYTES)throw new RangeError('File exceeds 1 MiB');
 if(name.toLowerCase().endsWith('.json')){const verified=replayAdRecord(parseAdJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));if(verified.record.operation!=='calculate')throw new RangeError('Linked record requires a V8 archive');return {draft:{...blankAdDraft(),settings:{kind:'manual',input:verified.record.input as DraftValue},origin:{status:'EDITED_ASSUMPTIONS',note:'Replayed standalone record; authenticity not established.'}} as AdDraft,status:'READY',kind:'AD JSON'}}
 const inspection=await inspectAdConnectedArchive(bytes);
 if(inspection.kind!=='mrf'&&inspection.kind!=='ad')throw new RangeError('V7 or V8 archive required');
 if(inspection.kind==='mrf'&&inspection.replay.status!=='READY'||inspection.kind==='ad'&&(inspection.replay.scopes.mrf!=='READY'||inspection.document.ad!==null&&inspection.replay.status!=='READY'))throw new RangeError('Source has incomplete or invalid model settings; keep the original file for correction.');
 const document=inspection.kind==='mrf'?createAdProject(inspection.document,null,{ad:edited()}):inspection.document;
 return {draft:projectAdDraft(document),status:inspection.replay.status,kind:inspection.kind==='mrf'?'V7':'V8'}
}
export async function exportAdWorkspace(result:AdEvaluation){
 if(result.status!=='READY'||!result.result)throw new RangeError('Recalculate a valid draft first');
 if(result.document)return {bytes:await encodeAdArchive(result.document),name:'openenviro-ad-v8.openenviro',type:'application/vnd.openenviro.project+zip'};
 if(!result.record)throw new RangeError('Missing AD record');return {bytes:projectJsonBytes(result.record),name:'openenviro-ad-record.json',type:'application/json'};
}
