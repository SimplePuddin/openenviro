import {previewProjectDraft,type ProjectDraft} from '../../../packages/core/src/projectStarter.ts'
import {PROJECT_PARAMETER_KEYS} from '../../../packages/core/src/projectContracts.ts'
import {IDENTITY_FIELDS,guidedRawValue,type GuidedDraft} from './guidedProject.ts'
export type GuidedCheckpoint={kind:'openenviro-guided-draft';schemaVersion:1;step:number;draft:GuidedDraft}
function record(v:unknown,keys:readonly string[]):Record<string,unknown>{if(!v||typeof v!=='object'||Array.isArray(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v))||Reflect.ownKeys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)||!('value' in Object.getOwnPropertyDescriptor(v,k)!)))throw new RangeError('Invalid guided checkpoint.');return v as Record<string,unknown>}
// Reject JSON-legal controls as well as unpaired surrogate text at this boundary.
// eslint-disable-next-line no-control-regex
const text=(v:unknown,max:number)=>{if(typeof v!=='string'||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(v))throw new RangeError('Invalid guided text.');return v}
export function parseGuidedCheckpoint(v:unknown):GuidedCheckpoint{
 const c=record(v,['kind','schemaVersion','step','draft'])
 if(c.kind!=='openenviro-guided-draft'||c.schemaVersion!==1||typeof c.step!=='number'||!Number.isInteger(c.step)||c.step<0||c.step>4)throw new RangeError('Unsupported guided checkpoint.')
 const d=record(c.draft,['original','identity','raw','edited']),original=d.original
 if(previewProjectDraft(original).status==='INVALID')throw new RangeError('Invalid guided starting record.')
 const identity=record(d.identity,IDENTITY_FIELDS),raw=record(d.raw,PROJECT_PARAMETER_KEYS)
 const edits=d.edited;if(!edits||typeof edits!=='object'||Array.isArray(edits)||![Object.prototype,null].includes(Object.getPrototypeOf(edits)))throw new RangeError('Invalid guided edits.')
 for(const key of Reflect.ownKeys(edits))if(typeof key!=='string'||!PROJECT_PARAMETER_KEYS.includes(key as never)||Object.getOwnPropertyDescriptor(edits,key)?.value!==true)throw new RangeError('Invalid guided edit marker.')
 for(const key of PROJECT_PARAMETER_KEYS)if(!Object.hasOwn(edits,key)&&raw[key]!==guidedRawValue(key,(original as ProjectDraft).parameters[key].value))throw new RangeError('Untouched guided display does not match its starting value.')
 return {kind:'openenviro-guided-draft',schemaVersion:1,step:c.step,draft:{original:structuredClone(original as ProjectDraft),identity:Object.fromEntries(IDENTITY_FIELDS.map(k=>[k,text(identity[k],120)])) as GuidedDraft['identity'],raw:Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>[k,text(raw[k],200)])) as GuidedDraft['raw'],edited:{...edits}}}
}
