import {createTransportProject,replayTransportProject,TRANSPORT_LOAD_STREAMS} from '../../packages/core/src/transportProject.ts';
import {canonicalFleetAssumptions} from '../../packages/core/src/operationsProject.ts';
import {editProjectDocument,projectDocumentFromDraft} from '../../packages/core/src/projectDocument.ts';
import {blankProjectDraft} from '../../packages/core/src/projectStarter.ts';
import {operationsExample,operationsBenchmark,operationsVectors} from './operations_vectors.mjs';
export function defaultTransportRoutes(){
 const a=canonicalFleetAssumptions('synthetic');
 return Object.fromEntries(['hcs','scs','transfer'].map(mode=>[mode,{input:{...a[mode],dailyWaste:12,haulOneWayKm:20},load:{kind:'manual'}}]));
}
export function transportExample(profile='medium',operations=operationsExample(profile)){
 return createTransportProject(operations,defaultTransportRoutes(),Object.fromEntries(['hcs','scs','transfer'].map(mode=>[mode,{status:'SYNTHETIC',note:'Independent illustrative '+mode+' route; its manual load is not a new municipal waste stream.'}])));
}
export function transportBenchmark(){
 const d=transportExample('medium',operationsBenchmark());
 Object.assign(d.routes.hcs.input,{dailyWaste:12,nominalPayload:1,utilization:1,pickupMinutes:0,unloadingMinutes:0,siteMinutes:0,localDistanceKm:0,localA:1,localB:0,haulOneWayKm:0,haulA:0,haulB:0,shiftHours:8,offRouteFraction:0,depotMinutes:0});
 Object.assign(d.routes.scs.input,{dailyWaste:12,containerVolume:1,utilization:1,looseDensity:1,vehicleVolume:10,compactionFactor:1,maxPayload:10,serviceMinutes:60,betweenMinutes:0,betweenDistanceKm:0,siteMinutes:0,haulOneWayKm:0,haulA:0,haulB:0,shiftHours:8,offRouteFraction:0,depotMinutes:0});
 Object.assign(d.routes.transfer.input,{dailyWaste:12,nominalPayload:1,utilization:1,loadingMinutes:60,unloadingMinutes:0,siteMinutes:0,haulOneWayKm:0,haulA:0,haulB:0,shiftHours:8,offRouteFraction:0,depotMinutes:0});
 return d;
}
export function transportVectors(){
 const cases=['rural','small','medium','large','metro'].map(id=>({id,expected:'READY',document:transportExample(id)}));
 const add=(id,mutate,expected='READY',base=transportExample())=>{mutate(base);cases.push({id,expected,document:base});};
 cases.push({id:'analytic',expected:'READY',document:transportBenchmark()});
 for(const stream of TRANSPORT_LOAD_STREAMS)add('bound-'+stream.replaceAll('.','-'),d=>{for(const r of Object.values(d.routes)){r.input.dailyWaste=0;r.load={kind:'stream',stream,share:.5};}});
 for(const share of [0,1])add('share-'+share,d=>{for(const r of Object.values(d.routes)){r.input.dailyWaste=0;r.load={kind:'stream',stream:'municipal.generated',share};}});
 add('mixed-loads',d=>{d.routes.hcs.input.dailyWaste=7;d.routes.scs.input.dailyWaste=0;d.routes.scs.load={kind:'stream',stream:'municipal.residual',share:.25};d.routes.transfer.input.dailyWaste=0;d.routes.transfer.load={kind:'stream',stream:'fleet.transferLoad',share:1};});
 add('zero-manual',d=>{for(const r of Object.values(d.routes))r.input.dailyWaste=0;});
 add('zero-stream',d=>{d.operations.engineering.project=editProjectDocument(d.operations.engineering.project,{basePopulation:0});for(const r of Object.values(d.routes)){r.input.dailyWaste=0;r.load={kind:'stream',stream:'municipal.generated',share:1};}});
 for(const mode of ['hcs','scs','transfer'])add(mode+'-infeasible',d=>{d.routes[mode].input.shiftHours=.001;});
 add('all-direct',d=>{for(const z of d.operations.fleet.zones)z.transferKm=null;d.routes.transfer.input.dailyWaste=0;d.routes.transfer.load={kind:'stream',stream:'fleet.transferLoad',share:1};});
 add('all-transfer',d=>{for(const z of d.operations.fleet.zones)z.transferKm=20;});
 add('recipe-infeasible',d=>{d.operations.compost.recipe={mode:'cn',targetCN:1};});
 add('external-additions',d=>{d.operations.compost.recipe={mode:'manual',amendmentMass:2,waterMass:1};});
 add('process-water-addition',d=>{d.operations.compost.process.productMoistureFraction=.9;});
 add('missing-city',d=>{d.operations.engineering.project=projectDocumentFromDraft(blankProjectDraft('missing-transport'));},'MISSING_INPUT');
 add('invalid-city',d=>{d.operations.engineering.project=editProjectDocument(d.operations.engineering.project,{designYear:2029});},'INVALID');
 add('invalid-operations',d=>{d.operations.compost.process.bulkDensity=0;},'INVALID');
 for(const mode of ['hcs','scs','transfer'])add('invalid-'+mode,d=>{d.routes[mode].input.utilization=0;},'INVALID');
 add('scs-unsafe-volume',d=>{d.routes.scs.input.vehicleVolume=1e16;},'INVALID');
 add('scs-unsafe-mass',d=>{d.routes.scs.input.maxPayload=1e16;},'INVALID');
 for(const mode of ['hcs','scs','transfer'])add(mode+'-overflow',d=>{d.routes[mode].input.dailyWaste=Number.MAX_VALUE;},'INVALID');
 add('unicode',d=>{d.operations.engineering.project.title='İstanbul – München – 東京 🌱';for(const p of Object.values(d.provenance))p.note='Açık varsayım\nZeile\t日本語';});
 const maximum=operationsVectors().find(v=>v.id==='maximum').document;
 add('maximum',d=>{for(const p of Object.values(d.provenance))p.note='n'.repeat(2000);},'READY',transportExample('medium',maximum));
 return cases;
}
