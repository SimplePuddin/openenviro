/** Synthetic reference cases, not operating data. No inferred actual heating values. */
import {readFileSync} from 'node:fs';
import {createWteProject,replayWteProject} from '../../packages/core/src/wteProject.ts';
import {replayMrfProject} from '../../packages/core/src/mrfProject.ts';
import {adProjectVectors} from './ad_project_vectors.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../../data/'+name+'.json',import.meta.url),'utf8'));
const provenance={wte:{status:'SYNTHETIC',note:'Original synthetic teaching case; explicit screening assumptions, not plant observations.'}};
export function wteProjectVectors(){
 const av=adProjectVectors(),get=id=>structuredClone(av.find(x=>x.id===id).document),sample=read('wte/carbon-synthetic'),{feeds,...settings}=sample;
 const create=(base,wte)=>createWteProject(base,wte,provenance),v7=document=>({kind:'mrf',document}),v8=document=>({kind:'ad',document}),manual=(base,input=sample)=>create(base,{kind:'manual',input});
 const edit=(doc,fn)=>{const x=structuredClone(doc);fn(x);return x;};
 const linkedBase=get('linked-reject'),raw=read('ad/mrf-linked-synthetic');
 const declarations=raw.declarations.map(d=>({id:d.id,dry:{...d.substrate,Cl:0,ash:0},fossilCarbonFraction:0,heatingValue:{basis:'DRY_LHV',mjPerKg:15},source:{kind:'SYNTHETIC',citation:'Synthetic explicit LHV; not plant measurement'},routeFraction:.5}));
 const linked=(base,streamKey=raw.streamKey,rows=declarations)=>create(base,{kind:'mrf-terminal',streamKey,declarations:rows,settings:{...settings,auxElectricKwhPerDay:0}});
 const m=manual(v7(read('mrf/mrf-teaching'))),l=linked(v7(linkedBase.mrf)),both=linked(v8(linkedBase));
 const cases=[];const add=(id,status,document)=>cases.push({id,status,document});
 add('manual-v7','READY',m);add('manual-v8','READY',manual(v8(get('manual'))));add('manual-v8-linked-ad','READY',manual(v8(linkedBase)));
 add('manual-water','READY',manual(v7(read('mrf/mrf-with-water'))));add('manual-annual','READY',manual(v7(read('mrf/mrf-annual'))));
 add('linked-v7','READY',l);add('shared-ad-wte','READY',both);add('exact-full-split','READY',edit(both,x=>x.wte.declarations[0].routeFraction=.6));
 add('capacity-limited','READY',edit(both,x=>x.wte.settings.capacityKgPerHour=100));
 add('zero-wte-capacity','READY',edit(both,x=>x.wte.settings.capacityKgPerHour=0));
 add('zero-wte-route','READY',edit(both,x=>x.wte.declarations[0].routeFraction=0));
 add('fresh-period-v7','READY',edit(l,x=>x.base.document.mrf.periodDays=20));
 add('different-terminal','READY',linked(v8(linkedBase),JSON.stringify(['product','screen','recovery'])));
 add('missing-wte','MISSING_INPUT',edit(m,x=>x.wte=null));add('missing-base','MISSING_INPUT',edit(l,x=>x.base.document.mrf.periodDays=null));
 add('missing-ad-base','MISSING_INPUT',edit(both,x=>x.base.document.ad=null));
 add('invalid-base','INVALID',edit(l,x=>x.base.document.mrf.periodDays=-1));
 add('unknown-terminal','INVALID',edit(l,x=>x.wte.streamKey='unknown'));
 add('double-allocation','INVALID',edit(both,x=>x.wte.declarations[0].routeFraction=.61));
 add('wrong-component','INVALID',edit(l,x=>x.wte.declarations[0].id='wrong'));
 add('bad-fraction','INVALID',edit(l,x=>x.wte.declarations[0].routeFraction=1.01));
 add('bool-fraction','INVALID',edit(l,x=>x.wte.declarations[0].routeFraction=true));
 add('bad-carbon-inventory','INVALID',edit(l,x=>{x.wte.declarations[0].dry.C+=.01;x.wte.declarations[0].dry.O-=.01;}));
 add('unaccounted-chlorine','INVALID',edit(l,x=>x.wte.declarations[0].dry.Cl=.01));
 add('missing-lhv','INVALID',edit(l,x=>delete x.wte.declarations[0].heatingValue));
 add('forged-feed-list','INVALID',edit(l,x=>x.wte.settings.feeds=[]));
 add('bad-energy','INVALID',edit(l,x=>x.wte.settings.electricFractionOfRecovered=.9));
 add('invalid-manual','INVALID',edit(m,x=>delete x.wte.input.feeds[0].source));
 const product=linked(v7(linkedBase.mrf),JSON.stringify(['product','screen','recovery']));
 const sold=edit(product,x=>x.base.document.mrf.pricing={currency:'TRY',priceDate:'2026-12-09',source:{kind:'SYNTHETIC',citation:'Synthetic price'},products:[{productId:'recovery',marketedFraction:.5,pricePerTonne:1}]});
 add('sold-product','INVALID',sold);add('sold-zero-route','READY',edit(sold,x=>x.wte.declarations[0].routeFraction=0));add('unsold-product','READY',edit(sold,x=>x.base.document.mrf.pricing.products[0].marketedFraction=0));
 const annual=read('mrf/mrf-annual'),r=replayMrfProject(annual);if(r.status!=='READY')throw Error('Annual fixture not ready');
 const route=annual.mrf.landfill.routes.find(x=>x.destination==='landfill'&&x.key.includes('final-reject')),stream=r.result.process.terminalStreams.find(x=>x.key===route.key);
 const annualDecl=stream.components.map(c=>({id:c.id,dry:c.dryMass?{C:c.elementMasses.C/c.dryMass,H:c.elementMasses.H/c.dryMass,O:c.elementMasses.O/c.dryMass,N:c.elementMasses.N/c.dryMass,S:c.elementMasses.S/c.dryMass,Cl:0,ash:(c.elementMasses.P+c.uncharacterizedDryMass)/c.dryMass}:{C:0,H:0,O:0,N:0,S:0,Cl:0,ash:1},fossilCarbonFraction:0,heatingValue:{basis:'DRY_LHV',mjPerKg:0},source:{kind:'SYNTHETIC',citation:'Zero LHV scenario; no actual fuel value assumed'},routeFraction:.1}));
 const landfill=linked(v7(annual),route.key,annualDecl);add('landfill-conflict','INVALID',landfill);
 // Keep explicit composition compatible with physical WtE even if actual annual fixture has oxygen-rich synthetic components.
 add('inert-provenance','READY',edit(m,x=>x.provenance.wte.note='Synthetic <script>never execute</script> & Unicode çürütme'));
 const custom=edit(l,x=>{const c=x.base.document.mrf.source.components[0];c.elementMasses.C-=1;c.elementMasses.P=.5;c.uncharacterizedDryMass=.5;const d=x.wte.declarations[0].dry;d.C=c.elementMasses.C/c.dryMass;d.Cl=.25/c.dryMass;d.ash=.75/c.dryMass;});
 add('declared-chlorine-ash','READY',custom);add('phosphorus-must-remain-inert','INVALID',edit(custom,x=>{const d=x.wte.declarations[0].dry;d.Cl+=d.ash;d.ash=0;}));
 // Exercise two components and ensure position cannot replace stable identity.
 const multi=edit(l,x=>{const source=x.base.document.mrf.source,st=x.base.document.mrf.stages[0],c=structuredClone(source.components[0]);c.id='organic-two';source.components.push(c);st.products[0].allocations.push({componentId:c.id,fraction:.25});st.otherOutflow.allocations.push({componentId:c.id,fraction:0});const d=structuredClone(x.wte.declarations[0]);d.id=c.id;x.wte.declarations.push(d);});
 add('two-components','READY',multi);add('component-order','INVALID',edit(multi,x=>x.wte.declarations.reverse()));
 for(const c of cases){const actual=replayWteProject(c.document).status;if(actual!==c.status)throw Error(c.id+': '+actual+' != '+c.status+': '+JSON.stringify(replayWteProject(c.document).issues));}
 return cases;
}
