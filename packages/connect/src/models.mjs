import {projectPopulation} from '../../core/src/population.ts';
import {checkedDailyWaste,CHECKED_WASTE_VERSION} from '../../core/src/checkedWaste.ts';
import {calculateLandfillSizing} from '../../core/src/landfillSizing.ts';
import {projectLandfillGas} from '../../core/src/landfillGas.ts';
import {MODEL_CONTRACTS} from '../../core/src/projectContracts.ts';
import {KERNEL_PARAMETERS} from '../../core/src/projectDependency.ts';
import {PROJECT_NUMERIC_BOUNDARY_VERSION,projectNumericDomain,projectPercent} from '../../core/src/projectNumeric.ts';
import {fail} from './safety.mjs';
import {waterTools} from './waterModels.mjs';
import {mrfTools} from './mrfModels.mjs';
import {adTools} from './adModels.mjs';
import {wteTools} from './wteModels.mjs';
import {thermalTools} from './thermalModels.mjs';
import {cityThermalTools} from './cityThermalModels.mjs';
import {materialRoutingTools} from './materialRoutingModels.mjs';
import {materialDecisionTools} from './materialDecisionModels.mjs';

const number=(description,minimum=0,extra={})=>({type:'number',minimum,description,...extra});
const year={type:'integer',minimum:1,maximum:9999,description:'Calendar year, integer 1–9999.'};
const person={type:'integer',minimum:1,maximum:Number.MAX_SAFE_INTEGER,description:'Observed population, whole persons greater than zero.'};
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const declarations={type:'array',maxItems:64,items:object({field:{type:'string',minLength:1,maxLength:120},kind:{enum:['measured','published','assumed','user-provided','unknown']},citation:{type:'string',maxLength:2000}})};
export const COMMON_INPUT={locale:{enum:['en','tr','de'],description:'Presentation language only; omitted means English.'},sourceDeclarations:declarations};

