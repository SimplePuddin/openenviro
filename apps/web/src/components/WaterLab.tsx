import {useLayoutEffect,useMemo,useState,useSyncExternalStore} from 'react'
import {replayWaterSettings,WATER_HYDROLOGY_NUMBERS,WATER_QUALITY_SOURCES,type WaterSettings,type WaterSettingsReplay,type WaterStageResult,type WaterPhaseArea} from '../../../../packages/core/src/waterProject'
import {LEACHATE_LIMITS} from '../../../../packages/core/src/leachate'
import {cityConnections} from '../../../../packages/core/src/cityWorkspace'
import {calculateLandfillScenario} from '../../../../packages/core/src/landfillScenario'
import {initialWaterRaw,waterRawFromSettings,waterSettingsFromRaw,waterDraftValue,setWaterDraftValue,switchWaterArea,switchWaterTimeStep,enableWaterStage,alignWaterCalendars,type WaterPath} from '../waterLabAdapters'
import {waterComparisonKey} from '../waterReview'
import {waterHtmlReport,waterCsvReport} from '../waterReport'
import {waterText} from '../waterCopy'
import {useOpenEnviroLanguage} from '../i18n/languageStore'
import {useCityWorkspace} from './cityContext'
import {useExpertProvenance} from './useExpertProvenance'
import LocalizedNumberInput,{LocalizedNumberHint} from './LocalizedNumberInput'
import ExpertProvenance from './ExpertProvenance'
import {WaterResultReview} from './WaterReview'
import './waterLab.css'

