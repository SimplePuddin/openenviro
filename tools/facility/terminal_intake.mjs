/** OE-210: exact-project terminal intake alternative. No transformation or writeback. */
import {open,lstat,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {previewConnected} from './connected_material.mjs';
import {decodePlan,ownMaterialBytes} from '../studios/material-routing.mjs';
import {projectSha256} from '../../packages/core/src/projectArchiveFormat.ts';

const SCHEMA='openenviro-terminal-intake-plan-v1',SCOPE='PROJECT_BOUND_TERMINAL_INTAKE_ALTERNATIVE';
const LIMIT=512*1024,MAX_MASS=1e9,PPM=1000000;
const FIELDS=['wetMass','waterMass','dryMass','uncharacterizedDryMass','biodegradableDryMass','remainingDryMass'];
const ELEMENTS=['C','H','O','N','S','P'];
const KINDS=['AD','COMPOST','THERMAL','LANDFILL','OTHER','UNRESOLVED'];
const need=(ok,message)=>{if(!ok)throw new RangeError(message);};
function exact(o,keys,label){need(o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)),'Unexpected fields: '+label);return o;}
function rows(o,min,max,label){need(Array.isArray(o)&&o.length>=min&&o.length<=max,'Invalid row count: '+label);return o;}
function id(x){need(typeof x==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(x)&&!/[\r\n]/.test(x),'Invalid destination ID');return x;}
function text(x){need(typeof x==='string'&&/[^\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]/u.test(x)&&[...x].length<=512&&!/[\x00-\x1f\x7f]/.test(x)&&![...x].some(c=>c.length===1&&c.charCodeAt(0)>=0xd800&&c.charCodeAt(0)<=0xdfff),'Explicit declaration required');return x;}
function mass(x,max=MAX_MASS){need(typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=max,'Invalid intake mass');return x===0?0:x;}
function zero(){return {...Object.fromEntries(FIELDS.map(k=>[k,0])),elementMasses:Object.fromEntries(ELEMENTS.map(k=>[k,0]))};}
function add(a,b,max=MAX_MASS){for(const k of FIELDS)a[k]=mass(a[k]+b[k],max);for(const k of ELEMENTS)a.elementMasses[k]=mass(a.elementMasses[k]+b.elementMasses[k],max);return a;}
function sum(values,max=MAX_MASS){return values.reduce((a,b)=>add(a,b,max),zero());}
function product(x,f,max){const y=mass(mass(x)*f,max);need(x===0||f===0||y>0,'Positive intake mass lost to underflow');return y;}
function scale(v,f,max=MAX_MASS){return {...Object.fromEntries(FIELDS.map(k=>[k,product(v[k],f,max)])),elementMasses:Object.fromEntries(ELEMENTS.map(k=>[k,product(v.elementMasses[k],f,max)]))};}
function close(a,b){need(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(1e-7,1e-10*Math.max(Math.abs(a),Math.abs(b))),'Terminal intake conservation mismatch');}
function same(a,b){for(const k of FIELDS)close(a[k],b[k]);for(const k of ELEMENTS)close(a.elementMasses[k],b.elementMasses[k]);}
function balance(v){close(v.wetMass,v.waterMass+v.dryMass);close(v.dryMass,v.uncharacterizedDryMass+ELEMENTS.reduce((s,k)=>s+v.elementMasses[k],0));close(v.dryMass,v.biodegradableDryMass+v.remainingDryMass);return v;}
function ownInputs(archive,routing,connected){return [ownMaterialBytes(archive,1048576),ownMaterialBytes(routing,LIMIT),ownMaterialBytes(connected,LIMIT)];}
function basis(r){return {...r.projectBasis,routingPlanSha256:r.basis.routingPlanSha256,connectedPlanSha256:r.connectedPlanSha256,mrfProjectFingerprint:r.basis.mrfProjectFingerprint};}
function terminals(r){return r.links.flatMap((l,i)=>l.target.kind==='FACILITY'?[]:[{linkIndex:i,origin:l.origin,previousTarget:l.target,vector:l.vector,components:l.components}]);}
function declarations(r){return {basis:basis(r),source:r.source,components:r.components,terminals:terminals(r)};}

