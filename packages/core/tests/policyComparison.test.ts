import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calculatePolicyComparison as calc,examplePolicyInput as example,parsePolicyInput,policyShare,readPolicyShare,readPolicyRecord,policyShareURL,POLICY_PREFIX} from '../src/policyComparison.ts';
import {LANDFILL_ENGINE_FINGERPRINT} from '../src/landfillEngineIdentity.ts';
const near=(x:number,y:number)=>assert.ok(Math.abs(x-y)<=Math.max(1e-8,1e-10*Math.max(Math.abs(x),Math.abs(y))),`${x} != ${y}`);
const base=()=>calc(example());
const change=(fn:(i:ReturnType<typeof example>)=>void)=>{const i=example();fn(i);return calc(i)};
test('PR03 classroom A/B reproduces independent daily and five-year arithmetic',()=>{const s=base().summary;near(s.a.landfill,57.6);near(s.b.landfill,35.28);near(s.a.totalMass,105120);near(s.b.totalMass,64386);near(s.savedMass,40734);});
test('PR03 common geometry uses integrated truncated rectangular mound',()=>near(base().summary.gross,121333.33333333333));
test('PR03 common density and cover give actual volumes and opposite decisions',()=>{const s=base().summary;near(s.a.occupied,157680);near(s.b.occupied,96579);near(s.savedVolume,61101);assert.equal(s.a.adequate,false);assert.equal(s.b.adequate,true);});
test('PR03 reserve target is a separate decision',()=>{const s=change(i=>{i.common.reserve=.4}).summary;assert.equal(s.b.adequate,true);assert.equal(s.b.reserveAdequate,false);near(s.b.target,s.b.occupied*1.4);});
test('PR03 density reduction changes B decision without changing mass',()=>{const s=change(i=>{i.common.density=.6}).summary;assert.equal(s.b.adequate,false);near(s.savedMass,40734);near(s.b.occupied,128772);});
test('PR03 density threshold derives from fixed geometry and occupied volume',()=>{const s=base().summary;near(s.b.minDensity,.6367846153846154);near(s.b.minReserveDensity,s.b.minDensity*1.2);assert.equal(change(i=>{i.common.density=s.b.minDensity*.999}).summary.b.adequate,false);assert.equal(change(i=>{i.common.density=s.b.minDensity*1.001}).summary.b.adequate,true);});
test('PR03 mass difference changes sign with 100 percent compost reject',()=>{const s=change(i=>{i.b.reject=1}).summary;near(s.b.landfill,72);near(s.savedMass,-26280);});
test('PR03 swapping policies reverses only signed differences',()=>{const s=base().summary,r=change(i=>{[i.a,i.b]=[i.b,i.a]}).summary;assert.deepEqual(r.a,s.b);assert.deepEqual(r.b,s.a);near(r.savedMass,-s.savedMass);near(r.savedVolume,-s.savedVolume);});
test('PR03 equal policy gives exact zero differences',()=>{const s=change(i=>{i.b={...i.a}}).summary;assert.equal(s.savedMass,0);assert.equal(s.savedVolume,0);});
test('PR03 full diversion has zero landfill and valid zero threshold',()=>{const s=change(i=>{i.b.recycling=1}).summary.b;assert.equal(s.totalMass,0);assert.equal(s.minDensity,0);assert.equal(s.reserveAdequate,true);});
test('PR03 zero generation has no invented mass',()=>{const s=change(i=>{i.common.population=0}).summary;assert.equal(s.savedMass,0);assert.equal(s.a.occupied,0);assert.equal(s.b.adequate,true);});
test('PR03 all years conserve terminal mass and compost rejects',()=>{const r=base();for(const rows of [r.annual.a,r.annual.b])for(const a of rows){near(a.generated,a.recycled+a.netCompost+a.landfill);near(a.compostFeed,a.netCompost+a.compostReject);} });
test('PR03 annual rows use explicit nominal years and reconcile',()=>{const r=base();for(const g of ['a','b'] as const){assert.deepEqual(r.annual[g].map(x=>x.year),[2026,2027,2028,2029,2030]);near(r.annual[g].at(-1)!.cumulative,r.summary[g].occupied);near(r.annual[g].reduce((s,x)=>s+x.landfill,0),r.summary[g].totalMass);} });
test('PR03 100-year cap stays bounded',()=>{const r=change(i=>{i.common.years=100});assert.equal(r.annual.a.length,100);assert.equal(r.annual.b.at(-1)!.year,2125);});
test('PR03 inputs are copied and not mutated',()=>{const input=example(),record=calc(input);input.b.reject=1;assert.equal(record.input.b.reject,.15);assert.equal(example().b.reject,.15);});
test('PR03 no unknown or inherited parameter allowed',()=>{assert.throws(()=>parsePolicyInput({...example(),extra:1}));assert.throws(()=>parsePolicyInput({...example(),a:Object.create(example().a)}));});
for(const [label,fn] of Object.entries({fractionalPopulation:(i:ReturnType<typeof example>)=>{i.common.population=10.5},fractionalYears:(i:ReturnType<typeof example>)=>{i.common.years=2.5},tooManyYears:(i:ReturnType<typeof example>)=>{i.common.years=101},zeroDensity:(i:ReturnType<typeof example>)=>{i.common.density=0},negativeRate:(i:ReturnType<typeof example>)=>{i.common.rate=-1},infiniteWidth:(i:ReturnType<typeof example>)=>{i.common.width=Infinity},impossibleGeometry:(i:ReturnType<typeof example>)=>{i.common.height=100},negativeSlope:(i:ReturnType<typeof example>)=>{i.common.slope=-1},invalidRecycling:(i:ReturnType<typeof example>)=>{i.a.recycling=1.01},invalidReject:(i:ReturnType<typeof example>)=>{i.b.reject=-.01},nanCover:(i:ReturnType<typeof example>)=>{i.common.cover=NaN}}))test('PR03 rejects '+label,()=>assert.throws(()=>change(fn)));
test('PR03 source identity and explicit climate scope',()=>{const r=base();assert.equal(r.engineFingerprint,LANDFILL_ENGINE_FINGERPRINT);assert.match(r.scope,/No gas, life-cycle climate ranking/);});
test('PR03 exact JSON roundtrip and BOM',()=>{const r=base();assert.deepEqual(readPolicyRecord(JSON.stringify(r)),r);assert.deepEqual(readPolicyRecord('\uFEFF'+JSON.stringify(r)),r);});
test('PR03 JSON numeric tolerance only for recomputed outputs',()=>{const r=base(),c=structuredClone(r);c.summary.a.occupied+=1e-7;assert.deepEqual(readPolicyRecord(JSON.stringify(c)),r);});
for(const [label,fn] of Object.entries({decision:(r:ReturnType<typeof base>)=>{r.summary.b.adequate=false},reserve:(r:ReturnType<typeof base>)=>{r.summary.b.reserveAdequate=false},mass:(r:ReturnType<typeof base>)=>{r.summary.savedMass+=1},annual:(r:ReturnType<typeof base>)=>{r.annual.a[0].landfill+=1},year:(r:ReturnType<typeof base>)=>{r.annual.a[0].year+=.000000001},rowCount:(r:ReturnType<typeof base>)=>{r.annual.a.pop()},scope:(r:ReturnType<typeof base>)=>{Object.assign(r,{scope:'Certified design'})},fingerprint:(r:ReturnType<typeof base>)=>{Object.assign(r,{engineFingerprint:'bad'})},schema:(r:ReturnType<typeof base>)=>{Object.assign(r,{schemaVersion:2})},input:(r:ReturnType<typeof base>)=>{r.input.b.reject=1}}))test('PR03 rejects modified JSON '+label,()=>{const r=base();fn(r);assert.throws(()=>readPolicyRecord(JSON.stringify(r)));});
test('PR03 bounded JSON rejects excess bytes',()=>assert.throws(()=>readPolicyRecord(' '.repeat(512*1024+1))));
test('PR03 canonical link reconstructs complete record',()=>{const r=base(),hash=policyShare(r);assert.ok(hash.startsWith(POLICY_PREFIX));assert.deepEqual(readPolicyShare(hash),r);assert.equal(policyShare(readPolicyShare(hash)),hash);});
test('PR03 share excludes existing query and fragment',()=>{const u=new URL(policyShareURL('https://example.org/openenviro/?q=private#old',base()));assert.equal(u.search,'');assert.equal(u.pathname,'/openenviro/');assert.deepEqual(readPolicyShare(u.hash),base());});
test('PR03 malformed and oversized fragments fail',()=>{for(const h of ['#wrong',POLICY_PREFIX+'*',POLICY_PREFIX+'a',POLICY_PREFIX+'x'.repeat(12001)])assert.throws(()=>readPolicyShare(h));});
test('PR03 rejects noncanonical encoding and changed summary decision',()=>{const hash=policyShare(base()),p=JSON.parse(atob(hash.slice(POLICY_PREFIX.length).replace(/-/g,'+').replace(/_/g,'/')));p.summary.b.adequate=false;const enc=POLICY_PREFIX+btoa(JSON.stringify(p)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');assert.throws(()=>readPolicyShare(enc));assert.throws(()=>readPolicyShare(hash+'='));});
test('PR03 refuses unsupported sharing origin',()=>assert.throws(()=>policyShareURL('file:///tmp/index.html',base())));

// These tests exercise the actual acceptance helper with a controlled DOM/Window
// fixture, not a real browser. In particular a new document alone is insufficient.
import {runInNewContext} from 'node:vm';
import {waitForOfflinePolicyReplay} from '../../../tools/policy_comparison_browser_checks.mjs';
type ReloadFrame={old?:boolean;loading?:boolean;online?:boolean;wrongHash?:boolean;mounted?:boolean;panel?:boolean;replayed?:boolean;hidden?:boolean;invalid?:boolean};
function reloadFixture(frames:ReloadFrame[]){
 const hash=policyShare(base()),calls:string[]=[],polls:string[]=[];let at=0;
 const snapshot=base().summary;
 const element=(key:string,value:unknown)=>({dataset:{[key]:String(value)}});
 const data=(g:'a'|'b')=>({querySelector:(selector:string)=>({
  '[data-oe-policy-daily]':element('oePolicyDaily',snapshot[g].landfill),
  '[data-oe-policy-mass]':element('oePolicyMass',snapshot[g].totalMass),
  '[data-oe-policy-occupied]':element('oePolicyOccupied',snapshot[g].occupied),
  '[data-oe-policy-adequate]':element('oePolicyAdequate',snapshot[g].adequate),
  '[data-oe-policy-reserve]':element('oePolicyReserve',snapshot[g].reserveAdequate)
 } as Record<string,unknown>)[selector]});
 const current=()=>frames[Math.min(at,frames.length-1)];
 const cdp={eval:async(code:string)=>{
  const f=current(),rects=()=>f.hidden?[]:[{}],panel={getClientRects:rects,dataset:{oePolicyStatus:f.invalid?'LINK_INVALID':'READY'},querySelectorAll:()=>[{disabled:!!f.invalid}],querySelector:(selector:string)=>({
    '[data-oe-policy-replayed]':f.replayed?{}:null,
    '[data-oe-policy-saved-mass]':element('oePolicySavedMass',snapshot.savedMass),
    '[data-oe-policy-saved-volume]':element('oePolicySavedVolume',snapshot.savedVolume),
    '[data-oe-policy-gross]':element('oePolicyGross',snapshot.gross),
    '[data-oe-policy-case="a"]':data('a'),'[data-oe-policy-case="b"]':data('b')
   } as Record<string,unknown>)[selector]??null};
  const document={readyState:f.loading?'loading':'complete',querySelector:(s:string)=>s==='#oe-language-select'&&f.mounted?{tagName:'SELECT'}:s==='.oe-policy'&&f.panel?panel:null,getElementById:(s:string)=>s==='oe-policy-comparison'&&f.mounted?{getClientRects:rects}:null};
  return runInNewContext(code,{window:f.old?{__oePr03Reload:1}:{},navigator:{onLine:!!f.online},location:{hash:f.wrongHash?'#other':hash},document});
 }};
 const until=async(fn:()=>Promise<unknown>,label:string)=>{polls.push(label);for(let i=0;i<frames.length+2;i++){const v=await fn();if(v)return v;if(at<frames.length-1)at++;}throw Error('Timed out: '+label);};
 const language=async(lang:string)=>{const f=current();assert.ok(f.mounted&&f.panel&&f.replayed&&!f.hidden&&!f.invalid&&!f.old&&!f.online&&!f.wrongHash&&!f.loading,'language event before actual replay readiness');assert.equal(lang,'en');calls.push('language');};
 const viewport=async(width:number)=>{assert.equal(width,1280);calls.push('viewport');};
 return {cdp,until,hash,language,viewport,calls,polls,frame:()=>at};
}
const completeFrame:ReloadFrame={mounted:true,panel:true,replayed:true};
test('PR03 FIX2 waits for old window, empty new document, language control and lazy replay in order',async()=>{
 const f=reloadFixture([{...completeFrame,old:true},{loading:true},{},{mounted:true},{mounted:true,panel:true},{...completeFrame,hidden:true},completeFrame]);
 const v=await waitForOfflinePolicyReplay(f);assert.equal(f.frame(),6);assert.deepEqual(f.calls,['language','viewport']);assert.equal(v.status,'READY');assert.equal(v.replayed,true);near(v.mass,40734);assert.equal(v.a.adequate,'false');assert.equal(v.b.adequate,'true');
});
test('PR03 FIX2 old document cannot qualify even with an intact comparison',async()=>{
 const f=reloadFixture([{...completeFrame,old:true}]);await assert.rejects(waitForOfflinePolicyReplay(f),/new offline document/);assert.deepEqual(f.calls,[]);
});
test('PR03 FIX2 empty new document cannot send a language event',async()=>{
 const f=reloadFixture([{}]);await assert.rejects(waitForOfflinePolicyReplay(f),/mounted language selector/);assert.deepEqual(f.calls,[]);
});
test('PR03 FIX2 lazy loading or invalid/non-replayed comparison cannot pass acceptance',async()=>{
 for(const frame of [{mounted:true},{mounted:true,panel:true},{...completeFrame,invalid:true},{...completeFrame,hidden:true}]){const f=reloadFixture([frame]);await assert.rejects(waitForOfflinePolicyReplay(f),/incoming comparison recomputed/);assert.deepEqual(f.calls,[]);}
});
test('PR03 FIX2 rejects online or unrelated new documents',async()=>{
 for(const frame of [{...completeFrame,online:true},{...completeFrame,wrongHash:true}]){const f=reloadFixture([frame]);await assert.rejects(waitForOfflinePolicyReplay(f),/new offline document/);assert.deepEqual(f.calls,[]);}
});
