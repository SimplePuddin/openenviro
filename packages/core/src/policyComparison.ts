/** First-value A/B screening: same generation and geometry, distinct diversion policies. */
import {projectLandfillSchedule} from './landfillWaste.ts';
import {calculateLandfillCapacitySchedule} from './landfillCapacity.ts';
import {calculateLandfillGeometry} from './landfillGeometry.ts';
import {LANDFILL_ENGINE_FINGERPRINT} from './landfillEngineIdentity.ts';
export const POLICY_MODEL='policy-mass-capacity-v1' as const;
export const POLICY_PREFIX='#oe-policy-v1.';
export const POLICY_SCOPE='Conceptual mass and airspace comparison only. Same generation, operating period and geometric mound. Net compost pathway is allocated wet feed less rejects, not finished compost. No gas, life-cycle climate ranking, cost, site stability or permit decision. Inputs are synthetic or user assumptions, not measured data.';
export const COMMON_KEYS=['population','rate','years','density','cover','reserve','length','width','height','slope'] as const;
export const POLICY_KEYS=['recycling','compost','reject'] as const;
export type CommonKey=typeof COMMON_KEYS[number];
export type PolicyKey=typeof POLICY_KEYS[number];
export type PolicyInput={common:Record<CommonKey,number>;a:Record<PolicyKey,number>;b:Record<PolicyKey,number>};
const ranges:Record<CommonKey,[number,number]>={population:[0,1e9],rate:[0,20],years:[1,100],density:[.001,20],cover:[0,5],reserve:[0,5],length:[.1,100000],width:[.1,100000],height:[.1,1000],slope:[0,100]};
function obj(v:unknown,keys:readonly string[],label:string){
 if(!v||typeof v!=='object'||Array.isArray(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v)))throw new RangeError(label+': expected object');
 const r=v as Record<string,unknown>;
 if(Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k)))throw new RangeError(label+': unsupported fields');return r;
}
function fields<K extends string>(v:unknown,keys:readonly K[],range:(k:K)=>[number,number],label:string){
 const r=obj(v,keys,label),result={} as Record<K,number>;
 for(const k of keys){const n=r[k], [lo,hi]=range(k);if(typeof n!=='number'||!Number.isFinite(n)||n<lo||n>hi)throw new RangeError(label+' '+k+': require '+lo+' to '+hi);result[k]=n===0?0:n;}return result;
}
export function parsePolicyInput(v:unknown):PolicyInput{
 const r=obj(v,['common','a','b'],'Comparison'),common=fields(r.common,COMMON_KEYS,k=>ranges[k],'Common basis');
 if(!Number.isSafeInteger(common.population)||!Number.isSafeInteger(common.years))throw new RangeError('Population and years must be whole numbers');
 return {common,a:fields(r.a,POLICY_KEYS,()=>[0,1],'Policy A'),b:fields(r.b,POLICY_KEYS,()=>[0,1],'Policy B')};
}
export function examplePolicyInput():PolicyInput{return {common:{population:100000,rate:1.2,years:5,density:.8,cover:.2,reserve:.2,length:140,width:120,height:10,slope:2},a:{recycling:.25,compost:.4,reject:.1},b:{recycling:.4,compost:.6,reject:.15}};}
export function calculatePolicyComparison(v:unknown){
 const input=parsePolicyInput(v),c=input.common;
 const g=calculateLandfillGeometry({baseLength:c.length,baseWidth:c.width,height:c.height,sideSlope:c.slope});
 const evaluate=(p:PolicyInput['a'])=>{
  const w=projectLandfillSchedule({baseYear:2025,basePopulation:c.population,annualPopulationGrowth:0,startYear:2026,endYear:2025+c.years,baseWasteRate:c.rate,annualWasteRateGrowth:0,daysInYear:365,recyclingFraction:p.recycling,compostFractionOfResidual:p.compost,compostRejectFraction:p.reject});
  const cap=calculateLandfillCapacitySchedule(w.rows.map(r=>({year:r.year,annualLandfill:r.annualLandfill,compactedDensity:c.density,coverFractionOfWasteVolume:c.cover})),{reserveFraction:c.reserve,availableAirspace:g.grossVolume});
  const mass=w.totalLandfillMass,occupied=cap.occupiedVolume,first=w.rows[0];
  return {summary:{generated:first.dailyGenerated,recycled:first.dailyRecycled,compostFeed:first.dailyCompostFeed,compostReject:first.dailyCompostReject,netCompost:first.dailyCompostRetained,landfill:first.dailyLandfill,totalMass:mass,occupied,target:cap.targetAirspace,adequate:cap.capacityAdequate===true,reserveAdequate:cap.targetAdequate===true,margin:g.grossVolume-occupied,minDensity:mass*(1+c.cover)/g.grossVolume,minReserveDensity:mass*(1+c.cover)*(1+c.reserve)/g.grossVolume},annual:w.rows.map((r,i)=>({year:r.year,generated:r.annualGenerated,recycled:r.annualRecycled,compostFeed:r.annualCompostFeed,compostReject:r.annualCompostReject,netCompost:r.annualCompostRetained,landfill:r.annualLandfill,occupied:cap.rows[i].occupiedVolume,cumulative:cap.rows[i].cumulativeOccupiedVolume}))};
 };
 const a=evaluate(input.a),b=evaluate(input.b);
 const summary={gross:g.grossVolume,a:a.summary,b:b.summary,savedMass:a.summary.totalMass-b.summary.totalMass,savedVolume:a.summary.occupied-b.summary.occupied};
 const result={kind:'openenviro-policy-comparison' as const,schemaVersion:1 as const,modelVersion:POLICY_MODEL,engineFingerprint:LANDFILL_ENGINE_FINGERPRINT,scope:POLICY_SCOPE,input,summary,annual:{a:a.annual,b:b.annual}};
 JSON.stringify(result,(_k,x:unknown)=>{if(typeof x==='number'&&!Number.isFinite(x))throw new RangeError('Non-finite comparison result');return x;});return result;
}
export type PolicyRecord=ReturnType<typeof calculatePolicyComparison>;
function equal(actual:unknown,expected:unknown,where:string,tolerant:boolean):void{
 if(typeof expected==='number'&&tolerant&&!where.endsWith('.year')){
  if(typeof actual!=='number'||!Number.isFinite(actual)||Math.abs(actual-expected)>Math.max(1e-8,1e-10*Math.max(Math.abs(actual),Math.abs(expected))))throw new RangeError(where+': numerical mismatch');return;
 }
 if(expected===null||typeof expected!=='object'){if(actual!==expected)throw new RangeError(where+': value or decision mismatch');return;}
 if(Array.isArray(expected)){if(!Array.isArray(actual)||actual.length!==expected.length)throw new RangeError(where+': row count mismatch');expected.forEach((x,i)=>equal(actual[i],x,where+'.'+i,tolerant));return;}
 const e=expected as Record<string,unknown>,r=obj(actual,Object.keys(e),where);for(const k of Object.keys(e))equal(r[k],e[k],where+'.'+k,tolerant);
}
function identity(r:Record<string,unknown>,kind:string){if(r.kind!==kind||r.schemaVersion!==1||r.modelVersion!==POLICY_MODEL||r.engineFingerprint!==LANDFILL_ENGINE_FINGERPRINT)throw new RangeError('Unsupported comparison schema or engine identity');}
export function readPolicyRecord(text:string):PolicyRecord{
 if(text.length>512*1024||new TextEncoder().encode(text).length>512*1024)throw new RangeError('Comparison JSON too large');
 const r=obj(JSON.parse(text.replace(/^\uFEFF/,'')),['kind','schemaVersion','modelVersion','engineFingerprint','scope','input','summary','annual'],'Record');identity(r,'openenviro-policy-comparison');const out=calculatePolicyComparison(r.input);
 equal(r.input,out.input,'input',false);equal(r.scope,out.scope,'scope',false);equal(r.summary,out.summary,'summary',true);equal(r.annual,out.annual,'annual',true);return out;
}
function canonical(v:unknown):string{if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';const r=v as Record<string,unknown>;return '{'+Object.keys(r).sort().map(k=>JSON.stringify(k)+':'+canonical(r[k])).join(',')+'}';}
function token(v:unknown){let bytes='';for(const b of new TextEncoder().encode(canonical(v)))bytes+=String.fromCharCode(b);return POLICY_PREFIX+btoa(bytes).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
export function policyShare(record:PolicyRecord){const verified=readPolicyRecord(JSON.stringify(record));const hash=token({kind:'openenviro-policy-share',schemaVersion:1,modelVersion:POLICY_MODEL,engineFingerprint:LANDFILL_ENGINE_FINGERPRINT,input:verified.input,summary:record.summary});if(hash.length>12000)throw new RangeError('Comparison link too large');return hash;}
export function readPolicyShare(hash:string):PolicyRecord{
 if(!hash.startsWith(POLICY_PREFIX)||hash.length>12000)throw new RangeError('Unsupported comparison link');const s=hash.slice(POLICY_PREFIX.length);if(!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw new RangeError('Invalid comparison link encoding');
 const b=atob(s.replace(/-/g,'+').replace(/_/g,'/'));const r=obj(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(b,c=>c.charCodeAt(0)))),['kind','schemaVersion','modelVersion','engineFingerprint','input','summary'],'Link');identity(r,'openenviro-policy-share');
 const result=calculatePolicyComparison(r.input);equal(r.input,result.input,'input',false);equal(r.summary,result.summary,'summary',true);if(token(r)!==hash)throw new RangeError('Noncanonical comparison link');return result;
}
export function policyShareURL(current:string,record:PolicyRecord){const u=new URL(current);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw new RangeError('HTTP(S) application required');u.search='';u.hash=policyShare(record);return u.href;}
