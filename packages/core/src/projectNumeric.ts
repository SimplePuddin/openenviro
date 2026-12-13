/** Live numeric boundary v1. Archive readers and historical model equations are unchanged. */
import {PROJECT_PARAMETERS,type ProjectParameter} from './projectContracts.ts'
import {parseCanonicalEngineeringNumber} from './localizedNumber.ts'
export const PROJECT_NUMERIC_BOUNDARY_VERSION=1 as const
export type ProjectNumericContext='guided-new'|'existing-project'
export type ProjectNumericDomain=Readonly<{minimum:number;maximum:number;integer:boolean}>
export function projectNumericDomain(key:ProjectParameter,context:ProjectNumericContext):ProjectNumericDomain{
 const spec=PROJECT_PARAMETERS[key]
 if(context==='existing-project'&&key==='basePopulation')return {minimum:0,maximum:Number.MAX_VALUE,integer:false}
 return {minimum:spec.minimum,maximum:spec.maximum,integer:spec.integer}
}
export function projectPercent(key:ProjectParameter):boolean{
 const unit=PROJECT_PARAMETERS[key].unit;return unit==='fraction'||unit==='fraction/year'
}
const decimal=/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(?:[eE]([+-]?\d+))?$/
/** Shift the decimal exponent before binary64 conversion. Avoid an intermediate
 * percent number that overflows, underflows, or rounds a second time. */
function percentToCanonical(raw:string):number{
 if(raw.length>256)return NaN
 const match=decimal.exec(raw.trim());if(!match)return NaN
 const mantissa=match[1];if(!/[1-9]/.test(mantissa))return 0
 const exponent=Number(match[2]??0)-2
 if(!Number.isSafeInteger(exponent)||Math.abs(exponent)>1000)return NaN
 const value=Number(mantissa+'e'+exponent)
 return Number.isFinite(value)&&value!==0?value:NaN
}
export type ProjectNumericResult={value:number;code:null}|{value:null;code:'MISSING'|'INVALID'}
/** Accept canonical decimal drafts only. Locale normalization belongs to the input control. */
export function parseProjectNumeric(key:ProjectParameter,raw:string,context:ProjectNumericContext):ProjectNumericResult{
 if(raw.length>256)return {value:null,code:'INVALID'}
 if(!raw.trim())return {value:null,code:'MISSING'}
 const value=projectPercent(key)?percentToCanonical(raw):parseCanonicalEngineeringNumber(raw)
 const s=projectNumericDomain(key,context)
 if(!Number.isFinite(value)||value<s.minimum||value>s.maximum||(s.integer&&!Number.isSafeInteger(value)))return {value:null,code:'INVALID'}
 return {value:Object.is(value,-0)?0:value,code:null}
}
/** Shortest canonical binary64 decimal, shifted as text. Every representable
 * in-domain value can be edited without changing it merely through formatting. */
export function projectNumericDraft(key:ProjectParameter,value:number|null):string{
 if(value===null)return ''
 if(!Number.isFinite(value))throw new RangeError('Nonfinite project value')
 const raw=String(value);if(!projectPercent(key))return raw
 const [coefficient,exponent]=raw.split('e')
 if(exponent!==undefined)return coefficient+'e'+(Number(exponent)+2)
 const negative=coefficient.startsWith('-'),unsigned=negative?coefficient.slice(1):coefficient
 const [whole,part='']=unsigned.split('.'),digits=whole+part,point=whole.length+2
 const shifted=point>=digits.length?digits.padEnd(point,'0'):digits.slice(0,point)+'.'+digits.slice(point)
 const cleaned=shifted.replace(/^0+(?=\d)/,'')
 return (negative?'-':'')+cleaned
}
