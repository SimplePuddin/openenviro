import {createEngineeringProject} from '../../packages/core/src/engineeringProject.ts';
import {syntheticLandfillScenario,syntheticGasDefaults} from '../../packages/core/src/syntheticExpertDefaults.ts';
import {syntheticProjectDraft,blankProjectDraft} from '../../packages/core/src/projectStarter.ts';
import {projectDocumentFromDraft,editProjectDocument} from '../../packages/core/src/projectDocument.ts';

export function engineeringExample(profile='medium') {
  const {projection:_landfillProjection,...landfill}=syntheticLandfillScenario();
  const {projection:_gasProjection,...gas}=syntheticGasDefaults();
  return createEngineeringProject(projectDocumentFromDraft(syntheticProjectDraft(profile,'engineering-'+profile)),
    {...landfill,maxSiteArea:landfill.maxSiteArea,geometry:{...landfill.geometry,supportAreaFraction:landfill.geometry.supportAreaFraction}},gas,
    {landfill:{status:'SYNTHETIC',note:'Invented teaching geometry and operating assumptions; not site measurements.'},gas:{status:'SYNTHETIC',note:'Invented representative chemistry and operating assumptions; not a measured gas yield.'}});
}
export function engineeringBenchmark(){
  const d=engineeringExample();
  d.project=editProjectDocument(d.project,{baseYear:2025,basePopulation:1000,annualPopulationGrowth:0,startYear:2026,endYear:2027,designYear:2027,baseWasteRate:1,annualWasteRateGrowth:0,recyclingFraction:.2,compostFractionOfResidual:.5,compostRejectFraction:.1,daysInYear:365});
  d.landfill={...d.landfill,compactedDensity:.8,coverFraction:.2,reserveFraction:.2,geometry:{baseLength:100,baseWidth:80,height:10,sideSlope:0,supportAreaFraction:.25},maxSiteArea:20000,liftHeight:2,yearsPerPhase:1};
  d.gas.collectionStartYear=2026;d.gas.collectionEndYear=2030;d.gas.postClosureYears=2;return d;
}
export function engineeringVectors(){
  const cases=['rural','small','medium','large','metro'].map(id=>({id,document:engineeringExample(id)}));
  const add=(id,mutate,base=engineeringExample())=>{mutate(base);cases.push({id,document:base});};
  cases.push({id:'analytic',document:engineeringBenchmark()});
  add('automatic',d=>{d.landfill.sizingMode='automatic';d.landfill.geometry.baseLength=1;d.landfill.geometry.baseWidth=1;});
  add('zero-automatic',d=>{d.project=editProjectDocument(d.project,{basePopulation:0});d.landfill.sizingMode='automatic';d.landfill.geometry.baseLength=1;d.landfill.geometry.baseWidth=1;});
  add('buswell',d=>{d.gas.potentialMode='buswell';d.gas.methanePotential=0;d.gas.methaneFraction=.5;});
  add('inert-buswell',d=>{d.gas.potentialMode='buswell';d.gas.methanePotential=0;d.gas.methaneFraction=.5;for(const m of d.gas.materials){m.carbonFraction=m.hydrogenFraction=m.oxygenFraction=m.nitrogenFraction=m.biodegradationFraction=0;}});
  add('flare-only',d=>{d.gas.energy.installedCapacityKW=0;},engineeringBenchmark());
  add('no-postclosure',d=>{d.gas.postClosureYears=0;});
  add('missing-city',d=>{d.project=projectDocumentFromDraft(blankProjectDraft('missing-engineering'));});
  add('invalid-city',d=>{d.project=editProjectDocument(d.project,{designYear:2029});});
  add('invalid-density',d=>{d.landfill.compactedDensity=0;});
  add('invalid-energy',d=>{d.gas.energy.electricalEfficiency=0;});
  add('zero-invalid-lift',d=>{d.project=editProjectDocument(d.project,{basePopulation:0});d.landfill.sizingMode='automatic';d.landfill.geometry.baseLength=d.landfill.geometry.baseWidth=1;d.landfill.liftHeight=0;});
  add('calendar-overrun',d=>{d.project=editProjectDocument(d.project,{baseYear:9990,startYear:9991,endYear:9999,designYear:9999});d.gas.postClosureYears=1;});
  add('unicode',d=>{d.project.title='İstanbul – München – 東京 🌱';d.provenance.landfill.note='Declared\nSecond line\t日本語';d.gas.materials[0].name='Organik 🌱';});
  add('represented-days',d=>{d.project=editProjectDocument(d.project,{daysInYear:360});});
  add('shortfall',d=>{d.landfill.geometry={baseLength:100,baseWidth:80,height:5,sideSlope:0,supportAreaFraction:0};d.landfill.maxSiteArea=1;});
  add('long-horizon',d=>{d.project=editProjectDocument(d.project,{endYear:2230,designYear:2230,annualPopulationGrowth:0});d.landfill.yearsPerPhase=1;d.gas.postClosureYears=200;});
  add('feff-material',d=>{d.gas.materials[0].name='\uFEFFOrganik 🌱\uFEFF';});
  add('duplicate-feff-material',d=>{d.gas.materials[0].name='Organik';d.gas.materials[1].name='\uFEFFOrganik\uFEFF';});
  return cases;
}
