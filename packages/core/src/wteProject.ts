/** V9 detached WtE replay. V7 or V8 base is immutable; no municipal writeback. */
import {parseMrfProject,replayMrfProject,type MrfProject,type MrfProjectResult,type MrfReplay} from './mrfProject.ts';
import {parseAdProject,replayAdProject,type AdProject,type AdProjectResult,type AdProjectReplay} from './adProject.ts';
import {calculateWasteToEnergy,type WteFeed,type WteInput,type WteResult} from './wasteToEnergy.ts';
import {mrfObject,mrfText,mrfRows} from './mrfProjectValidation.ts';
import {projectJsonBytes,readProjectJson} from './projectArchiveFormat.ts';
import {WTE_PROJECT_MODEL_ID,WTE_PROJECT_MODEL_FINGERPRINT} from './wteProjectIdentity.ts';
export {WTE_PROJECT_MODEL_ID,WTE_PROJECT_MODEL_FINGERPRINT} from './wteProjectIdentity.ts';
export const WTE_PROJECT_SCOPE='connected-city-wte-v1' as const;
export type WteBase={kind:'mrf';document:MrfProject}|{kind:'ad';document:AdProject};
export type WteDeclaration=Pick<WteFeed,'id'|'dry'|'fossilCarbonFraction'|'heatingValue'|'source'>&{routeFraction:number};
export type WteSettings={kind:'manual';input:WteInput}|{kind:'mrf-terminal';streamKey:string;declarations:WteDeclaration[];settings:Omit<WteInput,'feeds'>};
export type WteProject={kind:'openenviro-wte-project';schemaVersion:1;model:{id:typeof WTE_PROJECT_MODEL_ID;fingerprint:string};base:WteBase;wte:WteSettings|null;provenance:{wte:{status:'SYNTHETIC'|'EDITED_ASSUMPTIONS'|'HISTORICAL_REFERENCE';note:string}}};
type Allocation={id:string;availableWetKgPerDay:number;adRouteFraction:number;adReservedWetKgPerDay:number;wteRouteFraction:number;wteReservedWetKgPerDay:number;wteProcessedWetKgPerDay:number;wteUnprocessedWetKgPerDay:number;unassignedWetKgPerDay:number;balanceErrorKgPerDay:number};
export type WteProjectResult={mrf:MrfProjectResult;ad:AdProjectResult['ad']|null;wte:{source:WteSettings['kind'];result:WteResult;link:{streamKey:string;periodDays:number;allocations:Allocation[];input:WteInput}|null};warnings:string[]};
type Issue=MrfReplay['issues'][number]|AdProjectReplay['issues'][number]|{section:'wte';code:'MISSING_INPUT'|'SOURCE_UNAVAILABLE'|'ROUTING_CONFLICT'|'COMPOSITION_CONFLICT'|'CALCULATION';path:string};
export type WteReplay={status:'READY'|'MISSING_INPUT'|'INVALID';issues:Issue[];scopes:{base:'READY'|'MISSING_INPUT'|'INVALID';wte:'READY'|'MISSING_INPUT'|'INVALID'|'BLOCKED'};result:WteProjectResult|null};
const fail=(message:string):never=>{throw new RangeError('WtE project: '+message);};
const close=(a:number,b:number)=>Math.abs(a-b)<=1e-10;
export function parseWteProject(value:unknown):WteProject{
 const x=mrfObject(readProjectJson(projectJsonBytes(value)),['kind','schemaVersion','model','base','wte','provenance'],'WtE project'),model=mrfObject(x.model,['id','fingerprint'],'WtE model');
 if(x.kind!=='openenviro-wte-project'||x.schemaVersion!==1||model.id!==WTE_PROJECT_MODEL_ID||model.fingerprint!==WTE_PROJECT_MODEL_FINGERPRINT)return fail('unsupported model');
 const b=mrfObject(x.base,['kind','document'],'WtE base');let base:WteBase;
 if(b.kind==='mrf')base={kind:'mrf',document:parseMrfProject(b.document)};else if(b.kind==='ad')base={kind:'ad',document:parseAdProject(b.document)};else return fail('V7 or V8 base required');
 const p=mrfObject(mrfObject(x.provenance,['wte'],'WtE provenance').wte,['status','note'],'WtE declaration');
 if(!['SYNTHETIC','EDITED_ASSUMPTIONS','HISTORICAL_REFERENCE'].includes(p.status as string))return fail('invalid provenance');
 const note=mrfText(p.note,2000,'WtE note');let wte:WteSettings|null=null;
 if(x.wte!==null){
  const kind=(x.wte as {kind?:unknown})?.kind;
  if(kind==='manual'){const s=mrfObject(x.wte,['kind','input'],'Manual WtE');if(!s.input||typeof s.input!=='object'||Array.isArray(s.input))return fail('input required');wte={kind,input:s.input as WteInput};}
  else if(kind==='mrf-terminal'){const s=mrfObject(x.wte,['kind','streamKey','declarations','settings'],'Linked WtE'),streamKey=mrfText(s.streamKey,1024,'Terminal key'),rows=mrfRows(s.declarations,30,'WtE declarations');if(!streamKey.trim()||!rows.length||!s.settings||typeof s.settings!=='object'||Array.isArray(s.settings))return fail('explicit linked settings required');wte={kind,streamKey,declarations:rows as WteDeclaration[],settings:s.settings as Omit<WteInput,'feeds'>};}
  else return fail('unknown WtE source');
 }
 return {kind:'openenviro-wte-project',schemaVersion:1,model:{id:WTE_PROJECT_MODEL_ID,fingerprint:WTE_PROJECT_MODEL_FINGERPRINT},base,wte,provenance:{wte:{status:p.status as WteProject['provenance']['wte']['status'],note}}};
}
export function createWteProject(base:WteBase,wte:WteSettings|null,provenance:WteProject['provenance']):WteProject{return parseWteProject({kind:'openenviro-wte-project',schemaVersion:1,model:{id:WTE_PROJECT_MODEL_ID,fingerprint:WTE_PROJECT_MODEL_FINGERPRINT},base,wte,provenance});}
export function replayWteProject(value:WteProject):WteReplay{
 const doc=parseWteProject(value),upstream=doc.base.kind==='ad'?replayAdProject(doc.base.document):replayMrfProject(doc.base.document),scopes:WteReplay['scopes']={base:upstream.status,wte:'BLOCKED'};
 if(upstream.status!=='READY'||!upstream.result)return {status:upstream.status,issues:upstream.issues,scopes,result:null};
 const mrfDoc=doc.base.kind==='ad'?doc.base.document.mrf:doc.base.document;
 const base=doc.base.kind==='ad'?(upstream.result as AdProjectResult).mrf:upstream.result as MrfProjectResult;
 const ad=doc.base.kind==='ad'?(upstream.result as AdProjectResult).ad:null;
 const upstreamWarnings=upstream.result.warnings;
 const blocked=(status:'INVALID'|'MISSING_INPUT',code:Extract<Issue,{section:'wte'}>['code'],path:string):WteReplay=>({status,issues:[...upstream.issues,{section:'wte',code,path}],scopes:{...scopes,wte:status},result:null});
 if(doc.wte===null)return blocked('MISSING_INPUT','MISSING_INPUT','wte');
 const settings=doc.wte;let result:WteResult,link:WteProjectResult['wte']['link']=null;
 try{
  if(settings.kind==='manual')result=calculateWasteToEnergy(settings.input);
  else{
   const process=base.process,terminal=process.terminalStreams.find(s=>s.key===settings.streamKey);
   if(!terminal)return blocked('INVALID','SOURCE_UNAVAILABLE','wte.streamKey');
   if(Object.hasOwn(settings.settings,'feeds')||settings.declarations.length!==terminal.components.length)return blocked('INVALID','CALCULATION','wte.declarations');
   const sameAd=ad?.link?.streamKey===terminal.key?ad.link:null;
   const rows:{feed:WteFeed;fraction:number;adFraction:number;available:number}[]=[];
   for(const [i,c] of terminal.components.entries()){
    const d=mrfObject(settings.declarations[i],['id','dry','fossilCarbonFraction','heatingValue','source','routeFraction'],'WtE declaration');
    const fraction=d.routeFraction;if(d.id!==c.id||typeof fraction!=='number'||!Number.isFinite(fraction)||fraction<0||fraction>1)return blocked('INVALID','CALCULATION','wte.declarations');
    const adFraction=sameAd?.allocations[i]?.routeFraction??0;
    if(sameAd&&sameAd.allocations[i]?.id!==c.id)return fail('AD component order mismatch');
    if(c.wetMass>0&&fraction+adFraction>1)return blocked('INVALID','ROUTING_CONFLICT','wte.declarations');
    const dry=mrfObject(d.dry,['C','H','O','N','S','Cl','ash'],'Dry declaration') as WteFeed['dry'];
    for(const v of Object.values(dry))if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1)return blocked('INVALID','CALCULATION','wte.declarations');
    if(c.dryMass>0){
     if((['C','H','O','N','S'] as const).some(e=>!close(dry[e],c.elementMasses[e]/c.dryMass))||!close(dry.Cl+dry.ash,(c.elementMasses.P+c.uncharacterizedDryMass)/c.dryMass)||dry.ash<c.elementMasses.P/c.dryMass-1e-10)return blocked('INVALID','COMPOSITION_CONFLICT','wte.declarations');
    }
    const available=c.wetMass*1000/process.periodDays,feed:WteFeed={id:c.id,wetKgPerDay:available*fraction,moistureFraction:c.wetMass===0?0:Math.min(1,c.waterMass/c.wetMass),dry,fossilCarbonFraction:d.fossilCarbonFraction as number,heatingValue:d.heatingValue as WteFeed['heatingValue'],source:d.source as WteFeed['source']};rows.push({feed,fraction,adFraction,available});
   }
   if(rows.some(r=>r.feed.wetKgPerDay>0)&&(mrfDoc.mrf.landfill?.routes.some(r=>r.key===terminal.key&&r.destination==='landfill')||(terminal.kind==='product'&&base.revenue?.products.some(p=>p.productId===terminal.id&&p.marketedWetMass>0))))return blocked('INVALID','ROUTING_CONFLICT','wte.streamKey');
   const input:WteInput={...settings.settings,feeds:rows.map(r=>r.feed)};result=calculateWasteToEnergy(input);
   const allocations=rows.map((r,i)=>{const a=r.available*r.adFraction,reserved=r.feed.wetKgPerDay,processed=result.feeds[i].processedWetKgPerDay,unprocessed=result.feeds[i].unprocessedWetKgPerDay,unassigned=Math.max(0,r.available-a-reserved),error=r.available-a-processed-unprocessed-unassigned;if(Math.abs(error)>1e-8*Math.max(1,r.available))return fail('routing closure');return {id:r.feed.id,availableWetKgPerDay:r.available,adRouteFraction:r.adFraction,adReservedWetKgPerDay:a,wteRouteFraction:r.fraction,wteReservedWetKgPerDay:reserved,wteProcessedWetKgPerDay:processed,wteUnprocessedWetKgPerDay:unprocessed,unassignedWetKgPerDay:unassigned,balanceErrorKgPerDay:error};});
   link={streamKey:terminal.key,periodDays:process.periodDays,allocations,input};
  }
 }catch(e){if(e instanceof RangeError||e instanceof TypeError)return blocked('INVALID','CALCULATION','wte');throw e;}
 return {status:'READY',issues:upstream.issues,scopes:{...scopes,wte:'READY'},result:{mrf:base,ad,wte:{source:settings.kind,result,link},warnings:[...new Set([...upstreamWarnings,'WTE_CONCEPTUAL_COMPLETE_OXIDATION_ONLY','NO_ANNUALIZATION_OR_CITY_DIVERSION_CREDIT','NO_COMBINED_PLANT_ENERGY_OR_FINANCIAL_TOTAL','NO_RESIDUE_DESTINATION_OR_COMPLIANCE_CLAIM',...(link?['EXPLICIT_CHLORINE_AND_INERT_ASH_PARTITION','PHOSPHORUS_COUNTED_AS_INERT_IN_THIS_SCREENING','UNPROCESSED_WTE_RESERVATION_NOT_AVAILABLE_FOR_DOUBLE_ROUTING']:['WTE_MANUAL_FEED_NOT_CONNECTED_TO_CITY_MASS'])])]}};
}