function download(text:string,type:string,name:string){const url=URL.createObjectURL(new Blob([text],{type})),link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function clearNumbers(value:unknown):unknown{
 if(Array.isArray(value))return value.map(clearNumbers)
 if(value!==null&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([key,v])=>[key,typeof v==='string'&&!['id','state','kind','timeStep','source','citation','location','periodOfRecord','retrievedAt','note'].includes(key)?'':clearNumbers(v)]))
 return value
}
export default function WaterLab(){
 const active=useCityWorkspace(),language=useOpenEnviroLanguage(),t=(key:string)=>waterText(language,key)
 const [raw,setRaw]=useState(initialWaterRaw),[period,setPeriod]=useState(0),[comparison,setComparison]=useState<{settings:WaterSettings;result:WaterStageResult}|null>(null),[refresh,setRefresh]=useState(0),[actionError,setActionError]=useState(false)
 const basis=useExpertProvenance(raw),sourceToken=useSyncExternalStore(active.engineering.subscribeLandfill,active.engineering.getLandfillToken)
 const evaluation=useMemo(()=>{
  // External phase notifications and explicit recalculation invalidate this snapshot.
  void sourceToken;void refresh
  let settings:WaterSettings|null=null,phases:WaterPhaseArea[]|null=null
  try{
   settings=waterSettingsFromRaw(raw)
   if(settings.hydrology?.periods.some(p=>p.surfaces.some(s=>s.area.kind==='landfill-phase'))){
    const upstream=active.engineering.landfillSnapshot(),projection=cityConnections(active.state)?.landfill
    if(upstream?.input&&projection)try{phases=calculateLandfillScenario({...upstream.input,projection}).plan?.rows??null}catch{/* No area fallback. */}
   }
   return {settings,replay:replayWaterSettings(settings,phases),phases}
  }catch{return {settings,replay:{status:'INVALID',issues:[],result:null} as WaterSettingsReplay,phases}}
 },[raw,sourceToken,active.state,active.engineering,refresh])
 useLayoutEffect(()=>active.water.register({
  read:()=>({input:evaluation.settings,status:basis.status,token:JSON.stringify({raw,provenance:basis.snapshot})}),
  prepare:settings=>{
   const next=waterRawFromSettings(settings,raw),original=structuredClone(raw),originalPeriod=period,originalError=actionError,provenance={...basis.snapshot}
   return {nextToken:JSON.stringify({raw:next,provenance:{...provenance,baseline:''}}),apply:()=>{setRaw(next);setPeriod(0);setActionError(false);basis.markEdited()},restore:()=>{setRaw(original);setPeriod(originalPeriod);setActionError(originalError);basis.restore(provenance)}}
  }
 }))
 const toggleStage=(stage:'quality'|'treatment',enabled:boolean)=>{try{const next=enableWaterStage(raw,stage,enabled);setRaw(next);setActionError(false)}catch{setActionError(true)}}
 const edit=(path:WaterPath,value:string)=>setRaw(current=>{let next=setWaterDraftValue(current,path,value);if(path[0]==='hydrology'&&(path.at(-1)==='year'||path.at(-1)==='month'))next=alignWaterCalendars(next);return next})
 const number=(path:WaterPath,key:string,unit:string)=>{
  const id='oe-water-'+path.join('-'),value=waterDraftValue(raw,path)
  return <div key={id} data-oe-water-control={path.join('.')}><label htmlFor={id}>{t(key)}{unit?' ('+unit+')':''}</label><LocalizedNumberInput id={id} value={typeof value==='string'?value:''} onValueChange={v=>edit(path,v)}/></div>
 }
 const select=(path:WaterPath,key:string,choices:readonly string[])=>{
  const id='oe-water-'+path.join('-'),value=waterDraftValue(raw,path)
  return <div key={id}><label htmlFor={id}>{t(key)}</label><select id={id} value={typeof value==='string'?value:''} onChange={e=>edit(path,e.target.value)}>{value===null&&<option value="">{t('none')}</option>}{choices.map(choice=><option value={choice} key={choice}>{t(choice)}</option>)}</select></div>
 }
 const h=raw.draft.hydrology,index=Math.min(period,Math.max(0,(h?.periods.length??1)-1)),p=h?.periods[index]
 const clonePeriod=()=>setRaw(current=>{
  const n=structuredClone(current),h=n.draft.hydrology,last=h?.periods.at(-1);if(!h||!last||h.periods.length>=LEACHATE_LIMITS.periods)return current
  let year=Number(last.year),month=Number(last.month)
  if(!Number.isSafeInteger(year)||year<1||year>9999||h.timeStep==='monthly'&&(!Number.isInteger(month)||month<1||month>12))return current
  if(h.timeStep==='annual'||month===12){year++;month=1}else month++
  if(year>9999||(h.periods.length+1)*Math.max(h.surfaces.length,n.draft.quality?.periods[0]?.pollutants.length??0)>LEACHATE_LIMITS.cells)return current
  const next={...structuredClone(last),year:String(year),month:h.timeStep==='monthly'?String(month):''};h.periods.push(next);n.months.push(h.timeStep==='monthly'?String(month):'')
  if(n.draft.quality?.periods.length){const source=structuredClone(n.draft.quality.periods.at(-1)!);source.year=next.year;source.month=next.month;n.draft.quality.periods.push(source)}
  if(n.draft.treatment?.periods.length){const source=structuredClone(n.draft.treatment.periods.at(-1)!);source.year=next.year;source.month=next.month;n.draft.treatment.periods.push(source)}
  return n
 })
 const addSurface=()=>setRaw(current=>{
  const n=structuredClone(current),h=n.draft.hydrology;if(!h||h.surfaces.length>=LEACHATE_LIMITS.surfaces||h.periods.length*(h.surfaces.length+1)>LEACHATE_LIMITS.cells)return current
  let suffix=h.surfaces.length+1;while(h.surfaces.some(s=>s.id==='surface-'+suffix))suffix++
  const id='surface-'+suffix;h.surfaces.push({id,initialStorageM3:''})
  for(const p of h.periods)p.surfaces.push({id,state:'active',area:{kind:'manual',areaM2:''},precipitationMm:'',runoffFraction:'',evapotranspirationDemandMm:'',externalWaterM3:'',storageCapacityM3:'',drainageFraction:'',collectionFraction:''})
  return n
 })
 const renameSurface=(i:number,id:string)=>setRaw(current=>{const n=structuredClone(current),h=n.draft.hydrology;if(h){h.surfaces[i].id=id;for(const p of h.periods)if(p.surfaces[i])p.surfaces[i].id=id}return n})
 const addPollutant=()=>setRaw(current=>{
  const n=structuredClone(current),q=n.draft.quality,ids=q?.periods[0]?.pollutants;if(!q||!ids||ids.length>=LEACHATE_LIMITS.pollutants||q.periods.length*(ids.length+1)>LEACHATE_LIMITS.cells)return current
  let suffix=ids.length+1;while(ids.some(p=>p.id==='parameter-'+suffix))suffix++
  const id='parameter-'+suffix;for(const p of q.periods)p.pollutants.push({id,concentrationMgL:''});for(const p of n.draft.treatment?.periods??[])p.pollutants.push({id,removalFraction:'',residualTransferFraction:''});return n
 })
 const renamePollutant=(i:number,id:string)=>setRaw(current=>{const n=structuredClone(current);for(const stage of [n.draft.quality,n.draft.treatment])for(const p of stage?.periods??[])if(p.pollutants[i])p.pollutants[i].id=id;return n})
 const q=raw.draft.quality?.periods[index],tr=raw.draft.treatment?.periods[index],r=evaluation.replay.result,settings=evaluation.settings
 const compatible=!!(comparison&&r&&settings&&waterComparisonKey(settings,r)===waterComparisonKey(comparison.settings,comparison.result))
 return <div className="oe-water-editor" data-oe-water-controls="READY" data-oe-water-live-status={evaluation.replay.status}>
  <p className="formula-note">{t('CONCEPTUAL_WATER_BALANCE_NOT_HELP')}</p><ExpertProvenance id="water" basis={basis} linked={!!h?.periods.some(p=>p.surfaces.some(s=>s.area.kind==='landfill-phase'))}/><LocalizedNumberHint/>
  <div className="lab-actions"><button type="button" data-oe-water-demo onClick={()=>{const next=initialWaterRaw();setRaw(next);setPeriod(0);setActionError(false);basis.select('synthetic',next)}}>{t('demo')}</button><button type="button" data-oe-water-clear onClick={()=>{setRaw(current=>({...current,draft:clearNumbers(current.draft) as typeof current.draft,areas:{},months:current.months.map(()=>''),stageCache:undefined}));setActionError(false)}}>{t('clear')}</button><button type="button" data-oe-water-recalculate onClick={()=>setRefresh(n=>n+1)}>{t('calculate')}</button></div>
  {actionError&&<div role="alert" data-oe-water-draft-limit><p>{t('draftLimit')}</p><button type="button" data-oe-water-clear-cache onClick={()=>{setRaw(current=>({...current,stageCache:undefined}));setActionError(false)}}>{t('clearDraftCache')}</button></div>}
  <details data-oe-water-teaching><summary>{t('teaching')}</summary><p>{t('scope')}</p><p>{t('assumptions')}</p><p>{t('teachingText')}</p></details>
  <fieldset><legend>{t('hydrology')}</legend>
   <div className="lab-grid"><div><label htmlFor="oe-water-time-step">{t('timeStep')}</label><select id="oe-water-time-step" value={h?.timeStep??'monthly'} onChange={e=>setRaw(current=>switchWaterTimeStep(current,e.target.value as 'annual'|'monthly'))}><option value="monthly">{t('monthly')}</option><option value="annual">{t('annual')}</option></select></div><div><label htmlFor="oe-water-period">{t('period')}</label><select id="oe-water-period" value={index} onChange={e=>setPeriod(Number(e.target.value))}>{h?.periods.map((p,i)=><option key={i} value={i}>{i+1}: {p.year||'—'}{h.timeStep==='monthly'?'-'+(p.month||'—'):''}</option>)}</select></div>{number(['hydrology','periods',index,'year'],'year','year')}{h?.timeStep==='monthly'&&number(['hydrology','periods',index,'month'],'month','1–12')}</div>
   <div className="lab-actions"><button type="button" data-oe-water-add-period disabled={!h||h.periods.length>=LEACHATE_LIMITS.periods} onClick={clonePeriod}>{t('duplicatePeriod')}</button><button type="button" data-oe-water-remove-period disabled={!h||h.periods.length<=1} onClick={()=>{setRaw(current=>{const n=structuredClone(current);n.draft.hydrology?.periods.pop();n.months.pop();n.draft.quality?.periods.pop();n.draft.treatment?.periods.pop();return n});setPeriod(i=>Math.max(0,i-1))}}>{t('removePeriod')}</button></div>
   <details open><summary>{t('surfaces')}</summary>{h?.surfaces.map((s,i)=><div className="lab-grid" key={i}><div><label htmlFor={'oe-water-surface-id-'+i}>{t('id')}</label><input id={'oe-water-surface-id-'+i} value={s.id} maxLength={160} onChange={e=>renameSurface(i,e.target.value)}/></div>{number(['hydrology','surfaces',i,'initialStorageM3'],'initialStorageM3','m³')}</div>)}<div className="lab-actions"><button type="button" data-oe-water-add-surface disabled={!h||h.surfaces.length>=LEACHATE_LIMITS.surfaces} onClick={addSurface}>{t('addSurface')}</button><button type="button" disabled={!h||h.surfaces.length<=1} onClick={()=>setRaw(current=>{const n=structuredClone(current);n.draft.hydrology?.surfaces.pop();for(const p of n.draft.hydrology?.periods??[])p.surfaces.pop();return n})}>{t('removeSurface')}</button></div></details>
   <p>{t('phaseHint')}</p>{p?.surfaces.map((surface,i)=>{const path=['hydrology','periods',index,'surfaces',i] as const;return <fieldset className="oe-water-surface" key={i}><legend>{t('surface')}: <span data-oe-water-surface-label>{surface.id}</span></legend><div className="lab-grid">{select([...path,'state'],'state',['active','closed'])}<div><label htmlFor={'oe-water-area-'+index+'-'+i}>{t('area')}</label><select id={'oe-water-area-'+index+'-'+i} value={surface.area.kind} onChange={e=>setRaw(current=>switchWaterArea(current,index,i,e.target.value as 'manual'|'landfill-phase'))}><option value="manual">{t('manual')}</option><option value="landfill-phase">{t('landfill-phase')}</option></select></div>{surface.area.kind==='manual'?number([...path,'area','areaM2'],'areaM2','m²'):number([...path,'area','phase'],'phase','count')}{WATER_HYDROLOGY_NUMBERS.map(key=>number([...path,key],key,key.endsWith('Fraction')?'0–1':key.endsWith('Mm')?'mm':'m³'))}</div></fieldset>})}
  </fieldset>
  <fieldset><legend>{t('quality')}</legend><label className="oe-water-toggle"><input type="checkbox" id="oe-water-quality-enabled" checked={raw.qualityEnabled} onChange={e=>toggleStage('quality',e.target.checked)}/>{t('enableQuality')}</label><fieldset disabled={!raw.qualityEnabled}><div className="lab-grid">{select(['quality','source'],'source',WATER_QUALITY_SOURCES)}</div>{q?.pollutants.map((c,i)=><div className="lab-grid" key={i}><div><label htmlFor={'oe-water-pollutant-id-'+i}>{t('id')}</label><input id={'oe-water-pollutant-id-'+i} value={c.id} maxLength={160} onChange={e=>renamePollutant(i,e.target.value)}/></div>{number(['quality','periods',index,'pollutants',i,'concentrationMgL'],'concentrationMgL','mg/L')}</div>)}<div className="lab-actions"><button type="button" data-oe-water-add-pollutant disabled={!q||q.pollutants.length>=LEACHATE_LIMITS.pollutants} onClick={addPollutant}>{t('addPollutant')}</button><button type="button" disabled={!q||q.pollutants.length<=1} onClick={()=>setRaw(current=>{const n=structuredClone(current);for(const stage of [n.draft.quality,n.draft.treatment])for(const p of stage?.periods??[])p.pollutants.pop();return n})}>{t('removePollutant')}</button></div></fieldset></fieldset>
  <fieldset><legend>{t('treatment')}</legend><label className="oe-water-toggle"><input type="checkbox" id="oe-water-treatment-enabled" checked={raw.treatmentEnabled} onChange={e=>toggleStage('treatment',e.target.checked)}/>{t('enableTreatment')}</label><p>{t('treatmentHint')}</p><fieldset disabled={!raw.treatmentEnabled}><div className="lab-grid">{number(['treatment','periods',index,'capacityM3PerDay'],'capacityM3PerDay','m³/day')}{number(['treatment','periods',index,'operatingDays'],'operatingDays','day')}{number(['treatment','periods',index,'waterRecoveryFraction'],'waterRecoveryFraction','0–1')}</div>{tr?.pollutants.map((c,i)=><fieldset key={i}><legend><span data-oe-water-treatment-label>{c.id}</span></legend><div className="lab-grid">{number(['treatment','periods',index,'pollutants',i,'removalFraction'],'removalFraction','0–1')}{number(['treatment','periods',index,'pollutants',i,'residualTransferFraction'],'residualTransferFraction','0–1')}</div></fieldset>)}</fieldset></fieldset>
  <details data-oe-water-metadata><summary>{t('metadata')}</summary><p>{t('sourceHint')}</p><div className="lab-grid">{select(['metadata','climate','kind'],'kind',['SYNTHETIC','ASSUMPTION','MEASURED','PUBLISHED'])}{(['citation','location','periodOfRecord','retrievedAt','note'] as const).map(key=><div key={key}><label htmlFor={'oe-water-meta-'+key}>{t(key)}</label><textarea id={'oe-water-meta-'+key} value={raw.draft.metadata.climate[key]} maxLength={key==='citation'||key==='note'?2000:240} onChange={e=>edit(['metadata','climate',key],e.target.value)}/></div>)}</div></details>
  <p role="status" data-oe-water-status>{t(evaluation.replay.status)}</p>{evaluation.replay.issues.some(i=>i.code==='SOURCE_UNAVAILABLE')&&<p role="alert">{t('sourceMissing')}</p>}
  {r&&settings&&<><WaterResultReview result={r}/><div className="lab-actions"><button type="button" data-oe-water-report onClick={()=>download(waterHtmlReport(settings,r,language),'text/html;charset=utf-8','openenviro-water-report.html')}>{t('report')}</button><button type="button" data-oe-water-csv onClick={()=>download(waterCsvReport(settings,r),'text/csv;charset=utf-8','openenviro-water.csv')}>{t('csv')}</button><button type="button" data-oe-water-compare onClick={()=>setComparison({settings:structuredClone(settings),result:structuredClone(r)})}>{t('compare')}</button></div><p>{t('comparisonHint')}</p>{comparison&&<section data-oe-water-comparison={compatible?'READY':'INCOMPATIBLE'}><h3>{t('comparison')}</h3>{compatible?<dl>{(['collectedM3','leakageM3','finalStorageM3'] as const).map(key=><div key={key}><dt>{t(key)}</dt><dd data-oe-water-delta={key}>{(r.hydrology.totals[key]-comparison.result.hydrology.totals[key]).toLocaleString(language,{maximumSignificantDigits:10})} m³</dd></div>)}</dl>:<p>{t('incompatible')}</p>}</section>}</>}
 </div>
}
