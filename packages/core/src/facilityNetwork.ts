/** V1 daily gross-mass routing ledger. Declared flows, not a reactor or site design. */
import { replayThermalRecord } from './thermalRecord.ts';
export const FACILITY_NETWORK_VERSION='openenviro-facility-network-v1';
export type FlowSource={kind:'SYNTHETIC'|'ASSUMPTION'|'PUBLISHED'|'MEASURED';citation:string};
export type FacilityPort={id:string;kgPerDay:number};
export type FacilityNode={id:string;kind:'source'|'facility'|'sink';externalKgPerDay:number;externalStreamId:string|null;externalSource:FlowSource|null;maxIncomingKgPerDay:number|null;capacitySource:FlowSource|null;outputs:FacilityPort[];source:FlowSource};
export type FacilityRoute={fromNode:string;fromPort:string;toNode:string;kgPerDay:number};
export type FacilityNetwork={schemaVersion:typeof FACILITY_NETWORK_VERSION;nodes:FacilityNode[];routes:FacilityRoute[]};
const maxMass=1e12;
const sorted=<T>(xs:T[],key:(x:T)=>string)=>[...xs].sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0);
const sum=(xs:Iterable<number>)=>{let n=0;for(const x of xs)n+=x;return n;};
function exact(x:unknown,keys:string[],label:string):asserts x is Record<string,unknown>{
 if(!x||typeof x!=='object'||Array.isArray(x)||![Object.prototype,null].includes(Object.getPrototypeOf(x))||Reflect.ownKeys(x).length!==keys.length||!keys.every(k=>Object.hasOwn(x,k)&&'value' in Object.getOwnPropertyDescriptor(x,k)!))throw new RangeError(label+': exact object fields required');
}
function id(x:unknown):asserts x is string{if(typeof x!=='string'||x.length>64||!/^[A-Za-z]/.test(x)||/[^A-Za-z0-9_-]/.test(x))throw new RangeError('Invalid facility/port ID');}
function mass(x:unknown):asserts x is number{if(typeof x!=='number'||!Number.isFinite(x)||x<0||x>maxMass)throw new RangeError('Invalid kg/day amount');}
function source(x:unknown):asserts x is FlowSource{
 exact(x,['kind','citation'],'source');const c=x.citation;
 if(typeof x.kind!=='string'||!['SYNTHETIC','ASSUMPTION','PUBLISHED','MEASURED'].includes(x.kind)||typeof c!=='string'||!/[^\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]/u.test(c)||c.length>2000||/[\u0000-\u001f\u007f]/u.test(c)||Array.from(c).some(s=>s.length===1&&s.charCodeAt(0)>=0xd800&&s.charCodeAt(0)<=0xdfff))throw new RangeError('Invalid source declaration');
}
function close(a:number,b:number,label:string){if(Math.abs(a-b)>1e-10*Math.max(1,Math.abs(a),Math.abs(b)))throw new RangeError(label+': mass mismatch');}
const portKey=(node:string,port:string)=>node+'/'+port;
/** Check declared source ownership, port allocation and terminal balance within numerical tolerance. */
export function validateFacilityNetwork(input:FacilityNetwork){
 exact(input,['schemaVersion','nodes','routes'],'network');
 if(input.schemaVersion!==FACILITY_NETWORK_VERSION||!Array.isArray(input.nodes)||input.nodes.length<2||input.nodes.length>128||!Array.isArray(input.routes)||input.routes.length<1||input.routes.length>512)throw new RangeError('Unsupported network version or size');
 const nodes=new Map<string,FacilityNode>(),ports=new Map<string,number>(),externalIds=new Set<string>();
 for(const node of input.nodes){
  exact(node,['id','kind','externalKgPerDay','externalStreamId','externalSource','maxIncomingKgPerDay','capacitySource','outputs','source'],'node');id(node.id);mass(node.externalKgPerDay);source(node.source);
  if(node.externalStreamId!==null){id(node.externalStreamId);if(externalIds.has(node.externalStreamId))throw new RangeError('Duplicate external stream ID');externalIds.add(node.externalStreamId);source(node.externalSource);}else if(node.externalKgPerDay!==0||node.externalSource!==null)throw new RangeError('Missing external mass provenance');
  if(node.maxIncomingKgPerDay!==null){mass(node.maxIncomingKgPerDay);source(node.capacitySource);}else if(node.capacitySource!==null)throw new RangeError('Capacity source without capacity');
  if(nodes.has(node.id)||!['source','facility','sink'].includes(node.kind)||!Array.isArray(node.outputs)||node.outputs.length>32)throw new RangeError('Duplicate/invalid node');
  if(node.kind==='sink'?(node.outputs.length!==0||node.externalKgPerDay!==0||node.externalStreamId!==null||node.externalSource!==null||node.maxIncomingKgPerDay!==null):(node.outputs.length===0||node.kind==='source'&&node.maxIncomingKgPerDay!==null))throw new RangeError('Invalid node boundary');
  nodes.set(node.id,node);
  for(const p of node.outputs){exact(p,['id','kgPerDay'],'port');id(p.id);mass(p.kgPerDay);const k=portKey(node.id,p.id);if(ports.has(k))throw new RangeError('Duplicate output port');ports.set(k,p.kgPerDay);}
 }
 const incoming=new Map<string,FacilityRoute[]>(),outgoing=new Map<string,FacilityRoute[]>(),alloc=new Map<string,FacilityRoute[]>(),seen=new Set<string>();
 for(const n of nodes.keys()){incoming.set(n,[]);outgoing.set(n,[]);}
 for(const raw of input.routes){
  exact(raw,['fromNode','fromPort','toNode','kgPerDay'],'route');id(raw.fromNode);id(raw.fromPort);id(raw.toNode);mass(raw.kgPerDay);
  const p=portKey(raw.fromNode,raw.fromPort),k=p+'/'+raw.toNode,target=nodes.get(raw.toNode);
  if(!ports.has(p)||!target||target.kind==='source'||raw.fromNode===raw.toNode||seen.has(k))throw new RangeError('Unknown, duplicate or invalid route');
  seen.add(k);const route={...raw};incoming.get(raw.toNode)!.push(route);outgoing.get(raw.fromNode)!.push(route);if(!alloc.has(p))alloc.set(p,[]);alloc.get(p)!.push(route);
 }
 for(const [p,kg] of ports){const routes=alloc.get(p);if(!routes?.length)throw new RangeError('Unrouted output: '+p);close(kg,sum(sorted(routes,r=>r.toNode).map(r=>r.kgPerDay)),p);}
 const ordered=sorted([...nodes.values()],n=>n.id);
 const degree=new Map(ordered.map(n=>[n.id,incoming.get(n.id)!.length]));
 for(const n of ordered)if(n.kind!=='source'&&!degree.get(n.id))throw new RangeError('Missing upstream route: '+n.id);
 const order:string[]=[];const remaining=new Set(nodes.keys());
 while(remaining.size){const next=ordered.find(n=>remaining.has(n.id)&&degree.get(n.id)===0);if(!next)throw new RangeError('Cycle or recirculation unsupported in V1');order.push(next.id);remaining.delete(next.id);for(const r of outgoing.get(next.id)!)degree.set(r.toNode,degree.get(r.toNode)!-1);}
 const rows=ordered.map(n=>{
  const receivedKgPerDay=sum(sorted(incoming.get(n.id)!,r=>portKey(r.fromNode,r.fromPort)).map(r=>r.kgPerDay));
  const outputKgPerDay=sum(sorted(n.outputs,p=>p.id).map(p=>p.kgPerDay));
  if(n.maxIncomingKgPerDay!==null&&receivedKgPerDay>n.maxIncomingKgPerDay+1e-10*Math.max(1,receivedKgPerDay,n.maxIncomingKgPerDay))throw new RangeError('Incoming capacity exceeded: '+n.id);
  const terminalKgPerDay=n.kind==='sink'?receivedKgPerDay:0;
  const residualKgPerDay=receivedKgPerDay+n.externalKgPerDay-outputKgPerDay-terminalKgPerDay;
  close(receivedKgPerDay+n.externalKgPerDay,outputKgPerDay+terminalKgPerDay,n.id);
  return {id:n.id,kind:n.kind,receivedKgPerDay,externalKgPerDay:n.externalKgPerDay,outputKgPerDay,terminalKgPerDay,residualKgPerDay};
 });
 const externalKgPerDay=sum(rows.map(n=>n.externalKgPerDay)),terminalKgPerDay=sum(rows.map(n=>n.terminalKgPerDay));close(externalKgPerDay,terminalKgPerDay,'network');
 return {schemaVersion:FACILITY_NETWORK_VERSION,scope:'DECLARED_DAILY_GROSS_MASS_SCREENING' as const,order,nodes:rows,externalKgPerDay,terminalKgPerDay,residualKgPerDay:externalKgPerDay-terminalKgPerDay};
}
/** Derive a detached facility alternative only from a replayed thermal record. Bypass remains outside the reactor. */
export function makeThermalFacilityNetwork(recordText:string,destinations:Record<string,string>){
 const replay=replayThermalRecord(recordText),record=replay.record;
 const result=record.result as {throughput:{requestedWetKgPerDay:number;capacityWetKgPerDay:number;processedWetKgPerDay:number;bypassWetKgPerDay:number;agentKgPerDay:number};products:Record<string,{massKgPerDay:number}>};
 const t=result.throughput,products=sorted(Object.keys(result.products),p=>p);
 exact(destinations,['bypass',...products],'terminal destinations');
 for(const value of Object.values(destinations)){id(value);if(value==='feed'||value==='thermal')throw new RangeError('Reserved thermal node ID');}
 const terminalSource:FlowSource={kind:'ASSUMPTION',citation:'Explicit terminal selected by caller; destination suitability is not verified.'};
 const feedSource=record.input.feed.source;
 const additionSource=record.operation==='gasification'&&'agent' in record.input?record.input.agent.source:null;
 const nodes:FacilityNode[]=[{id:'feed',kind:'source',externalKgPerDay:t.requestedWetKgPerDay,externalStreamId:'thermal-feed',externalSource:feedSource,maxIncomingKgPerDay:null,capacitySource:null,outputs:[{id:'processed',kgPerDay:t.processedWetKgPerDay},{id:'bypass',kgPerDay:t.bypassWetKgPerDay}],source:feedSource},{id:'thermal',kind:'facility',externalKgPerDay:t.agentKgPerDay,externalStreamId:additionSource===null?null:'thermal-agent',externalSource:additionSource,maxIncomingKgPerDay:t.capacityWetKgPerDay,capacitySource:record.input.operation.source,outputs:products.map(p=>({id:p,kgPerDay:result.products[p].massKgPerDay})),source:record.input.yieldSource}];
 const routes:FacilityRoute[]=[{fromNode:'feed',fromPort:'processed',toNode:'thermal',kgPerDay:t.processedWetKgPerDay},{fromNode:'feed',fromPort:'bypass',toNode:destinations.bypass,kgPerDay:t.bypassWetKgPerDay},...products.map(p=>({fromNode:'thermal',fromPort:p,toNode:destinations[p],kgPerDay:result.products[p].massKgPerDay}))];
 for(const terminal of sorted([...new Set(Object.values(destinations))],p=>p))nodes.push({id:terminal,kind:'sink',externalKgPerDay:0,externalStreamId:null,externalSource:null,maxIncomingKgPerDay:null,capacitySource:null,outputs:[],source:terminalSource});
 const network:FacilityNetwork={schemaVersion:FACILITY_NETWORK_VERSION,nodes,routes};
 return {operation:record.operation,modelFingerprint:record.modelFingerprint,network,ledger:validateFacilityNetwork(network),authenticity:'NOT_ESTABLISHED' as const};
}
