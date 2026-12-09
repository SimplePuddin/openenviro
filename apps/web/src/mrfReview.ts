import type {MrfSettings,MrfSettingsResult} from '../../../packages/core/src/mrfSettings.ts'
import {MRF_PROJECT_MODEL_ID,MRF_PROJECT_MODEL_FINGERPRINT} from '../../../packages/core/src/mrfProjectIdentity.ts'
import {mrfText,type MrfLanguage} from './mrfCopy.ts'
import {engineeringColumnLabels} from './engineeringReview.ts'
import {engineeringLabel} from './engineeringWorkspaceCopy.ts'
export type MrfReviewRow={path:string;labels:{text:string;literal:boolean}[];value:string|number|boolean|null|[]|Record<string,never>;unit:string;literal:boolean}
const dimensions:Record<string,string>=Object.fromEntries(Object.entries({
 m:'baseLength baseWidth height topLength topWidth slantHeight setback nominalLiftHeight lowerElevation upperElevation thickness startX endX dimensionIncrement',
 'm²':'baseArea topArea midArea lowerArea upperArea lateralArea exposedSurfaceArea supportArea totalBaseArea totalSiteArea maxSiteArea siteArea',
 'm³':'volume wasteVolume coverVolume occupiedVolume cumulativeVolume cumulativeWasteVolume cumulativeCoverVolume cumulativeOccupiedVolume grossVolume availableAirspace reserveVolume targetAirspace requiredVolume designVolume cumulativeDesignVolume targetVolume totalRequiredVolume totalTargetVolume totalDesignVolume margin targetMargin occupiedMargin totalMargin occupiedAirspaceMargin targetAirspaceMargin',
 'm³/m³':'coverFractionOfWasteVolume coverFractionOfOccupiedVolume reserveFraction targetReserveFraction actualReserveFraction',
 'm²/m²':'supportAreaFraction','m/m':'sideSlope aspectRatio achievedAspectRatio','t/m³':'compactedDensity','°':'slopeAngleDegrees',count:'count lift phase'
}).flatMap(([unit,keys])=>keys.split(' ').map(key=>[key,unit])))
function unit(path:string,key:string):string{
 if(key==='periodDays'||key==='representedDays')return 'day'
 if(key==='year'||key==='startYear'||key==='endYear'||key==='designYear'||key==='years')return 'year'
 if(path.startsWith('landfill.')){
  if(key==='share')return '0–1'
  if(/^landfill\.rows\.\d+\./.test(path))return 't/year'
  if(key==='annualLandfill')return 't/year'
  if(/\.capacity\.rows\.\d+\.(?:wasteVolume|coverVolume|occupiedVolume)$/.test(path))return 'm³/year'
  if(Object.hasOwn(dimensions,key))return dimensions[key]
  if(/(?:Mass|Landfill|Input|Output)$/.test(key)||key==='generated')return 't'
  return ''
 }
 if(/Fraction$/.test(key)||key==='fraction'||key==='share')return '0–1'
 if(key==='capacityTonnesPerHour')return 't/h'
 if(key==='operatingHours'||key==='availableHours')return 'h'
 if(key==='pricePerTonne')return 'currency/t'
 if(key==='potentialRevenue')return 'currency/period'
 if(key==='availableDailyWetMass'||key==='selectedDailyWetMass')return 't/day'
 if(/(?:Mass|Totals)$/.test(key)||/^(?:C|H|O|N|S|P)$/.test(key))return 'tonnes/period'
 return ''
}
const literal=new Set(['id','key','componentId','productId','stageId','citation','location','periodOfRecord','retrievedAt','note','currency','priceDate','fingerprint','componentIds','targetComponentIds','terminalKeys','unit','sourceUnit','processUnit','massUnit'])
function rows(value:unknown,path:string[]=[]):MrfReviewRow[]{
 const result:MrfReviewRow[]=[],ancestors=new Set<object>()
 const walk=(v:unknown,parts:string[],labels:MrfReviewRow['labels'],parentKey='')=>{
  if(v!==null&&typeof v==='object'){
   if(ancestors.has(v)||![Object.prototype,Array.prototype,null].includes(Object.getPrototypeOf(v)))throw new RangeError('Invalid MRF review object')
   const descriptors=Object.getOwnPropertyDescriptors(v),array=Array.isArray(v),keys=Object.keys(v)
   if(Reflect.ownKeys(descriptors).length!==keys.length+(array?1:0)||keys.some(key=>!Object.hasOwn(descriptors[key],'value'))||(array&&(keys.length!==v.length||keys.some((key,i)=>key!==String(i)))))throw new RangeError('Invalid MRF review properties')
   if(!keys.length){result.push({path:parts.join('.'),labels,value:array?[]:{},unit:'',literal:true});return}
   ancestors.add(v)
   for(const key of keys){const item=descriptors[key].value,label=array?Object.getOwnPropertyDescriptor(item??{},'id')?.value:undefined
    walk(item,[...parts,key],[...labels,{text:array?typeof label==='string'?label:String(Number(key)+1):key,literal:array}],array?parentKey:key)}
   ancestors.delete(v);return
  }
  if(v!==null&&typeof v!=='string'&&typeof v!=='number'&&typeof v!=='boolean')throw new RangeError('Unsupported MRF review value')
  const dimension=typeof v==='number'||v===null?unit(parts.join('.'),parentKey):''
  if(typeof v==='number'&&(!Number.isFinite(v)||!dimension))throw new RangeError('Unknown or nonfinite MRF review quantity: '+parts.join('.'))
  result.push({path:parts.join('.'),labels,value:v,unit:dimension,literal:literal.has(parentKey)})
 }
 walk(value,path,path.map(text=>({text,literal:false})));return result
}
export const mrfInputRows=(settings:MrfSettings):MrfReviewRow[]=>rows(settings)
export const mrfResultRows=(result:MrfSettingsResult,group:'process'|'revenue'|'landfill'|'source'):MrfReviewRow[]=>rows(result[group],[group])
export const mrfReviewLabel=(language:MrfLanguage,row:MrfReviewRow):string=>row.labels.map(l=>{if(l.literal)return l.text;const key=l.text==='applied'?'appliedYear':l.text,t=mrfText(language,key);return t===key&&Object.hasOwn(engineeringColumnLabels,key)?engineeringLabel(language,engineeringColumnLabels[key]):t}).join(' · ')
export function mrfReviewValue(language:MrfLanguage,row:MrfReviewRow,exact=false):string{return row.value===null?'—':typeof row.value==='object'?JSON.stringify(row.value):typeof row.value==='number'?exact?String(row.value):row.value.toLocaleString(language,{maximumSignificantDigits:12}):typeof row.value==='boolean'?mrfText(language,row.value?'yes':'no'):row.literal?row.value:mrfText(language,row.value)}
/** Compare like time/source/identity/price bases; never subtract unrelated model outputs. */
export function mrfComparisonKey(settings:MrfSettings,result:MrfSettingsResult):string{
 const s=result.source,{note,...observation}=settings.metadata.feed;void note
 return JSON.stringify({model:[MRF_PROJECT_MODEL_ID,MRF_PROJECT_MODEL_FINGERPRINT],source:{kind:s.kind,componentIds:s.componentIds,stream:s.stream,share:s.share,periodDays:s.periodDays,sourceUnit:s.sourceUnit,processUnit:s.processUnit,designYear:s.designYear,representedDays:s.representedDays},feed:result.process.stages[0].feedComponents,observation,outputs:result.process.terminalStreams.map(r=>[r.key,'targetComponentIds' in r?r.targetComponentIds:null]),pricing:settings.pricing?[settings.pricing.currency,settings.pricing.priceDate]:null,landfill:settings.landfill?[settings.landfill.startYear,settings.landfill.endYear,settings.landfill.assumption,settings.landfill.routes,result.landfill?.rows.map(row=>[row.year,row.representedDays,row.applied])]:null})
}
