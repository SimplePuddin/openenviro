import {createHash} from 'node:crypto';

export const LIMITS = Object.freeze({inputBytes:8*1024*1024,outputBytes:16*1024*1024,depth:64,nodes:250000,batch:16,timeoutMs:10000});
const forbidden=new Set(['__proto__','prototype','constructor']);
export function fail(code,message,path='') {const error=new RangeError(message);error.code=code;error.path=path;throw error;}
/** JSON-only boundary: reject accessors, cycles, nonfinite values and hidden properties before computation. */
export function checkedJson(value,{maxBytes=LIMITS.inputBytes}={}) {
  let nodes=0;const active=new WeakSet();
  function visit(item,depth,path) {
    if(++nodes>LIMITS.nodes||depth>LIMITS.depth)fail('INPUT_LIMIT','JSON structure exceeds the supported limit.',path);
    if(item===null||typeof item==='boolean'||typeof item==='string')return;
    if(typeof item==='number'){if(!Number.isFinite(item))fail('NONFINITE','A finite number is required.',path);return;}
    if(typeof item!=='object')fail('INVALID_JSON','Only JSON values are accepted.',path);
    if(active.has(item))fail('INVALID_JSON','Cyclic values are not accepted.',path);
    if(!Array.isArray(item)&&Object.getPrototypeOf(item)!==Object.prototype&&Object.getPrototypeOf(item)!==null)fail('INVALID_JSON','Only plain JSON objects are accepted.',path);
    if(Object.getOwnPropertySymbols(item).length)fail('INVALID_JSON','Symbol properties are not accepted.',path);
    active.add(item);
    const descriptors=Object.getOwnPropertyDescriptors(item);
    if(Array.isArray(item)&&Object.keys(item).length!==item.length)fail('INVALID_JSON','Sparse or extended arrays are not accepted.',path);
    for(const [key,descriptor] of Object.entries(descriptors)) {
      if(Array.isArray(item)&&key==='length')continue;
      if(!descriptor.enumerable||!('value' in descriptor)||forbidden.has(key))fail('INVALID_JSON','Unsafe JSON property.',path+'/'+key);
      visit(descriptor.value,depth+1,path+'/'+key.replaceAll('~','~0').replaceAll('/','~1'));
    }
    active.delete(item);
  }
  visit(value,0,'');const text=JSON.stringify(value);
  if(Buffer.byteLength(text,'utf8')>maxBytes)fail(maxBytes===LIMITS.outputBytes?'OUTPUT_LIMIT':'INPUT_LIMIT','JSON bytes exceed the supported limit.');
  return JSON.parse(text);
}
export function parseJson(text) {
  if(Buffer.byteLength(text,'utf8')>LIMITS.inputBytes)fail('INPUT_LIMIT','JSON input is too large.');
  let value;try{value=JSON.parse(text);}catch{fail('INVALID_JSON','Input must be one valid JSON value.');}
  return checkedJson(value);
}
export function canonical(value) {
  if(value===null||typeof value!=='object')return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
}
export const digest=value=>'sha256:'+createHash('sha256').update(canonical(value),'utf8').digest('hex');
export function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
