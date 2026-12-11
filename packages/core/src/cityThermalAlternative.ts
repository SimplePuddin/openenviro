/** Shared read-only design-day adapter. The Node and offline browser callers
 * provide SHA-256 implementations; neither may supply external project data implicitly. */
import {parseProjectDocument,type ProjectDocument} from './projectSchema.ts';
import {replayProjectDocument} from './projectReplay.ts';
import {makeThermalFacilityNetwork,validateFacilityNetwork} from './facilityNetwork.ts';
export type TerminalDisposition='DISPOSAL'|'OTHER_BOUNDARY'|'UNRESOLVED';
export type CityThermalRequest={project:unknown;alternative:null|{recordText:string;destinations:Record<string,string>;residualDestination:string;terminalDispositions:{id:string;disposition:TerminalDisposition}[]}};
export type CityThermalHashes={project:(doc:ProjectDocument)=>string|Promise<string>;text:(text:string)=>string|Promise<string>};
function fail(code:string,message:string,path:string):never{throw Object.assign(new RangeError(message),{code,path});}
const reserved=new Set(['feed','thermal','city-residual']);
function checkId(value:unknown):asserts value is string{if(typeof value!=='string'||value.length>64||!/^[A-Za-z]/.test(value)||/[^A-Za-z0-9_-]/.test(value)||reserved.has(value))fail('INVALID_TERMINAL','Invalid or reserved terminal ID.','/alternative');}
export async function calculateCityThermalAlternative(a:CityThermalRequest, hashes:CityThermalHashes){
 const doc=parseProjectDocument(a.project),replay=replayProjectDocument(doc);
 if(replay.status!=='READY'||!replay.scenario||!replay.annual)return {status:replay.status==='READY'?'INVALID' as const:replay.status,issues:replay.issues.map(i=>({...i,message:'Complete or repair this shared-city input before comparing alternatives.'}))};
 const year=replay.scenario.designYear,p=replay.scenario.projection,row=replay.annual[year-p.startYear];
 const basis={projectId:doc.id,projectRevision:doc.revision,projectSha256:await hashes.project(doc),projectModelFingerprint:doc.model.fingerprint,designYear:year,representedDays:p.daysInYear};
 const baseline={generatedKgPerDay:row.dailyGenerated*1000,recycledKgPerDay:row.dailyRecycled*1000,compostRetainedKgPerDay:row.dailyCompostRetained*1000,landfillKgPerDay:row.dailyLandfill*1000};
 if(Object.values(baseline).some(v=>!Number.isFinite(v)||v<0||v>1e12))fail('MODEL_DOMAIN','Design-day kg/day exceeds the supported routing domain.','/project');
 if(a.alternative===null)return {values:{basis,baseline,alternative:null}};
 const alt=a.alternative;
 checkId(alt.residualDestination);for(const id of Object.values(alt.destinations))checkId(id);
 const detached=makeThermalFacilityNetwork(alt.recordText,alt.destinations);
 const network=detached.network;
 const feed=network.nodes.find(node=>node.id==='feed')!;
 const thermal=network.nodes.find(node=>node.id==='thermal')!;
 const requested=feed.externalKgPerDay,processed=feed.outputs.find(p=>p.id==='processed')!.kgPerDay,bypass=feed.outputs.find(p=>p.id==='bypass')!.kgPerDay;
 // Strict upper bound: a replayed detached study cannot consume more city residual than exists.
 if(requested>baseline.landfillKgPerDay)fail('CITY_RESIDUAL_EXCEEDED','Requested wet feed exceeds the replayed city design-day final landfill mass.','/alternative/recordText');
 const unallocated=baseline.landfillKgPerDay-requested,thermalFeedDeclaration=feed.externalSource;
 const citySource={kind:'ASSUMPTION' as const,citation:`Computed shared-city V1 final landfill mass; project ${doc.id}, revision ${doc.revision}, design year ${year}; ${basis.projectSha256}. Declared projection, not measured.`};
 feed.id='city-residual';feed.externalStreamId='city-residual';feed.externalKgPerDay=baseline.landfillKgPerDay;feed.externalSource=citySource;feed.source=citySource;feed.outputs.push({id:'unallocated',kgPerDay:unallocated});
 for(const route of network.routes)if(route.fromNode==='feed')route.fromNode='city-residual';
 if(!network.nodes.some(node=>node.id===alt.residualDestination))network.nodes.push({id:alt.residualDestination,kind:'sink',externalKgPerDay:0,externalStreamId:null,externalSource:null,maxIncomingKgPerDay:null,capacitySource:null,outputs:[],source:{kind:'ASSUMPTION',citation:'Explicit terminal for unallocated city residual selected by caller; destination suitability is not verified.'}});
 network.routes.push({fromNode:'city-residual',fromPort:'unallocated',toNode:alt.residualDestination,kgPerDay:unallocated});
 const ledger=validateFacilityNetwork(network),sinks=ledger.nodes.filter(n=>n.kind==='sink');
 const classifications=new Map<string,TerminalDisposition>();
 for(const row of alt.terminalDispositions){checkId(row.id);if(!['DISPOSAL','OTHER_BOUNDARY','UNRESOLVED'].includes(row.disposition))fail('INVALID_TERMINAL','Invalid disposition.','/alternative/terminalDispositions');if(classifications.has(row.id))fail('DUPLICATE_TERMINAL','Each terminal needs exactly one disposition.','/alternative/terminalDispositions');classifications.set(row.id,row.disposition);}
 if(classifications.size!==sinks.length||sinks.some(s=>!classifications.has(s.id)))fail('TERMINAL_DISPOSITION_MISMATCH','Classify every actual terminal, including zero-flow terminals, exactly once.','/alternative/terminalDispositions');
 const terminals=sinks.map(s=>({id:s.id,disposition:classifications.get(s.id)!,kgPerDay:s.terminalKgPerDay}));
 const total=(kind:TerminalDisposition)=>terminals.filter(t=>t.disposition===kind).reduce((v,t)=>v+t.kgPerDay,0);
 const disposal=total('DISPOSAL'),other=total('OTHER_BOUNDARY'),unresolved=total('UNRESOLVED');
 return {values:{basis,baseline,alternative:{operation:detached.operation,thermalModelFingerprint:detached.modelFingerprint,thermalRecordSha256:await hashes.text(alt.recordText),thermalFeedDeclaration,requestedKgPerDay:requested,processedKgPerDay:processed,bypassKgPerDay:bypass,unallocatedKgPerDay:unallocated,externalAgentKgPerDay:thermal.externalKgPerDay,declaredDisposalKgPerDay:disposal,otherBoundaryKgPerDay:other,unresolvedKgPerDay:unresolved,baselineMinusDeclaredDisposalKgPerDay:unresolved>0?null:baseline.landfillKgPerDay-disposal,terminalDispositions:terminals,network,ledger,authenticity:'NOT_ESTABLISHED' as const}}};
}
