import type {WaterSettings,WaterStageResult} from '../../../packages/core/src/waterProject.ts'
import {waterText,type WaterLanguage} from './waterCopy.ts'
export type WaterReviewRow={path:string;labels:string[];value:string|number|boolean|null;unit:string}
export function waterUnit(key:string,value:unknown):string{
 if(key.endsWith('M3PerDay'))return 'm³/day'
 if(key.endsWith('MgL'))return 'mg/L'
 if(key.endsWith('M3'))return 'm³'
 if(key.endsWith('M2'))return 'm²'
 if(key.endsWith('Mm'))return 'mm'
 if(key.endsWith('Kg'))return 'kg'
 if(key.endsWith('Fraction'))return '0–1'
 if(key==='year'||key==='phaseStartYear'||key==='phaseEndYear')return 'year'
 if(key==='month')return 'month'
 if(key==='days'||key==='operatingDays')return 'day'
 if(key==='periodCount'||key==='phase')return 'count'
 if(typeof value==='boolean')return 'boolean'
 return 'text'
}
export function waterReviewRows(value:unknown,path='',labels:string[]=[]):WaterReviewRow[]{
 if(value!==null&&typeof value==='object')return Object.entries(value).flatMap(([key,v])=>waterReviewRows(v,path?path+'.'+key:key,[...labels,key]))
 if(value!==null&&typeof value!=='string'&&typeof value!=='number'&&typeof value!=='boolean')throw new RangeError('Unsupported water review value')
 if(typeof value==='number'&&!Number.isFinite(value))throw new RangeError('Nonfinite water review')
 return [{path,labels,value,unit:waterUnit(labels.at(-1)??'',value)}]
}
export function waterInputRows(value:WaterSettings){return waterReviewRows({hydrology:value.hydrology,quality:value.quality,treatment:value.treatment,metadata:value.metadata})}
export function waterResultRows(value:WaterStageResult,stage:'hydrology'|'quality'|'treatment'|'source'){return waterReviewRows(value[stage],stage,[stage])}
export function waterReviewLabel(language:WaterLanguage,keys:string[]){return keys.map(key=>/^\d+$/.test(key)?String(Number(key)+1):waterText(language,key)).join(' / ')}
export function waterReviewValue(language:WaterLanguage,row:WaterReviewRow):string{
 const value=row.value,key=row.labels.at(-1)
 if(value===null)return waterText(language,'none')
 if(typeof value==='number')return value.toLocaleString(language==='tr'?'tr-TR':language==='de'?'de-DE':'en-US',{maximumSignificantDigits:12})
 if(typeof value==='boolean')return waterText(language,String(value))
 return key&&['state','timeStep','kind','source','qualityFlowSource','treatmentSource'].includes(key)?waterText(language,value):value
}
export function waterComparisonKey(settings:WaterSettings,result:WaterStageResult){
 return JSON.stringify({timeStep:settings.hydrology?.timeStep,calendar:settings.hydrology?.periods.map(p=>[p.year,p.month]),surfaces:settings.hydrology?.surfaces.map(s=>s.id),areas:result.source.areaBindings.map(s=>[s.surfaceId,s.kind,s.phase,s.year,s.month]),flow:result.source.qualityFlowSource,treatment:result.source.treatmentSource,pollutants:settings.quality?.periods[0]?.pollutants.map(p=>p.id)??null})
}
