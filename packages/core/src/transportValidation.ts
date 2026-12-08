/** Small data-only boundary shared by the transport contracts. */
export const transportFail=(message:string):never=>{throw new RangeError('Transport project: '+message);};
export function transportObject(value:unknown,keys:readonly string[],label:string):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value))||Reflect.ownKeys(value).length!==keys.length)return transportFail(label+': exact plain object required');
 return Object.fromEntries(keys.map(key=>{const d=Object.getOwnPropertyDescriptor(value,key);if(!d||!('value' in d))return transportFail(label+': missing or accessor field');return [key,d.value];}));
}
export function transportFinite(value:unknown,label:string):number{if(typeof value!=='number'||!Number.isFinite(value))return transportFail(label+': finite number required');return value===0?0:value;}
export function transportNumbers<K extends string>(value:unknown,keys:readonly K[],label:string):Record<K,number>{const r=transportObject(value,keys,label);return Object.fromEntries(keys.map(k=>[k,transportFinite(r[k],label+'.'+k)])) as Record<K,number>;}
export function transportText(value:unknown,max:number,label:string):string{if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(value))return transportFail(label+': invalid text');return value;}
export function transportFiniteResult(value:unknown):void{JSON.stringify(value,(_key,v:unknown)=>{if(typeof v==='number'&&!Number.isFinite(v))return transportFail('Nonfinite numerical result');return v;});}
