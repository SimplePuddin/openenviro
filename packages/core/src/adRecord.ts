/** A separate AD record. Not a .openenviro V8 archive or authenticity proof. */
import {calculateAnaerobicDigestion,type AdInput} from './anaerobicDigestion.ts';
import {calculateAdFromMrf,type AdMrfInput} from './adMrfLink.ts';
import {AD_SOURCE_FINGERPRINT} from './adIdentity.ts';
export const AD_RECORD_VERSION='openenviro-ad-record-v1';
export const AD_JSON_LIMIT=524288;
export type AdOperation='calculate'|'mrf-link';
export type AdRecord={schemaVersion:typeof AD_RECORD_VERSION;modelFingerprint:string;operation:AdOperation;input:AdInput|AdMrfInput;result:unknown};
// Bounded recursive JSON parser with duplicate-key refusal; no evaluation or
// external I/O. Objects have null prototypes and only own data properties.
export function parseAdJson(text:string):unknown{
  if(typeof text!=='string'||new TextEncoder().encode(text).length>AD_JSON_LIMIT)throw new RangeError('AD JSON exceeds byte limit');
  let i=0,nodes=0;
  const ws=()=>{while(i<text.length&&' \t\r\n'.includes(text[i]))i++;};
  function literalString():string{
    const start=i++;while(i<text.length){const c=text[i++];if(c==='\\'){i++;continue;}if(c==='"'){return JSON.parse(text.slice(start,i));}if(c.charCodeAt(0)<32)break;}
    throw new RangeError('Malformed JSON string');
  }
  function value(depth:number):unknown{
    ws();if(depth>40||++nodes>100000)throw new RangeError('AD JSON nesting or node limit');
    if(text[i]==='"')return literalString();
    if(text[i]==='{'){
      i++;ws();const out:Record<string,unknown>=Object.create(null);if(text[i]==='}'){i++;return out;}
      while(true){ws();if(text[i]!=='"')throw new RangeError('JSON object key expected');const k=literalString();if(Object.hasOwn(out,k))throw new RangeError('Duplicate JSON key');ws();if(text[i++]!==':')throw new RangeError('JSON colon expected');out[k]=value(depth+1);ws();const end=text[i++];if(end==='}')return out;if(end!==',')throw new RangeError('JSON comma expected');}
    }
    if(text[i]==='['){i++;ws();const out:unknown[]=[];if(text[i]===']'){i++;return out;}while(true){out.push(value(depth+1));ws();const end=text[i++];if(end===']')return out;if(end!==',')throw new RangeError('JSON array comma expected');}}
    for(const [token,result] of [['null',null],['true',true],['false',false]] as const){if(text.startsWith(token,i)){i+=token.length;return result;}}
    const re=/-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;re.lastIndex=i;const match=re.exec(text);if(!match)throw new RangeError('Malformed JSON value');i=re.lastIndex;const v=Number(match[0]);if(!Number.isFinite(v))throw new RangeError('Nonfinite JSON number');return v===0?0:v;
  }
  const out=value(0);ws();if(i!==text.length)throw new RangeError('Unexpected JSON trailing data');return out;
}
export function compareAdValues(actual:unknown,expected:unknown):number{
  let count=0;
  function visit(a:unknown,b:unknown,path:string,depth:number):void{
    if(depth>40||++count>100000)throw new RangeError('Replay comparison limit');
    if(typeof a==='number'){
      if(typeof b!=='number'||!Number.isFinite(b)||!Number.isFinite(a)||Math.abs(a-b)>1e-7+1e-10*Math.max(Math.abs(a),Math.abs(b)))throw new RangeError('Replay numerical mismatch: '+path);return;
    }
    if(a===null||typeof a!=='object'){if(a!==b)throw new RangeError('Replay value mismatch: '+path);return;}
    if(Array.isArray(a)){if(!Array.isArray(b)||a.length!==b.length)throw new RangeError('Replay array mismatch: '+path);a.forEach((x,i)=>visit(x,b[i],path+'/'+i,depth+1));return;}
    if(!b||typeof b!=='object'||Array.isArray(b))throw new RangeError('Replay object mismatch: '+path);
    const aa=a as Record<string,unknown>,bb=b as Record<string,unknown>,ks=Object.keys(aa);
    if(Object.keys(bb).length!==ks.length||!ks.every(k=>Object.hasOwn(bb,k)))throw new RangeError('Replay fields mismatch: '+path);
    for(const k of ks)visit(aa[k],bb[k],path+'/'+k,depth+1);
  }
  visit(actual,expected,'',0);return count;
}
export function makeAdRecord(operation:AdOperation,input:AdInput|AdMrfInput):AdRecord{
  if(operation!=='calculate'&&operation!=='mrf-link')throw new RangeError('Unsupported AD operation');
  const result=operation==='calculate'?calculateAnaerobicDigestion(input as AdInput):calculateAdFromMrf(input as AdMrfInput);
  const record={schemaVersion:AD_RECORD_VERSION,modelFingerprint:AD_SOURCE_FINGERPRINT,operation,input,result} as const;
  // The returned record is detached from caller state and fits the reader limit.
  return parseAdJson(JSON.stringify(record)) as AdRecord;
}
export function replayAdRecord(value:unknown){
  const x=value as AdRecord;
  if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==5||!['schemaVersion','modelFingerprint','operation','input','result'].every(k=>Object.hasOwn(x,k))||x.schemaVersion!==AD_RECORD_VERSION||x.modelFingerprint!==AD_SOURCE_FINGERPRINT)throw new RangeError('Unsupported AD record version or source identity');
  const record=makeAdRecord(x.operation,x.input);
  const comparedFields=compareAdValues(record.result,x.result);
  return {status:'REPLAY_VERIFIED' as const,record,comparedFields,authenticity:'NOT_ESTABLISHED' as const};
}