const population=object({firstYear:year,firstPopulation:person,baseYear:year,basePopulation:person,targetYear:year});
const waste=object({population:number('Population in persons; nonnegative. Fractional projected population is allowed.'),wasteRate:number('Wet municipal waste in kg/person/day.')});
const sizing=object({occupiedVolume:number('Occupied waste and cover volume in m3.'),height:number('Above-grade mound height in metres.',0,{exclusiveMinimum:0}),sideSlope:number('Horizontal/vertical side-slope ratio; no stability certification.'),aspectRatio:number('Base length divided by base width.',0,{exclusiveMinimum:0}),reserveFraction:number('Explicit extra volume fraction; 0 is an explicit no-reserve assumption.'),supportAreaFraction:number('Explicit support area fraction outside the base.'),dimensionIncrement:number('Base-dimension rounding increment in metres; explicit 0 means continuous dimensions.'),maxSiteArea:{anyOf:[number('Maximum available total site area in m2.'),{type:'null'}],description:'Explicit null means no site-area constraint.'}});
const methane=object({waste:{type:'array',minItems:1,maxItems:200,items:object({year,annualLandfill:number('Accepted wet waste in metric tonnes for this calendar year.')})},decayRate:number('First-order decay constant k in 1/year.'),methanePotential:number('L0 in m3 CH4 per metric tonne of wet waste; volume reference conditions must be supplied in volumeBasis.'),methaneFraction:number('Methane volume fraction, greater than zero and at most one.',0,{exclusiveMinimum:0,maximum:1}),endYear:year,volumeBasis:{type:'string',minLength:1,maxLength:500,description:'User-specified gas-volume reference conditions or an explicit statement that they are unknown.'}});
// Unit keys are paths within result.data; [] denotes every array item.
// Calendar-year cohort mass is an amount, while generated annual gas is a rate.
const at=(prefix,fields)=>Object.fromEntries(Object.entries(fields).map(([key,unit])=>[`${prefix}.${key}`,unit]));
const geometryUnits={
  baseLength:'m',baseWidth:'m',height:'m',sideSlope:'m/m',supportAreaFraction:'fraction',
  setback:'m',topLength:'m',topWidth:'m',baseArea:'m2',topArea:'m2',midArea:'m2',
  grossVolume:'m3',supportArea:'m2',totalSiteArea:'m2',slantHeight:'m',lateralArea:'m2',
  exposedSurfaceArea:'m2',slopeAngleDegrees:'degree',
};
const gasRowUnits={
  year:'calendar year',acceptedMass:'wet metric tonne',methaneVolume:'m3 CH4/year',
  carbonDioxideVolume:'m3 CO2/year',totalGasVolume:'m3 gas/year',
  methaneVolumePerHour:'m3 CH4/hour',carbonDioxideVolumePerHour:'m3 CO2/hour',
  totalGasVolumePerHour:'m3 gas/hour',cumulativeMethaneVolume:'m3 CH4',
};
const units={
  population:at('values',{arithmetic:'person',geometric:'person',arithmeticGrowth:'person/year',geometricGrowth:'fraction/year'}),
  waste:at('values',{dailyWaste:'metric tonne/day'}),
  sizing:{
    ...at('values',{
      occupiedVolume:'m3',height:'m',sideSlope:'m/m',aspectRatio:'m/m',reserveFraction:'fraction',
      supportAreaFraction:'fraction',dimensionIncrement:'m',reserveVolume:'m3',targetAirspace:'m3',
      maxSiteArea:'m2',grossVolume:'m3',totalSiteArea:'m2',achievedAspectRatio:'m/m',
      occupiedMargin:'m3',targetMargin:'m3',actualReserveFraction:'fraction',
    }),
    ...at('values.continuousGeometry',geometryUnits),...at('values.geometry',geometryUnits),
  },
  methane:{
    ...at('values',{
      startYear:'calendar year',closureYear:'calendar year',endYear:'calendar year',decayRate:'1/year',
      methanePotential:'m3 CH4/wet metric tonne',methaneFraction:'fraction',totalAcceptedMass:'wet metric tonne',
      ultimateMethanePotential:'m3 CH4',firstYearFactor:'1/year',annualDecayFactor:'dimensionless',
      cumulativeMethaneVolume:'m3 CH4',
    }),
    ...at('values.peak',gasRowUnits),...at('values.rows[]',gasRowUnits),
    ...at('conventions',{ageSubsteps:'count',hoursPerYear:'hour/year'}),
  },
};
const scientific='Screening and education model. Inputs and source declarations are not independently verified; no field, regulatory or professional approval.';
export const modelTools={
  ...adTools,
  ...wteTools,
  ...thermalTools,
  ...cityThermalTools,
  ...materialRoutingTools,
  ...materialDecisionTools,
  ...mrfTools,
  ...waterTools,
  project_population:{description:'Project arithmetic and geometric population from two explicit observations. No historical city defaults.',inputSchema:population,modelId:'population-two-observation-v1',modelVersion:1,run:a=>({values:projectPopulation(a.firstYear,a.firstPopulation,a.baseYear,a.basePopulation,a.targetYear),units:units.population,limitations:[MODEL_CONTRACTS.find(m=>m.id==='population-two-observation-v1').limitations,scientific]})},
  calculate_waste:{description:'Calculate daily wet municipal waste from an explicit population and kg/person/day rate.',inputSchema:waste,modelId:'daily-waste-v2',modelVersion:CHECKED_WASTE_VERSION,run:a=>({values:{dailyWaste:checkedDailyWaste(a.population,a.wasteRate)},units:units.waste,limitations:[MODEL_CONTRACTS.find(m=>m.id==='daily-waste-v1').limitations,'Checked binary64 boundary: nonfinite and lost-positive outputs are refused; extreme inputs are not rescaled.',scientific]})},
  design_landfill:{description:'Size a rectangular above-grade planning mound from explicit volume, slope, height, reserve and support assumptions. No geotechnical design.',inputSchema:sizing,modelId:'rectangular-landfill-sizing-v1',modelVersion:1,run:a=>{const {maxSiteArea,...input}=a;return {values:calculateLandfillSizing({...input,...(maxSiteArea===null?{}:{maxSiteArea})}),units:units.sizing,limitations:['Fixed-height above-grade rectangular mound; reserve and support fractions are explicit. Stability, liners, drainage and permitting are outside this solver.',scientific]};}},
  simulate_methane:{description:'Run the existing first-order landfill methane solver from explicit consecutive wet-waste years, k, L0, methane fraction, end year and volume reference conditions.',inputSchema:methane,modelId:'landgem-substeps-v1',modelVersion:1,run:a=>{if(a.endYear-a.waste[0].year+1>500)fail('HORIZON_LIMIT','At most 500 output years are supported by this tool.','/endYear');const {volumeBasis,...input}=a;return {values:projectLandfillGas({...input,legacy_R10:true}),units:units.methane,volumeBasis,conventions:{firstContribution:'year after waste acceptance',ageSubsteps:10,hoursPerYear:8760},scientificStatus:'OPEN_REFERENCE_DISCREPANCY',limitations:['Generated gas only; no implied capture, energy, emissions, anaerobic-digester yield or field calibration. Annual estimates use the existing 0.1-year age grid; the published-reference reconciliation remains open.',scientific]};}},
};

