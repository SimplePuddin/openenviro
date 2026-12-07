/** Read-only, bounded replay of current landfill snapshots. Never trusts cached results. */
import {calculateLandfillScenario, type LandfillScenarioInput} from './landfillScenario.ts';
import {captureLiveLandfill, LIVE_LANDFILL_MODEL, type LiveLandfillRecord, type LiveProjectionSource} from './liveLandfillRecord.ts';
import {LANDFILL_ENGINE_FINGERPRINT} from './landfillEngineIdentity.ts';
export const LIVE_RECORD_LIMIT=512*1024;
export const LANDFILL_SHARE_PREFIX='#oe-landfill-v1.';
export const LANDFILL_SHARE_LIMIT=12000;
export type LandfillReplay={record:LiveLandfillRecord;verification:'source-set-match'|'legacy-model-only';numericMatch:'exact'|'within-tolerance';transport:'json'|'link'};
function fail(message:string):never{throw new RangeError(message);}
function object(value:unknown,required:readonly string[],optional:readonly string[]=[],label='Record'):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))return fail(label+': expected an object');
  const r=value as Record<string,unknown>;
  if(required.some(k=>!Object.hasOwn(r,k))||Object.keys(r).some(k=>!required.includes(k)&&!optional.includes(k)))return fail(label+': missing or unsupported fields');
  return r;
}
function numbers<K extends string,O extends string>(value:unknown,required:readonly K[],optional:readonly O[],label:string):Record<K,number>&Partial<Record<O,number>>{
  const r=object(value,required,optional,label),result:Record<string,number>={};
  for(const k of [...required,...optional])if(Object.hasOwn(r,k)){
    const n=r[k];if(typeof n!=='number'||!Number.isFinite(n))return fail(label+': invalid numeric field '+k);
    result[k]=n===0?0:n;
  }
  return result as Record<K,number>&Partial<Record<O,number>>;
}
const PROJECTION=['baseYear','basePopulation','annualPopulationGrowth','startYear','endYear','baseWasteRate','recyclingFraction','compostFractionOfResidual'] as const;
const OPTIONAL_PROJECTION=['annualWasteRateGrowth','compostRejectFraction','daysInYear'] as const;
const GEOMETRY=['baseLength','baseWidth','height','sideSlope'] as const;
const STRESS=['compactedDensity','coverFraction','compostRejectFraction','annualPopulationGrowth'] as const;
const DESIGN=['compactedDensity','coverFraction','reserveFraction','aspectRatio','dimensionIncrement','liftHeight','yearsPerPhase'] as const;
export function parseLiveLandfillInput(value:unknown):LandfillScenarioInput{
  const r=object(value,['projection','geometry','stress','sizingMode',...DESIGN],['maxSiteArea'],'Landfill input');
  const projection=numbers(r.projection,PROJECTION,OPTIONAL_PROJECTION,'Projection');
  const geometry=numbers(r.geometry,GEOMETRY,['supportAreaFraction'] as const,'Geometry');
  const stress=numbers(r.stress,STRESS,[],'Stress');
  const mode=r.sizingMode;if(mode!=='manual'&&mode!=='automatic')return fail('Unknown sizing mode');
  const numeric=Object.fromEntries([...DESIGN,'maxSiteArea'].filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]]));
  const fields=numbers(numeric,DESIGN,['maxSiteArea'] as const,'Design');
  if(![projection.baseYear,projection.startYear,projection.endYear].every(y=>Number.isSafeInteger(y)&&y>=1&&y<=9999)||projection.baseYear>projection.startYear||projection.startYear>projection.endYear||projection.endYear-projection.startYear+1>200)return fail('Replay supports 1–200 operating years in calendar range 1–9999');
  return {projection,...fields,geometry,sizingMode:mode,stress};
}
function source(value:unknown):LiveProjectionSource{
  if(value==='manual'||value==='waste-lab'||value==='connected-city')return value;
  return fail('Unknown projection source');
}
function verifyModel(value:unknown,fingerprint:unknown,legacy:boolean){
  if(value!==LIVE_LANDFILL_MODEL)return fail('Unsupported landfill model version');
  if(fingerprint===undefined&&legacy)return 'legacy-model-only' as const;
  if(fingerprint!==LANDFILL_ENGINE_FINGERPRINT)return fail('Landfill engine source fingerprint mismatch; use the original compatible version');
  return 'source-set-match' as const;
}
// Compare only the expected bounded tree, never recursively traverse attacker-controlled extra fields.
// Dates, all decision flags, metadata and shape are exact. Numeric tolerance is solely for cross-runtime arithmetic.
function check(actual:unknown,expected:unknown,label:string,tolerant:boolean):boolean{
  if(typeof expected==='number'){
    if(typeof actual!=='number'||!Number.isFinite(actual))return fail(label+': invalid number');
    if(actual===expected)return true;
    if(tolerant&&!label.endsWith('.year')&&Math.abs(actual-expected)<=Math.max(1e-8,1e-10*Math.max(Math.abs(actual),Math.abs(expected))))return false;
    return fail(label+': recalculated value mismatch');
  }
  if(expected===null||typeof expected!=='object'){
    if(actual!==expected)return fail(label+': value or decision mismatch');return true;
  }
  if(Array.isArray(expected)){
    if(!Array.isArray(actual)||actual.length!==expected.length)return fail(label+': row count mismatch');
    let exact=true;for(let i=0;i<expected.length;i++)if(!check(actual[i],expected[i],label+'.'+i,tolerant))exact=false;return exact;
  }
  const e=expected as Record<string,unknown>,a=object(actual,Object.keys(e),[],label);
  let exact=true;for(const k of Object.keys(e))if(!check(a[k],e[k],label+'.'+k,tolerant))exact=false;return exact;
}
function calculate(input:unknown,projectionSource:unknown){
  const parsed=parseLiveLandfillInput(input);
  return captureLiveLandfill(parsed,calculateLandfillScenario(parsed),source(projectionSource));
}
export function replayLiveLandfillRecord(value:unknown):LandfillReplay{
  const r=object(value,['kind','schemaVersion','modelVersion','scope','projectionSource','input','summary','geometry','annual','units','limitations'],['engineFingerprint'],'Design record');
  if(r.kind!=='openenviro-live-landfill-design'||r.schemaVersion!==1)return fail('Unsupported landfill record schema');
  const verification=verifyModel(r.modelVersion,r.engineFingerprint,!Object.hasOwn(r,'engineFingerprint'));
  if(!Array.isArray(r.annual)||r.annual.length<1||r.annual.length>200)return fail('Unsupported annual row count');
  const record=calculate(r.input,r.projectionSource);
  // Legacy PR01 records omit the source fingerprint. Never invent its original identity.
  const exactMetadata=['scope','units','limitations'] as const;
  for(const k of exactMetadata)check(r[k],record[k],k,false);
  check(r.input,record.input,'input',false);
  const results=['summary','geometry','annual'] as const;
  let exact=true;for(const k of results)if(!check(r[k],record[k],k,true))exact=false;
  return {record,verification,numericMatch:exact?'exact':'within-tolerance',transport:'json'};
}
export function readLiveLandfillJson(text:string):LandfillReplay{
  if(typeof text!=='string'||text.length>LIVE_RECORD_LIMIT||new TextEncoder().encode(text).length>LIVE_RECORD_LIMIT)return fail('Design JSON exceeds 512 KiB');
  return replayLiveLandfillRecord(JSON.parse(text.replace(/^\uFEFF/,'')) as unknown);
}
// Canonical key order makes URL fragments unambiguous. Only validated, shallow payloads reach this function.
function canonical(value:unknown):string{
  if(value===null||typeof value!=='object')return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
  const r=value as Record<string,unknown>;return '{'+Object.keys(r).sort().map(k=>JSON.stringify(k)+':'+canonical(r[k])).join(',')+'}';
}
function token(value:unknown):string{
  let binary='';for(const b of new TextEncoder().encode(canonical(value)))binary+=String.fromCharCode(b);
  return LANDFILL_SHARE_PREFIX+btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
export function makeLandfillShareFragment(record:LiveLandfillRecord):string{
  const checked=replayLiveLandfillRecord(record).record;
  // Verify the record, but preserve the sender's original baseline summary.
  // Replay always returns newly computed values, not this transported summary.
  const payload={kind:'openenviro-landfill-share',schemaVersion:1,modelVersion:checked.modelVersion,engineFingerprint:checked.engineFingerprint,projectionSource:checked.projectionSource,input:checked.input,summary:record.summary};
  const hash=token(payload);if(hash.length>LANDFILL_SHARE_LIMIT)return fail('Link exceeds limit; use JSON instead');return hash;
}
export function decodeLandfillShareFragment(hash:string):LandfillReplay{
  if(!hash.startsWith(LANDFILL_SHARE_PREFIX)||hash.length>LANDFILL_SHARE_LIMIT)return fail('Unsupported or oversized landfill link');
  const raw=hash.slice(LANDFILL_SHARE_PREFIX.length);if(!/^[A-Za-z0-9_-]+$/.test(raw)||raw.length%4===1)return fail('Invalid link encoding');
  const binary=atob(raw.replace(/-/g,'+').replace(/_/g,'/'));
  const value:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(binary,c=>c.charCodeAt(0))));
  const r=object(value,['kind','schemaVersion','modelVersion','engineFingerprint','projectionSource','input','summary'],[],'Share');
  if(r.kind!=='openenviro-landfill-share'||r.schemaVersion!==1)return fail('Unsupported landfill share schema');
  const verification=verifyModel(r.modelVersion,r.engineFingerprint,false);
  const record=calculate(r.input,r.projectionSource);
  check(r.input,record.input,'input',false);
  const exact=check(r.summary,record.summary,'summary',true);
  if(token(r)!==hash)return fail('Noncanonical landfill share link');
  return {record,verification,numericMatch:exact?'exact':'within-tolerance',transport:'link'};
}
function appURL(current:string){
  const u=new URL(current);if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return fail('Landfill links require HTTP(S) application origin');
  u.hash='';u.search='';return u;
}
export function makeLandfillShareURL(current:string,record:LiveLandfillRecord){const u=appURL(current);u.hash=makeLandfillShareFragment(record);return u.href;}
export function readLandfillShareText(text:string,current:string):LandfillReplay{
  if(text.length>LANDFILL_SHARE_LIMIT+2048)return fail('Oversized landfill link');
  const s=text.trim();if(s.startsWith('#'))return decodeLandfillShareFragment(s);
  const u=new URL(s),base=appURL(current);
  if(u.origin!==base.origin||u.pathname!==base.pathname||u.username||u.password||u.search)return fail('Use a landfill link from this application origin and path');
  return decodeLandfillShareFragment(u.hash);
}
