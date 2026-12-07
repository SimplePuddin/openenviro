/** PR04: opt-in calendar projection. Preserve the exact PR03 v1 calculation and link schema. */
import {calculatePolicyComparison,parsePolicyInput,readPolicyRecord,readPolicyShare,policyShareURL,POLICY_PREFIX,POLICY_SCOPE,type PolicyInput,type PolicyRecord} from './policyComparison.ts';
import {projectLandfillSchedule} from './landfillWaste.ts';
import {calculateLandfillCapacitySchedule} from './landfillCapacity.ts';
import {calculateLandfillGeometry} from './landfillGeometry.ts';
import {LANDFILL_ENGINE_FINGERPRINT} from './landfillEngineIdentity.ts';
export const PROJECTION_MODEL='policy-mass-capacity-v2' as const;
export const PROJECTION_PREFIX='#oe-policy-v2.';
export const PROJECTION_KEYS=['baseYear','startYear','populationGrowth','wasteGrowth','days'] as const;
export type ProjectionKey=typeof PROJECTION_KEYS[number];
export type ProjectionBasis=Record<ProjectionKey,number>;
export type ProjectedPolicyInput=PolicyInput & {projection:ProjectionBasis};
export const PROJECTION_SCOPE=POLICY_SCOPE+' Constant geometric population and per-person waste-rate growth from the base year; fixed represented days per year; daily summary is the final operating year. No intermediate policy changes or uncertainty distribution.';
export function defaultProjection():ProjectionBasis{return {baseYear:2025,startYear:2026,populationGrowth:0,wasteGrowth:0,days:365};}
export function isPolicyFragment(hash:string){return hash.startsWith(POLICY_PREFIX)||hash.startsWith(PROJECTION_PREFIX);}
function object(v:unknown,keys:readonly string[],label:string):Record<string,unknown>{
 if(!v||typeof v!=='object'||Array.isArray(v)||![Object.prototype,null].includes(Object.getPrototypeOf(v)))throw new RangeError(label+': expected plain object');
 const r=v as Record<string,unknown>;if(Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k)))throw new RangeError(label+': unexpected fields');return r;
}
export function parseProjectedPolicy(v:unknown):ProjectedPolicyInput{
 const r=object(v,['common','a','b','projection'],'Projected policy input'),base=parsePolicyInput({common:r.common,a:r.a,b:r.b}),p=object(r.projection,PROJECTION_KEYS,'Projection');
 const bounds:Record<ProjectionKey,[number,number]>={baseYear:[1,9999],startYear:[1,9999],populationGrowth:[-1,1],wasteGrowth:[-1,1],days:[1,366]};
 const projection={} as ProjectionBasis;
 for(const k of PROJECTION_KEYS){const x=p[k],[lo,hi]=bounds[k];if(typeof x!=='number'||!Number.isFinite(x)||x<lo||x>hi||(['baseYear','startYear','days'].includes(k)&&!Number.isSafeInteger(x)))throw new RangeError('Invalid projection '+k);projection[k]=x===0?0:x;}
 const end=projection.startYear+base.common.years-1;
 if(projection.startYear<projection.baseYear||end>9999||end-projection.baseYear>200)throw new RangeError('Require base <= start <= end, calendar <= 9999 and projection horizon <= 200 years');
 return {...base,projection};
}
export function calculateProjectedPolicy(v:unknown){
 const input=parseProjectedPolicy(v),c=input.common,p=input.projection,g=calculateLandfillGeometry({baseLength:c.length,baseWidth:c.width,height:c.height,sideSlope:c.slope});
 const evalPolicy=(policy:PolicyInput['a'])=>{
  const w=projectLandfillSchedule({baseYear:p.baseYear,basePopulation:c.population,annualPopulationGrowth:p.populationGrowth,startYear:p.startYear,endYear:p.startYear+c.years-1,baseWasteRate:c.rate,annualWasteRateGrowth:p.wasteGrowth,daysInYear:p.days,recyclingFraction:policy.recycling,compostFractionOfResidual:policy.compost,compostRejectFraction:policy.reject});
  const cap=calculateLandfillCapacitySchedule(w.rows.map(r=>({year:r.year,annualLandfill:r.annualLandfill,compactedDensity:c.density,coverFractionOfWasteVolume:c.cover})),{reserveFraction:c.reserve,availableAirspace:g.grossVolume});
  const mass=w.totalLandfillMass,occupied=cap.occupiedVolume,last=w.rows[w.rows.length-1];
  const summary={generated:last.dailyGenerated,recycled:last.dailyRecycled,compostFeed:last.dailyCompostFeed,compostReject:last.dailyCompostReject,netCompost:last.dailyCompostRetained,landfill:last.dailyLandfill,totalMass:mass,occupied,target:cap.targetAirspace,adequate:cap.capacityAdequate===true,reserveAdequate:cap.targetAdequate===true,margin:g.grossVolume-occupied,minDensity:mass*(1+c.cover)/g.grossVolume,minReserveDensity:mass*(1+c.cover)*(1+c.reserve)/g.grossVolume};
  return {summary,annual:w.rows.map((r,i)=>({year:r.year,population:r.population,wasteRate:r.wasteRate,generated:r.annualGenerated,recycled:r.annualRecycled,compostFeed:r.annualCompostFeed,compostReject:r.annualCompostReject,netCompost:r.annualCompostRetained,landfill:r.annualLandfill,occupied:cap.rows[i].occupiedVolume,cumulative:cap.rows[i].cumulativeOccupiedVolume}))};
 };
 const a=evalPolicy(input.a),b=evalPolicy(input.b),summary={gross:g.grossVolume,a:a.summary,b:b.summary,savedMass:a.summary.totalMass-b.summary.totalMass,savedVolume:a.summary.occupied-b.summary.occupied};
 const out={kind:'openenviro-policy-comparison' as const,schemaVersion:2 as const,modelVersion:PROJECTION_MODEL,engineFingerprint:LANDFILL_ENGINE_FINGERPRINT,scope:PROJECTION_SCOPE,input,summary,annual:{a:a.annual,b:b.annual}};
 JSON.stringify(out,(_k,x:unknown)=>{if(typeof x==='number'&&!Number.isFinite(x))throw new RangeError('Non-finite projected comparison');return x;});return out;
}
export type ProjectedPolicyRecord=ReturnType<typeof calculateProjectedPolicy>;
export type AnyPolicyRecord=PolicyRecord|ProjectedPolicyRecord;
/** Strict types and decisions, tolerant arithmetic only at the established PR03 bounds. */
function match(a:unknown,b:unknown,key:string,tolerant:boolean):void{
 if(typeof b==='number'&&tolerant&&!key.endsWith('.year')){if(typeof a!=='number'||!Number.isFinite(a)||Math.abs(a-b)>Math.max(1e-8,1e-10*Math.max(Math.abs(a),Math.abs(b))))throw new RangeError(key+': numerical mismatch');return;}
 if(b===null||typeof b!=='object'){if(a!==b)throw new RangeError(key+': value or decision mismatch');return;}
 if(Array.isArray(b)){if(!Array.isArray(a)||a.length!==b.length)throw new RangeError(key+': length mismatch');b.forEach((v,i)=>match(a[i],v,key+'.'+i,tolerant));return;}
 const e=b as Record<string,unknown>,r=object(a,Object.keys(e),key);for(const k of Object.keys(e))match(r[k],e[k],key+'.'+k,tolerant);
}
function identity(r:Record<string,unknown>,kind:string){if(r.kind!==kind||r.schemaVersion!==2||r.modelVersion!==PROJECTION_MODEL||r.engineFingerprint!==LANDFILL_ENGINE_FINGERPRINT)throw new RangeError('Unsupported projected policy identity');}
export function readAnyPolicyRecord(text:string):AnyPolicyRecord{
 if(text.length>512*1024||new TextEncoder().encode(text).length>512*1024)throw new RangeError('Comparison JSON too large');
 const raw:unknown=JSON.parse(text.replace(/^\uFEFF/,''));
 if(raw&&typeof raw==='object'&&'schemaVersion' in raw&&raw.schemaVersion===1)return readPolicyRecord(text);
 const r=object(raw,['kind','schemaVersion','modelVersion','engineFingerprint','scope','input','summary','annual'],'Projected record');identity(r,'openenviro-policy-comparison');const result=calculateProjectedPolicy(r.input);match(r.input,result.input,'input',false);match(r.scope,result.scope,'scope',false);match(r.summary,result.summary,'summary',true);match(r.annual,result.annual,'annual',true);return result;
}
function canonical(v:unknown):string{if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';const r=v as Record<string,unknown>;return '{'+Object.keys(r).sort().map(k=>JSON.stringify(k)+':'+canonical(r[k])).join(',')+'}';}
function token(v:unknown){let s='';for(const b of new TextEncoder().encode(canonical(v)))s+=String.fromCharCode(b);return PROJECTION_PREFIX+btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
export function readAnyPolicyShare(hash:string):AnyPolicyRecord{
 if(hash.startsWith(POLICY_PREFIX))return readPolicyShare(hash);
 if(!hash.startsWith(PROJECTION_PREFIX)||hash.length>12000)throw new RangeError('Unsupported projected policy link');const s=hash.slice(PROJECTION_PREFIX.length);if(!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw new RangeError('Invalid projected link encoding');
 const b=atob(s.replace(/-/g,'+').replace(/_/g,'/')),r=object(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(b,c=>c.charCodeAt(0)))),['kind','schemaVersion','modelVersion','engineFingerprint','input','summary'],'Projected link');identity(r,'openenviro-policy-share');const result=calculateProjectedPolicy(r.input);match(r.input,result.input,'input',false);match(r.summary,result.summary,'summary',true);if(token(r)!==hash)throw new RangeError('Noncanonical projected link');return result;
}
export function anyPolicyShareURL(current:string,record:AnyPolicyRecord){
 if(record.schemaVersion===1)return policyShareURL(current,record);
 const verified=readAnyPolicyRecord(JSON.stringify(record));if(verified.schemaVersion!==2)throw new RangeError('Projected schema required');
 const u=new URL(current);if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw new RangeError('HTTP(S) application required');const hash=token({kind:'openenviro-policy-share',schemaVersion:2,modelVersion:PROJECTION_MODEL,engineFingerprint:LANDFILL_ENGINE_FINGERPRINT,input:verified.input,summary:record.summary});if(hash.length>12000)throw new RangeError('Projected link too large');u.search='';u.hash=hash;return u.href;
}
export function calculateAnyPolicy(input:PolicyInput|ProjectedPolicyInput):AnyPolicyRecord{return 'projection' in input?calculateProjectedPolicy(input):calculatePolicyComparison(input);}
