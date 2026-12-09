/** Data-only boundaries for portable material characterization. */
export const materialFail=(message:string):never=>{throw new RangeError('Material project: '+message);};
export function materialObject(value:unknown,keys:readonly string[],label:string):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value))||Reflect.ownKeys(value).length!==keys.length)return materialFail(label+': exact plain object required');
 return Object.fromEntries(keys.map(key=>{const d=Object.getOwnPropertyDescriptor(value,key);if(!d||!('value'in d))return materialFail(label+': missing or accessor field');return [key,d.value];}));
}
export function materialRows(value:unknown,max:number,label:string):unknown[]{
 if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||value.length<1||value.length>max||Reflect.ownKeys(value).length!==value.length+1)return materialFail(label+': bounded dense array required');
 return Array.from({length:value.length},(_,i)=>{const d=Object.getOwnPropertyDescriptor(value,String(i));if(!d||!('value'in d))return materialFail(label+': missing or accessor row');return d.value;});
}
export function materialFinite(value:unknown,label:string):number{if(typeof value!=='number'||!Number.isFinite(value))return materialFail(label+': finite number required');return value===0?0:value;}
export function materialText(value:unknown,max:number,label:string):string{if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(value))return materialFail(label+': invalid text');return value;}
export function materialName(value:unknown):string{const name=materialText(value,160,'Component name');if(!name.trim()||name.includes('\u0085'))return materialFail('Nonblank portable component name required');return name;}
export function materialFiniteResult(value:unknown):void{JSON.stringify(value,(_key,v:unknown)=>{if(typeof v==='number'&&!Number.isFinite(v))return materialFail('Nonfinite numerical result');return v;});}
