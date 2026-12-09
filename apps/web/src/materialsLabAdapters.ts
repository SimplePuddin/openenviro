/** Explicit canonical material inputs; unused local rows and raw drafts remain local. */
import {parseCanonicalEngineeringNumber} from '../../../packages/core/src/localizedNumber.ts'
import {parseMaterialPhysical,parseMaterialElemental,parseMaterialBiodegradability,ELEMENTS,type Element,type ElementFractions,type MaterialPhysicalSettings,type MaterialElementalSettings,type MaterialBiodegradabilitySettings} from '../../../packages/core/src/materialCharacterization.ts'
import type {MaterialLoadStream} from '../../../packages/core/src/materialLoad.ts'
export type PhysicalComponentDraft={name:string;share:string;moisture:string}
export type MaterialLoadDraft={source:MaterialLoadStream;share:string}
export type MaterialPhysicalRaw={components:PhysicalComponentDraft[];load:MaterialLoadDraft;literalNames:boolean}
export type ElementDraft=Record<Element,string>
export type MaterialElementalRaw={draft:Record<string,ElementDraft>;reference:Element}
export function ownMaterialValue<T>(record:Record<string,T>,name:string):T|undefined{return Object.hasOwn(record,name)?record[name]:undefined}
const number=(value:string|undefined)=>{if(typeof value!=='string'||!value.trim())throw new RangeError('Complete all material inputs.');const n=parseCanonicalEngineeringNumber(value);if(!Number.isFinite(n))throw new RangeError('Complete the finite material inputs.');return n}
/** Shift decimal text before its final Number conversion; avoid two binary roundings. */
export function materialFractionFromDraft(value:string|undefined):number{
 if(number(value)===0)return 0
 const [mantissa,exponent='0']=value!.trim().split(/[eE]/),fraction=Number(mantissa+'e'+(Number(exponent)-2))
 if(!Number.isFinite(fraction)||fraction===0)throw new RangeError('Material fraction must be finite and representable.')
 return fraction
}
const pct=(value:number)=>{
 if(!Number.isFinite(value*100))throw new RangeError('Material percentage must be finite.')
 const [mantissa,exponent]=String(value).split('e')
 if(exponent!==undefined)return mantissa+'e'+(Number(exponent)+2)
 const [integer,decimal='']=mantissa.split('.'),whole=(integer+decimal.padEnd(2,'0').slice(0,2)).replace(/^(-?)0+(?=\d)/,'$1'),rest=decimal.slice(2)
 return whole+(rest?'.'+rest:'')
}
export function initialMaterialLoad():MaterialLoadDraft{return {source:'municipal.generated',share:'100'}}
export function materialPhysicalFromDraft(raw:MaterialPhysicalRaw):MaterialPhysicalSettings{return parseMaterialPhysical({load:{kind:'stream',stream:raw.load.source,share:materialFractionFromDraft(raw.load.share)},components:raw.components.map(r=>({name:r.name,fraction:materialFractionFromDraft(r.share),moistureFraction:materialFractionFromDraft(r.moisture)}))})}
export function materialElementalFromDraft(names:string[],raw:MaterialElementalRaw):MaterialElementalSettings{return parseMaterialElemental({reference:raw.reference,components:names.map(name=>{const row=ownMaterialValue(raw.draft,name);return {name,fractions:Object.fromEntries(ELEMENTS.map(e=>[e,materialFractionFromDraft(row?ownMaterialValue(row,e):undefined)])) as ElementFractions}})})}
export function materialBiodegradabilityFromDraft(names:string[],fractions:Record<string,string>):MaterialBiodegradabilitySettings{return parseMaterialBiodegradability({components:names.map(name=>({name,biodegradableFraction:materialFractionFromDraft(ownMaterialValue(fractions,name))}))})}
export function materialPhysicalDraft(value:MaterialPhysicalSettings):MaterialPhysicalRaw{return {literalNames:true,load:{source:value.load.stream,share:pct(value.load.share)},components:value.components.map(row=>({name:row.name,share:pct(row.fraction),moisture:pct(row.moistureFraction)}))}}
export function materialElementalDraft(current:MaterialElementalRaw,value:MaterialElementalSettings):MaterialElementalRaw{return {reference:value.reference,draft:Object.fromEntries([...Object.entries(current.draft),...value.components.map(row=>[row.name,Object.fromEntries(ELEMENTS.map(e=>[e,pct(row.fractions[e])])) as ElementDraft] as const)])}}
export function materialBiodegradabilityDraft(current:Record<string,string>,value:MaterialBiodegradabilitySettings):Record<string,string>{return Object.fromEntries([...Object.entries(current),...value.components.map(row=>[row.name,pct(row.biodegradableFraction)] as const)])}
/** Match portable replay's finite-output boundary, while preserving intentional nulls. */
export function finiteMaterialResult<T>(value:T):T{JSON.stringify(value,(_key,v:unknown)=>{if(typeof v==='number'&&!Number.isFinite(v))throw new RangeError('Material result exceeds finite limits.');return v});return value}
