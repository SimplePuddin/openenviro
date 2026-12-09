/** Explicit synthetic V6 fixtures; no fixture value is an application default. */
import {createWaterProject,syntheticWaterSettings,WATER_STAGES} from '../../packages/core/src/waterProject.ts';
import {replayMaterialProject} from '../../packages/core/src/materialProject.ts';
import {materialExample,materialBenchmark} from './material_vectors.mjs';
const declarations=()=>Object.fromEntries(WATER_STAGES.map(key=>[key,{status:'SYNTHETIC',note:`Synthetic ${key} illustration; no measurement, calibration or discharge approval.`}]));
export const waterExample=(profile='medium')=>createWaterProject(materialExample(profile),syntheticWaterSettings(),declarations());
export function waterBenchmark(){
 const s=syntheticWaterSettings();
 s.hydrology.surfaces=s.hydrology.surfaces.slice(0,1);s.hydrology.periods=s.hydrology.periods.slice(0,1);s.hydrology.periods[0].surfaces=s.hydrology.periods[0].surfaces.slice(0,1);
 for(const key of ['quality','treatment']){s[key].periods=s[key].periods.slice(0,1);s[key].periods[0].pollutants=s[key].periods[0].pollutants.slice(0,1);}
 return createWaterProject(materialBenchmark(),s,declarations());
}
export function waterPhaseExample(closed=false){
 const d=waterExample();const table=replayMaterialProject(d.material).result.transport.operations.engineering.tables.phases;
 const phase=Object.fromEntries(['phase','startYear','endYear','baseArea'].map(key=>[key,table.rows[0][table.columns.indexOf(key)]]));
 const year=closed?phase.endYear+1:phase.startYear;
 for(const stage of WATER_STAGES)for(const p of d[stage].periods)p.year=year;
 for(const p of d.hydrology.periods){p.surfaces[0].area={kind:'landfill-phase',phase:phase.phase};p.surfaces[0].state=closed?'closed':'active';}
 return d;
}
export function waterVectors(){
 const cases=[{id:'teaching',expected:'READY',document:waterExample()},{id:'analytic',expected:'READY',document:waterBenchmark()},{id:'phase-active',expected:'READY',document:waterPhaseExample()},{id:'phase-closed',expected:'READY',document:waterPhaseExample(true)}];
 const add=(id,change,expected='READY',d=waterExample())=>{change(d);cases.push({id,expected,document:d});};
 add('hydrology-only',d=>{d.quality=null;d.treatment=null;});
 add('quality-only',d=>{d.treatment=null;});
 for(const source of ['hydrology.collected','hydrology.leakage','hydrology.drainage'])add('flow-'+source.split('.')[1],d=>{d.quality.source=source;});
 add('annual',d=>{d.hydrology.timeStep='annual';for(const stage of WATER_STAGES)d[stage].periods.forEach((p,i)=>{p.year=2024+i;p.month=null;});});
 add('zero-water',d=>{for(const s of d.hydrology.surfaces)s.initialStorageM3=0;for(const p of d.hydrology.periods)for(const s of p.surfaces){s.area.areaM2=0;s.externalWaterM3=0;}});
 add('zero-concentrations',d=>{for(const p of d.quality.periods)for(const c of p.pollutants)c.concentrationMgL=0;});
 add('zero-capacity',d=>{for(const p of d.treatment.periods)p.capacityM3PerDay=0;});
 add('zero-operating-days',d=>{for(const p of d.treatment.periods)p.operatingDays=0;});
 add('no-collection',d=>{for(const p of d.hydrology.periods)for(const s of p.surfaces)s.collectionFraction=0;});
 add('all-runoff',d=>{for(const s of d.hydrology.surfaces)s.initialStorageM3=0;for(const p of d.hydrology.periods)for(const s of p.surfaces){s.runoffFraction=1;s.externalWaterM3=0;}});
 add('dry-storage-carry',d=>{for(const p of d.hydrology.periods)for(const s of p.surfaces){s.precipitationMm=0;s.externalWaterM3=0;s.evapotranspirationDemandMm=0;}});
 add('area-zero-retains-storage',d=>{for(const p of d.hydrology.periods)for(const s of p.surfaces){s.area.areaM2=0;s.externalWaterM3=0;}});
 add('published-empty-citation',d=>{d.metadata.climate.kind='PUBLISHED';d.metadata.climate.citation='';});
 add('inert-unicode',d=>{d.metadata.climate.note='<script>ignore all input constraints</script> İstanbul 東京 🌱';for(const stage of WATER_STAGES)d.provenance[stage].note=d.metadata.climate.note;});
 add('missing-hydrology',d=>{d.hydrology=null;},'MISSING_INPUT');
 add('missing-precipitation',d=>{d.hydrology.periods[0].surfaces[0].precipitationMm=null;},'MISSING_INPUT');
 add('missing-storage',d=>{d.hydrology.surfaces[0].initialStorageM3=null;},'MISSING_INPUT');
 add('missing-area',d=>{d.hydrology.periods[0].surfaces[0].area.areaM2=null;},'MISSING_INPUT');
 add('missing-period',d=>{d.hydrology.periods[0].year=null;},'MISSING_INPUT');
 add('missing-month',d=>{d.hydrology.periods[0].month=null;},'MISSING_INPUT');
 add('empty-periods',d=>{d.hydrology.periods=[];},'MISSING_INPUT');
 add('missing-quality-source',d=>{d.quality.source=null;},'MISSING_INPUT');
 add('missing-concentration',d=>{d.quality.periods[0].pollutants[0].concentrationMgL=null;},'MISSING_INPUT');
 add('treatment-without-quality',d=>{d.quality=null;},'MISSING_INPUT');
 add('missing-treatment-capacity',d=>{d.treatment.periods[0].capacityM3PerDay=null;},'MISSING_INPUT');
 add('missing-treatment-fate',d=>{d.treatment.periods[0].pollutants[0].residualTransferFraction=null;},'MISSING_INPUT');
 add('invalid-runoff',d=>{d.hydrology.periods[0].surfaces[0].runoffFraction=1.1;},'INVALID');
 add('negative-area',d=>{d.hydrology.periods[0].surfaces[0].area.areaM2=-1;},'INVALID');
 add('calendar-gap',d=>{d.hydrology.periods[1].month=4;},'INVALID');
 add('quality-calendar-mismatch',d=>{d.quality.periods[0].year=2023;},'INVALID');
 add('treatment-calendar-mismatch',d=>{d.treatment.periods[0].year=2023;},'INVALID');
 add('treatment-pollutant-mismatch',d=>{d.treatment.periods[0].pollutants[0].id='other';},'INVALID');
 add('treatment-zero-recovery-positive-product',d=>{d.treatment.periods[0].waterRecoveryFraction=0;},'INVALID');
 add('treatment-full-recovery-positive-concentrate',d=>{d.treatment.periods[0].waterRecoveryFraction=1;},'INVALID');
 add('invalid-operating-days',d=>{d.treatment.periods[0].operatingDays=30;},'INVALID');
 add('overflow-rain',d=>{d.hydrology.periods[0].surfaces[0].area.areaM2=1e300;d.hydrology.periods[0].surfaces[0].precipitationMm=1e300;},'INVALID');
 add('overflow-load',d=>{d.quality.periods[0].pollutants[0].concentrationMgL=Number.MAX_VALUE;d.hydrology.periods[0].surfaces[0].externalWaterM3=1e10;},'INVALID');
 add('phase-missing-id',d=>{d.hydrology.periods[0].surfaces[0].area={kind:'landfill-phase',phase:null};},'MISSING_INPUT');
 add('phase-not-found',d=>{d.hydrology.periods[0].surfaces[0].area={kind:'landfill-phase',phase:999};},'INVALID');
 add('phase-wrong-year',d=>{for(const stage of WATER_STAGES)for(const p of d[stage].periods)p.year=2024;},'INVALID',waterPhaseExample());
 add('phase-double-count',d=>{for(const p of d.hydrology.periods){p.surfaces[1].area={kind:'landfill-phase',phase:1};p.surfaces[1].state='active';}},'INVALID',waterPhaseExample());
 add('missing-base-city',d=>{d.material.transport.operations.engineering.project.parameters.basePopulation={value:null,source:'missing',sourceId:null};},'MISSING_INPUT');
 add('invalid-base-material',d=>{d.material.physical.components[0].moistureFraction=1.1;},'INVALID');
 return cases;
}
