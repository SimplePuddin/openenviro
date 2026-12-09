import {createMaterialProject,MATERIAL_LOAD_STREAMS,ELEMENTS} from '../../packages/core/src/materialProject.ts';
import {syntheticCompositionDraft,syntheticChemistryDraft,syntheticBiodegradabilityDraft} from '../../packages/core/src/syntheticExpertDefaults.ts';
import {editProjectDocument,projectDocumentFromDraft} from '../../packages/core/src/projectDocument.ts';
import {blankProjectDraft} from '../../packages/core/src/projectStarter.ts';
import {transportExample,transportBenchmark,transportVectors} from './transport_vectors.mjs';
export function defaultMaterialSettings(){const physical=syntheticCompositionDraft(),chemistry=syntheticChemistryDraft(),bio=syntheticBiodegradabilityDraft();return {physical:{load:{kind:'stream',stream:'municipal.generated',share:1},components:physical.map(r=>({name:r.name,fraction:Number(r.share)/100,moistureFraction:Number(r.moisture)/100}))},elemental:{reference:'P',components:physical.map(r=>({name:r.name,fractions:Object.fromEntries(ELEMENTS.map(e=>[e,Number(chemistry[r.name][e])/100]))}))},biodegradability:{components:physical.map(r=>({name:r.name,biodegradableFraction:Number(bio[r.name])/100}))}};}
export function materialExample(profile='medium',transport=transportExample(profile)){return createMaterialProject(transport,defaultMaterialSettings(),Object.fromEntries(['physical','elemental','biodegradability'].map(key=>[key,{status:'SYNTHETIC',note:'Synthetic '+key+' assumptions for the selected stream; not measured or independently verified.'}])));}
export function materialBenchmark(){const transport=transportBenchmark();transport.operations.engineering.project=editProjectDocument(transport.operations.engineering.project,{basePopulation:100000});return createMaterialProject(transport,{physical:{load:{kind:'stream',stream:'municipal.generated',share:1},components:[{name:'Fibre',fraction:.6,moistureFraction:.2},{name:'Organics',fraction:.4,moistureFraction:.5}]},elemental:{reference:'P',components:[{name:'Fibre',fractions:{C:.4,H:.06,O:.35,N:.01,S:.005,P:.005}},{name:'Organics',fractions:{C:.45,H:.06,O:.38,N:.03,S:.005,P:.005}}]},biodegradability:{components:[{name:'Fibre',biodegradableFraction:.5},{name:'Organics',biodegradableFraction:.75}]}});}
export function materialVectors(){
 const cases=['rural','small','medium','large','metro'].map(id=>({id,expected:'READY',document:materialExample(id)}));const add=(id,mutate,expected='READY',base=materialExample())=>{mutate(base);cases.push({id,expected,document:base});};cases.push({id:'analytic',expected:'READY',document:materialBenchmark()});
 for(const stream of MATERIAL_LOAD_STREAMS)add('bound-'+stream.replaceAll('.','-'),d=>{d.physical.load={kind:'stream',stream,share:.5};});
 for(const reference of ELEMENTS)add('reference-'+reference,d=>{d.elemental.reference=reference;});
 for(const share of [0,1])add('share-'+share,d=>{d.physical.load.share=share;});
 add('zero-city',d=>{d.transport.operations.engineering.project=editProjectDocument(d.transport.operations.engineering.project,{basePopulation:0});});
 add('zero-transfer',d=>{for(const z of d.transport.operations.fleet.zones)z.transferKm=null;d.physical.load={kind:'stream',stream:'fleet.transferLoad',share:1};});
 add('all-water',d=>{for(const r of d.physical.components)r.moistureFraction=1;});
 add('all-dry',d=>{for(const r of d.physical.components)r.moistureFraction=0;});
 add('all-unknown',d=>{for(const r of d.elemental.components)for(const e of ELEMENTS)r.fractions[e]=0;});
 add('fully-characterized',d=>{for(const r of d.elemental.components)r.fractions={C:.4,H:.1,O:.3,N:.1,S:.05,P:.05};});
 add('no-biodegradable',d=>{for(const r of d.biodegradability.components)r.biodegradableFraction=0;});
 add('all-biodegradable',d=>{for(const r of d.biodegradability.components)r.biodegradableFraction=1;});
 add('absent-reference',d=>{for(const r of d.elemental.components)r.fractions.P=0;});
 add('absent-nitrogen',d=>{for(const r of d.elemental.components)r.fractions.N=0;});
 add('recipe-infeasible',d=>{d.transport.operations.compost.recipe={mode:'cn',targetCN:1};});
 add('transport-infeasible',d=>{d.transport.routes.hcs.input.shiftHours=.001;});
 add('external-additions',d=>{d.transport.operations.compost.recipe={mode:'manual',amendmentMass:2,waterMass:1};});
 add('missing-city',d=>{d.transport.operations.engineering.project=projectDocumentFromDraft(blankProjectDraft('missing-material'));},'MISSING_INPUT');
 add('invalid-transport',d=>{d.transport.routes.transfer.input.utilization=0;},'INVALID');
 add('invalid-composition-sum',d=>{d.physical.components[0].fraction+=.1;},'INVALID');
 add('invalid-wet-fraction',d=>{d.physical.components[0].fraction=-.1;},'INVALID');
 add('invalid-moisture',d=>{d.physical.components[0].moistureFraction=1.1;},'INVALID');
 add('duplicate-name',d=>{for(const part of [d.physical,d.elemental,d.biodegradability])part.components[1].name='\ufeff'+part.components[0].name;},'INVALID');
 add('invalid-element-sum',d=>{d.elemental.components[0].fractions.C=.99;},'INVALID');
 add('invalid-element-fraction',d=>{d.elemental.components[0].fractions.S=-.1;},'INVALID');
 add('invalid-biodegradable',d=>{d.biodegradability.components[0].biodegradableFraction=1.1;},'INVALID');
 add('mole-ratio-overflow',d=>{for(const r of d.elemental.components)r.fractions.P=Number.MIN_VALUE;},'INVALID');
 add('cn-ratio-overflow',d=>{for(const r of d.elemental.components)r.fractions.N=Number.MIN_VALUE;},'INVALID');
 add('unicode-names',d=>{const names=['İstanbul – 東京 🌱','constructor','__proto__','\ufeffFibre\ufeff','Δοκιμή','toString'];for(const part of [d.physical,d.elemental,d.biodegradability])part.components.forEach((r,i)=>{r.name=names[i];});});
 const maximum=materialExample('medium',transportVectors().find(v=>v.id==='maximum').document);add('maximum',d=>{const names=Array.from({length:30},(_,i)=>('Material '+i+' ').padEnd(160,'m'));d.physical.components=names.map(name=>({name,fraction:1/30,moistureFraction:.4}));d.elemental.components=names.map(name=>({name,fractions:{C:.4,H:.06,O:.35,N:.01,S:.005,P:.005}}));d.biodegradability.components=names.map(name=>({name,biodegradableFraction:.65}));for(const p of Object.values(d.provenance))p.note='n'.repeat(2000);},'READY',maximum);
 return cases;
}