export async function inspectIntake(archive,routing,connected){
 const r=await previewConnected(...ownInputs(archive,routing,connected));const d=declarations(r);
 return {status:'PLAN_REQUIRED',scope:SCOPE,...d,planTemplate:{schema:SCHEMA,basis:d.basis,annualization:'DESIGN_DAY_ONLY',repeatAssumption:null,destinations:[],allocations:d.terminals.map(t=>({linkIndex:t.linkIndex,shares:[]}))}};
}

export async function previewIntake(archive,routing,connected,planBytes){
 // All four caller buffers are snapshotted before the first await.
 const inputs=ownInputs(archive,routing,connected),raw=ownMaterialBytes(planBytes,LIMIT);
 const p=exact(decodePlan(raw),['schema','basis','annualization','repeatAssumption','destinations','allocations'],'intake plan');
 const r=await previewConnected(...inputs),b=basis(r),ts=terminals(r);
 need(p.schema===SCHEMA,'Unsupported terminal intake schema');exact(p.basis,Object.keys(b),'basis');
 need(Object.keys(b).every(k=>p.basis[k]===b[k]),'Stale or mismatched terminal intake basis');
 need(Number.isInteger(b.representedDays)&&b.representedDays>=1&&b.representedDays<=366&&b.unit==='t/day','Unsupported design-year basis');
 const repeat=p.annualization==='REPEAT_DESIGN_DAY';
 need(repeat||p.annualization==='DESIGN_DAY_ONLY','Explicit annualization required');
 if(repeat)text(p.repeatAssumption);else need(p.repeatAssumption===null,'Daily-only plan cannot declare a repeat assumption');
 const empty=()=>r.components.map(c=>({id:c.id,...zero()}));const destinations=new Map(),used=new Set();
 for(const value of rows(p.destinations,1,16,'destinations')){
  const d=exact(value,['id','kind','capacityWetTonnesPerDay','provenance'],'destination');id(d.id);
  need(!destinations.has(d.id)&&KINDS.includes(d.kind),'Duplicate or invalid intake destination');
  if(d.capacityWetTonnesPerDay!==null)mass(d.capacityWetTonnesPerDay);
  need(!['OTHER','UNRESOLVED'].includes(d.kind)||d.capacityWetTonnesPerDay===null,'Unresolved/other boundary cannot assert facility capacity');
  exact(d.provenance,['kind','citation'],'provenance');need(['SYNTHETIC','ASSUMPTION','MEASURED','PUBLISHED'].includes(d.provenance.kind),'Invalid declared provenance');text(d.provenance.citation);
  destinations.set(d.id,{...d,components:empty()});
 }
 const sourceByIndex=new Map(ts.map(t=>[t.linkIndex,t])),seen=new Set(),allocations=[];
 for(const row of rows(p.allocations,ts.length,ts.length,'terminal allocations')){
  exact(row,['linkIndex','shares'],'allocation');need(Number.isSafeInteger(row.linkIndex)&&sourceByIndex.has(row.linkIndex)&&!seen.has(row.linkIndex),'Unknown, internal or duplicate terminal link');seen.add(row.linkIndex);
  const t=sourceByIndex.get(row.linkIndex),ids=new Set(),allocated=zero();let ppm=0;
  const shares=[];
  for(const share of rows(row.shares,1,destinations.size,'shares')){
   exact(share,['destinationId','partsPerMillion'],'share');const d=destinations.get(share.destinationId),parts=share.partsPerMillion;
   need(d&&!ids.has(share.destinationId)&&Number.isSafeInteger(parts)&&parts>0&&parts<=PPM,'Invalid or duplicate terminal share');ids.add(share.destinationId);used.add(share.destinationId);ppm+=parts;
   const partsByComponent=t.components.map((c,i)=>{need(c.id===d.components[i].id,'Component order changed');const v=balance(scale(c,parts/PPM));add(d.components[i],v);return v;});
   const vector=balance(sum(partsByComponent));add(allocated,vector);shares.push({destinationId:d.id,partsPerMillion:parts,vector});
  }
  need(ppm===PPM,'Every terminal must allocate exactly 1000000 parts per million');same(allocated,t.vector);
  allocations.push({linkIndex:t.linkIndex,origin:t.origin,previousTarget:t.previousTarget,shares});
 }
 need(seen.size===ts.length&&used.size===destinations.size,'Each terminal and destination must participate');
 const scaleYear=v=>scale(v,b.representedDays,MAX_MASS*366),byComponent=empty();
 const destinationRows=[...destinations.values()].map(d=>{
  const daily=balance(sum(d.components));const cap=d.capacityWetTonnesPerDay;
  need(cap===null||daily.wetMass<=cap,'Declared wet intake capacity exceeded: '+d.id);
  d.components.forEach((c,i)=>{balance(c);add(byComponent[i],c);});
  const capacityStatus=cap===null?'NOT_DECLARED':'WITHIN_DECLARED_DAILY_LIMIT';
  return {...d,daily,capacityStatus,annual:repeat?balance(scaleYear(daily)):null};
 });
 for(const [i,c] of byComponent.entries())same(c,r.closure.terminalComponents[i]);
 const daily=balance(sum(destinationRows.map(d=>d.daily)));same(daily,r.closure.terminal);same(daily,r.source.vector);
 const outside=mass(r.source.outsideSelectionWetMass);
 const annual=repeat?{unit:'t/represented-design-year',year:b.designYear,days:b.representedDays,assumption:p.repeatAssumption,selected:balance(scaleYear(daily)),outsideSelectionWetMass:product(outside,b.representedDays,MAX_MASS*366)}:null;
 if(annual)same(annual.selected,balance(sum(destinationRows.map(d=>d.annual),MAX_MASS*366)));
 return {status:'PREVIEW',scope:SCOPE,schema:'openenviro-terminal-intake-report-v1',basis:b,intakePlanSha256:await projectSha256(raw),components:r.components,source:r.source,allocations,destinations:destinationRows,closure:{status:'BALANCED_WITHIN_TOLERANCE',unit:'t/day',selected:daily,byComponent,outsideSelectionWetMass:outside,availableSourceWetMass:mass(daily.wetMass+outside)},annual,application:'NOT_APPLIED',authenticity:'NOT_ESTABLISHED',limitations:['ALTERNATIVE_TERMINAL_INTAKE_ONLY','NO_AD_COMPOST_THERMAL_OR_LANDFILL_PROCESS_CALCULATION','NO_PRODUCT_RECOVERY_OR_AVOIDED_DISPOSAL_CREDIT','NO_CAPACITY_OR_SOURCE_AUTHENTICATION','OUTSIDE_SELECTION_NOT_ALLOCATED','NO_CROSS_YEAR_PROJECTION','SEPARATE_REPORTS_ARE_ALTERNATIVES_NOT_ADDITIVE']};
}