const translations={
  tr:{baseYear:'Baz nüfus ve atık oranının takvim yılı.',basePopulation:'Yeni rehberli projede tam kişi sayısı; mevcut projede sonlu, negatif olmayan kesirli tahmin de kabul edilir.',annualPopulationGrowth:'Yıllık geometrik nüfus değişimi; 0,02 yılda %2 demektir.',startYear:'İşletmenin hesaba katılan ilk yılı.',endYear:'İşletmenin hesaba katılan son yılı.',designYear:'Günlük tasarım göstergelerinin hesaplandığı yıl.',baseWasteRate:'Kişi başına günlük yaş atık; kg/kişi/gün.',annualWasteRateGrowth:'Kişi başına atık oranının yıllık geometrik değişimi.',recyclingFraction:'Oluşan yaş atığın geri dönüşüme ayrılan payı.',compostFractionOfResidual:'Geri dönüşüm sonrası kalanın kompost beslemesine ayrılan payı.',compostRejectFraction:'Kompost beslemesinin ret payı; bitmiş ürün verimi değildir.',daysInYear:'Yıllık kütle için temsil edilen gün sayısı; gaz saati kabulünden ayrıdır.'},
  de:{baseYear:'Kalenderjahr der Basisbevölkerung und Abfallrate.',basePopulation:'Neue geführte Projekte: ganze Personen; bestehende Projekte erlauben auch endliche, nichtnegative Schätzwerte mit Nachkommastellen.',annualPopulationGrowth:'Jährliche geometrische Änderung; 0,02 bedeutet 2 Prozent pro Jahr.',startYear:'Erstes berücksichtigtes Betriebsjahr.',endYear:'Letztes berücksichtigtes Betriebsjahr.',designYear:'Jahr der täglichen Auslegungskennzahlen.',baseWasteRate:'Täglicher Nassabfall je Person in kg/Person/Tag.',annualWasteRateGrowth:'Jährliche geometrische Änderung der Abfallrate je Person.',recyclingFraction:'Recyclinganteil am erzeugten Nassabfall.',compostFractionOfResidual:'Kompost-Zulaufanteil nach Recycling.',compostRejectFraction:'Reject-Anteil am Kompostzulauf, keine Fertigproduktausbeute.',daysInYear:'Tage für die jährliche Massenberechnung; getrennt von der Gasstundenkonvention.'},
};
modelTools.explain_parameter={
  description:'Explain a shared-project parameter or an explicit direct-tool parameter, including units, constraints and model limitations. Never supply a guessed value.',
  inputSchema:object({parameter:{type:'string',minLength:1,maxLength:120,description:'Shared parameter key/id, or tool_name.parameter such as simulate_methane.decayRate.'}}),modelId:'openenviro-parameter-catalog-v1',modelVersion:1,
  run:a=>{const locale=a.locale??'en';const item=Object.entries(KERNEL_PARAMETERS).find(([key,s])=>key===a.parameter||s.id===a.parameter);if(item){const [key,s]=item;return {parameter:key,specification:{...s,description:translations[locale]?.[key]??(key==='basePopulation'?'New guided projects require whole persons; existing projects accept finite nonnegative estimates, including fractions.':s.description),numericBoundary:{version:PROJECT_NUMERIC_BOUNDARY_VERSION,displayUnit:projectPercent(key)?(s.unit==='fraction/year'?'%/year':'%'):s.unit,guidedNew:projectNumericDomain(key,'guided-new'),existingProject:projectNumericDomain(key,'existing-project')}},source:'packages/core/src/projectDependency.ts',suggestedValue:null,limitations:[scientific]};}const split=a.parameter.indexOf('.');const tool=a.parameter.slice(0,split),field=a.parameter.slice(split+1);const properties=Object.hasOwn(modelTools,tool)?modelTools[tool].inputSchema.properties:null;const spec=properties&&Object.hasOwn(properties,field)?properties[field]:null;if(split<0||!spec)fail('UNSUPPORTED_PARAMETER','Unknown parameter; use catalog to discover supported inputs.','/parameter');return {parameter:a.parameter,specification:spec,source:tool,suggestedValue:null,limitations:[scientific]};}
};
export const directSchemas=Object.fromEntries(Object.entries(modelTools).map(([k,v])=>[k,v.inputSchema]));
