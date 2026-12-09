/** V8: a separate, strictly replayed AD scope around an unchanged V7 project.
 * No mutation, automatic diversion, digestate downstream routing or annual AD estimate. */
import {parseMrfProject,replayMrfProject,type MrfProject,type MrfProjectResult,type MrfReplay} from './mrfProject.ts';
import {calculateAnaerobicDigestion,type AdInput,type AdResult} from './anaerobicDigestion.ts';
import {calculateAdFromMrf,type AdMrfDeclaration,type AdMrfInput} from './adMrfLink.ts';
import {type MrfInput,type MrfStageInput} from './mrf.ts';
import {mrfObject} from './mrfProjectValidation.ts';
import {projectJsonBytes,readProjectJson} from './projectArchiveFormat.ts';
import {AD_PROJECT_MODEL_ID,AD_PROJECT_MODEL_FINGERPRINT} from './adProjectIdentity.ts';
export {AD_PROJECT_MODEL_ID,AD_PROJECT_MODEL_FINGERPRINT} from './adProjectIdentity.ts';
export const AD_PROJECT_SCOPE='connected-city-ad-v1' as const;
export type AdSettings={kind:'manual';input:AdInput}|{kind:'mrf-terminal';streamKey:string;declarations:AdMrfDeclaration[];settings:Omit<AdInput,'feeds'>};
export type AdProject={kind:'openenviro-ad-project';schemaVersion:1;model:{id:typeof AD_PROJECT_MODEL_ID;fingerprint:string};mrf:MrfProject;ad:AdSettings|null;provenance:{ad:{status:'SYNTHETIC'|'EDITED_ASSUMPTIONS'|'HISTORICAL_REFERENCE';note:string}}};
export type AdProjectResult={mrf:MrfProjectResult;ad:{source:'manual'|'mrf-terminal';result:AdResult;link:ReturnType<typeof calculateAdFromMrf>|null};warnings:string[]};
export type AdProjectReplay={status:'READY'|'MISSING_INPUT'|'INVALID';issues:({section:'ad';code:'MISSING_INPUT'|'SOURCE_UNAVAILABLE'|'ROUTING_CONFLICT'|'CALCULATION';path:string}|MrfReplay['issues'][number])[];scopes:{mrf:MrfReplay['status'];ad:'READY'|'MISSING_INPUT'|'INVALID'|'BLOCKED'};result:AdProjectResult|null};
const fail=(message:string):never=>{throw new RangeError('AD project: '+message);};
const clone=(value:unknown)=>readProjectJson(projectJsonBytes(value));
export function parseAdProject(value:unknown):AdProject{
  // Reuse the strict bounded JSON data contract, including descriptor checks.
  const row=mrfObject(clone(value),['kind','schemaVersion','model','mrf','ad','provenance'],'AD project');
  const model=mrfObject(row.model,['id','fingerprint'],'AD model');
  if(row.kind!=='openenviro-ad-project'||row.schemaVersion!==1||model.id!==AD_PROJECT_MODEL_ID||model.fingerprint!==AD_PROJECT_MODEL_FINGERPRINT)return fail('unsupported document or numerical identity');
  const base=parseMrfProject(row.mrf),p=mrfObject(row.provenance,['ad'],'AD provenance'),decl=mrfObject(p.ad,['status','note'],'AD declaration');
  if(!['SYNTHETIC','EDITED_ASSUMPTIONS','HISTORICAL_REFERENCE'].includes(decl.status as string)||typeof decl.note!=='string'||decl.note.length>2000)return fail('invalid provenance');
  let ad:AdSettings|null=null;
  if(row.ad!==null){
    if(!row.ad||typeof row.ad!=='object'||Array.isArray(row.ad))return fail('explicit AD settings required');
    const kind=(row.ad as {kind?:unknown}).kind;
    if(kind==='manual'){
      const x=mrfObject(row.ad,['kind','input'],'Manual AD');
      if(!x.input||typeof x.input!=='object'||Array.isArray(x.input))return fail('AD input object required');
      ad={kind,input:x.input as AdInput};
    }else if(kind==='mrf-terminal'){
      const x=mrfObject(row.ad,['kind','streamKey','declarations','settings'],'Linked AD');
      if(typeof x.streamKey!=='string'||!x.streamKey.trim()||x.streamKey.length>1024||!Array.isArray(x.declarations)||x.declarations.length<1||x.declarations.length>30||!x.settings||typeof x.settings!=='object'||Array.isArray(x.settings))return fail('invalid terminal selection');
      ad={kind,streamKey:x.streamKey,declarations:x.declarations as AdMrfDeclaration[],settings:x.settings as AdMrfInput['settings']};
    }else return fail('unknown AD source');
  }
  return {kind:'openenviro-ad-project',schemaVersion:1,model:{id:AD_PROJECT_MODEL_ID,fingerprint:AD_PROJECT_MODEL_FINGERPRINT},mrf:base,ad,provenance:{ad:{status:decl.status as AdProject['provenance']['ad']['status'],note:decl.note}}};
}
export function createAdProject(mrf:MrfProject,ad:AdSettings|null,provenance:AdProject['provenance']):AdProject{
  return parseAdProject({kind:'openenviro-ad-project',schemaVersion:1,model:{id:AD_PROJECT_MODEL_ID,fingerprint:AD_PROJECT_MODEL_FINGERPRINT},mrf,ad,provenance});
}
export function replayAdProject(value:AdProject):AdProjectReplay{
  const doc=parseAdProject(value),base=replayMrfProject(doc.mrf),scopes:AdProjectReplay['scopes']={mrf:base.status,ad:'BLOCKED'};
  if(base.status!=='READY'||!base.result)return {status:base.status,issues:base.issues,scopes,result:null};
  const blocked=(status:'MISSING_INPUT'|'INVALID',code:'MISSING_INPUT'|'SOURCE_UNAVAILABLE'|'ROUTING_CONFLICT'|'CALCULATION',path:string):AdProjectReplay=>({status,issues:[...base.issues,{section:'ad',code,path}],scopes:{...scopes,ad:status},result:null});
  if(doc.ad===null)return blocked('MISSING_INPUT','MISSING_INPUT','ad');
  const input=doc.ad,process=base.result.process;
  let result:AdResult,link:AdProjectResult['ad']['link']=null;
  try{
    if(input.kind==='manual') result=calculateAnaerobicDigestion(input.input);
    else{
      const terminal=process.terminalStreams.find(s=>s.key===input.streamKey);
      if(!terminal)return blocked('INVALID','SOURCE_UNAVAILABLE','ad.streamKey');
      // Reconstruct only from the fresh V7 feed ledger and explicit V7 stages.
      // No duplicate or caller-supplied process snapshot is accepted.
      const processInput:MrfInput={periodDays:process.periodDays,components:process.stages[0].feedComponents,stages:doc.mrf.mrf.stages as MrfStageInput[]};
      link=calculateAdFromMrf({process:processInput,streamKey:input.streamKey,declarations:input.declarations,settings:input.settings});
      if(link.allocations.some(a=>a.routedWetKgPerDay>0)){
        // Positive routing may not coexist with a pre-allocated landfill stream
        // or sale of any part of that same terminal product. Zero allocation is explicit.
        if(doc.mrf.mrf.landfill?.routes.some(r=>r.key===terminal.key&&r.destination==='landfill')||
          (terminal.kind==='product'&&base.result.revenue?.products.some(p=>p.productId===terminal.id&&p.marketedWetMass>0)))
          return blocked('INVALID','ROUTING_CONFLICT','ad.streamKey');
      }
      result=link.result;
    }
  }catch(error){if(error instanceof RangeError||error instanceof TypeError)return blocked('INVALID','CALCULATION','ad');throw error;}
  return {status:'READY',issues:base.issues,scopes:{...scopes,ad:'READY'},result:{mrf:base.result,ad:{source:input.kind,result,link},warnings:[...new Set([...base.result.warnings,...result.warnings,...(link?.warnings??[]),'AD_CONCEPTUAL_STEADY_DAILY_SCREENING_ONLY','NO_AD_ANNUALIZATION_OR_MUNICIPAL_DIVERSION_CREDIT','NO_DIGESTATE_DOWNSTREAM_OR_COMBINED_ENERGY_REVENUE',...(input.kind==='manual'?['AD_MANUAL_FEED_NOT_CONNECTED_TO_CITY_MASS']:[])]) ]}};
}