async function inputFile(path,max){const s=await lstat(path);need(s.isFile()&&!s.isSymbolicLink()&&s.size<=max,'Invalid input file or size');const f=await open(path,'r');try{const b=Buffer.alloc(max+1);let n=0;while(n<b.length){const {bytesRead}=await f.read(b,n,b.length-n,null);if(!bytesRead)break;n+=bytesRead;}need(n<=max,'Input grew beyond size limit');return b.subarray(0,n);}finally{await f.close();}}
async function main(){const [cmd,a,r,c,...args]=process.argv.slice(2);need(['inspect','preview'].includes(cmd)&&a&&r&&c,'Usage: terminal_intake.mjs inspect ARCHIVE ROUTING CONNECTED [--out FILE] | preview ARCHIVE ROUTING CONNECTED INTAKE [--out FILE]');let plan;if(cmd==='preview'){need(args.length&&args[0]!=='--out','Intake plan required');plan=await inputFile(args.shift(),LIMIT);}need(args.length===0||(args.length===2&&args[0]==='--out'),'Unexpected CLI arguments');const inputs=[await inputFile(a,1048576),await inputFile(r,LIMIT),await inputFile(c,LIMIT)];const report=cmd==='preview'?await previewIntake(...inputs,plan):await inspectIntake(...inputs);const data=Buffer.from(JSON.stringify(report)+'\n');need(data.length<=4*1024*1024,'Report size limit');if(args.length)await writeFile(args[1],data,{flag:'wx'});else process.stdout.write(data);}
if(resolve(process.argv[1]??'')===fileURLToPath(import.meta.url))try{await main();}catch(error){console.error('TERMINAL INTAKE STOP:',error.message);process.exitCode=1;}
