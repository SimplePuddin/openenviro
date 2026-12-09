import type {MaterialProject,MaterialResult} from '../../../packages/core/src/materialProject.ts'
import type {MaterialStage} from '../../../packages/core/src/materialCharacterization.ts'
import {operationsLabel} from './operationsWorkspaceCopy.ts'
import {materialsOwnLabel} from './materialsWorkspaceCopy.ts'
export type MaterialsResultStage=MaterialStage|'streams'
export type MaterialsReviewRow={path:string;labels:string[];value:string|number|boolean|null;unit:string}
const units:Record<string,string>={name:'text',kind:'category',stream:'category',source:'category',scope:'category',unit:'unit',share:'fraction',fraction:'fraction',moistureFraction:'fraction',dryFraction:'fraction',compositionSum:'fraction',biodegradableFraction:'fraction',remainingFraction:'fraction',reference:'category',referenceElement:'category',moleRatios:'ratio',carbonNitrogenRatio:'ratio',totalWaste:'t/day',totalWater:'t/day',totalDry:'t/day',totalDryMass:'t/day',totalElementMass:'t/day',wetMass:'t/day',waterMass:'t/day',dryMass:'t/day',availableWetMass:'t/day',effectiveWetMass:'t/day',uncharacterizedDryMass:'t/day',biodegradableDryMass:'t/day',remainingDryMass:'t/day',massBalanceError:'t/day'}
function rows(value:unknown,path:string,labels:string[]):MaterialsReviewRow[]{
 if(value!==null&&typeof value==='object')return Object.entries(value).flatMap(([key,v])=>rows(v,path+'.'+key,[...labels,key]))
 const leaf=labels.at(-1)!,unit=labels.includes('fractions')?'fraction':labels.includes('kmol')?'kmol/day':labels.includes('moleRatios')?'ratio':labels.includes('elementMasses')?'t/day':units[leaf]
 if(!unit)throw new RangeError('Missing material unit '+path)
 if(value!==null&&typeof value!=='number'&&typeof value!=='boolean'&&typeof value!=='string')throw new RangeError('Invalid material leaf')
 return [{path,labels,value,unit}]
}
export function materialsInputRows(document:MaterialProject,stage:MaterialStage){return rows(document[stage],stage,[])}
export function materialsSourceRows(result:MaterialResult){return rows(result.source,'source',['source'])}
export function materialsResultRows(result:MaterialResult,stage:MaterialsResultStage){return rows(result[stage],stage,[stage])}
export function materialsLabel(language:'en'|'tr'|'de',key:string){return materialsOwnLabel(language,key)??operationsLabel(language,key)}
