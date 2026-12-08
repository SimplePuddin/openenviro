/** PR06 original teaching inputs. These are invented, editable assumptions,
 * not regional measurements, calibrated designs or operating recommendations.
 * Historical reference factories and all scientific solvers remain unchanged. */
import type { LandfillScenarioInput } from './landfillScenario.ts';
import type { FleetAssumptions, FleetZone } from './fleetComparison.ts';
import type { MaterialProperties } from './compostScenario.ts';
import type { BuswellMaterial } from './buswell.ts';
import { BIOGENIC_METHANE_GWP } from './climateImpact.ts';

export const SYNTHETIC_EXPERT_SOURCE = Object.freeze({
  id:'openenviro-synthetic-expert-v1', version:1, status:'synthetic',
  title:'OpenEnviro original expert teaching assumptions',
  publisher:'OpenEnviro', geography:null, dataYear:null,
  licence:'MIT', transformation:'Independently specified teaching inputs; no municipal observation or regional average.'
});
export type ExpertOrigin = 'synthetic'|'historical';
export type ExpertStatus = 'SYNTHETIC'|'HISTORICAL_REFERENCE'|'EDITED_ASSUMPTIONS';
/** Equality concerns the local draft only; linked quantities retain their own source. */
export function expertAssumptionStatus(origin:ExpertOrigin, baseline:string, current:string):ExpertStatus {
  return baseline!==current?'EDITED_ASSUMPTIONS':origin==='synthetic'?'SYNTHETIC':'HISTORICAL_REFERENCE';
}
export function syntheticPopulationDraft() {
  return {city:'Synthetic municipality',firstYear:'2025',firstPopulation:'240000',baseYear:'2030',basePopulation:'250000',endYear:'2070'};
}
export function syntheticWasteDraft() {return {population:'250000',wasteRate:'0.95',recycling:35,composting:55};}
export function syntheticCompositionDraft() {
  return [
    {name:'Paper and cardboard',share:'18',moisture:'12'},
    {name:'Metal',share:'5',moisture:'3'},
    {name:'Glass',share:'7',moisture:'2'},
    {name:'Plastic',share:'15',moisture:'4'},
    {name:'Food',share:'45',moisture:'68'},
    {name:'Ash and others',share:'10',moisture:'15'}
  ];
}
export function syntheticChemistryDraft() {
  const row=(C:number,H:number,O:number,N:number,S=0,P=0)=>({C:String(C),H:String(H),O:String(O),N:String(N),S:String(S),P:String(P)});
  return {'Paper and cardboard':row(44,6,45,.2),Metal:row(0,0,0,0),Glass:row(0,0,0,0),Plastic:row(72,10,10,0),Food:row(46,6,40,2.5,.2,.2),'Ash and others':row(0,0,0,0)};
}
export function syntheticBiodegradabilityDraft():Record<string,string> {
  return {'Paper and cardboard':'55',Metal:'0',Glass:'0',Plastic:'0',Food:'70','Ash and others':'0'};
}
export function syntheticFleetDraft() {
  return {dailyWaste:'75',haulOneWayKm:'18',shiftHours:'7.5',offRoutePercent:'12',depotMinutes:'10',nominalPayload:'5',utilizationPercent:'85',pickupMinutes:'6',unloadingMinutes:'4',siteMinutes:'18',localDistanceKm:'0.8',localA:'0.04',localB:'0.035',haulA:'0.01',haulB:'0.016',containerVolume:'1.1',looseDensity:'0.22',vehicleVolume:'18',compactionFactor:'2.5',maxPayload:'9',serviceMinutes:'2.5',betweenMinutes:'1.5',betweenDistanceKm:'0.6'};
}
export function syntheticFleetNetwork() {
  const common={utilization:.85,haulA:.01,haulB:.016,shiftHours:7.5,offRouteFraction:.12,depotMinutes:10};
  const assumptions:FleetAssumptions={
    hcs:{...common,nominalPayload:5,pickupMinutes:6,unloadingMinutes:4,siteMinutes:18,localDistanceKm:.8,localA:.04,localB:.035},
    scs:{...common,containerVolume:1.1,looseDensity:.22,vehicleVolume:18,compactionFactor:2.5,maxPayload:9,serviceMinutes:2.5,betweenMinutes:1.5,betweenDistanceKm:.6,siteMinutes:18},
    transfer:{...common,nominalPayload:22,loadingMinutes:8,unloadingMinutes:6,siteMinutes:18}
  };
  const zones:FleetZone[]=[{name:'Synthetic north',share:.4,collectionKm:12,transferKm:30},{name:'Synthetic south',share:.35,collectionKm:18,transferKm:42},{name:'Synthetic direct',share:.25,collectionKm:24,transferKm:null}];
  return {dailyWaste:150,zones,assumptions,operating:{shift:'7.5',offRoute:'12',hcsPayload:'5',scsVolume:'18',scsPayload:'9',transferPayload:'22'}};
}
export function syntheticCompostDefaults() {
  const food:MaterialProperties={name:'Synthetic food organics',moistureFraction:.72,carbonFraction:.46,hydrogenFraction:.06,oxygenFraction:.40,nitrogenFraction:.025,oxidationFraction:.65};
  const green:MaterialProperties={name:'Synthetic green organics',moistureFraction:.50,carbonFraction:.48,hydrogenFraction:.06,oxygenFraction:.40,nitrogenFraction:.01,oxidationFraction:.50};
  const amendment:MaterialProperties={name:'Synthetic wood amendment',moistureFraction:.20,carbonFraction:.50,hydrogenFraction:.06,oxygenFraction:.42,nitrogenFraction:.005,oxidationFraction:.40};
  return {feedMass:75,feed:[{share:.6,material:food},{share:.4,material:green}],amendment,
    geometry:{baseWidth:4,topWidth:1,height:2,length:45,aisleWidth:3,endClearance:3},
    process:{density:'0.55',active:'28',curing:'21',reduction:'35',support:'25',loss:'35',productMoisture:'40'}};
}
export function syntheticLandfillScenario():LandfillScenarioInput {
  return {projection:{baseYear:2030,basePopulation:250000,annualPopulationGrowth:.01,startYear:2031,endYear:2050,baseWasteRate:.95,annualWasteRateGrowth:0,recyclingFraction:.35,compostFractionOfResidual:.55,compostRejectFraction:.12,daysInYear:365},
    compactedDensity:.72,coverFraction:.15,reserveFraction:.18,
    geometry:{baseLength:600,baseWidth:420,height:18,sideSlope:2.5,supportAreaFraction:.20},
    sizingMode:'manual',aspectRatio:10/7,dimensionIncrement:5,maxSiteArea:400000,liftHeight:1.5,yearsPerPhase:5,
    stress:{compactedDensity:.65,coverFraction:.18,compostRejectFraction:.18,annualPopulationGrowth:.015}};
}
export function syntheticGasMaterials():BuswellMaterial[] {
  return [
    {name:'Synthetic residual fibre',wetMass:.35,moistureFraction:.15,carbonFraction:.44,hydrogenFraction:.06,oxygenFraction:.45,nitrogenFraction:.002,biodegradationFraction:.55},
    {name:'Synthetic residual organics',wetMass:.40,moistureFraction:.65,carbonFraction:.46,hydrogenFraction:.06,oxygenFraction:.40,nitrogenFraction:.025,biodegradationFraction:.70},
    {name:'Synthetic inert remainder',wetMass:.25,moistureFraction:.10,carbonFraction:0,hydrogenFraction:0,oxygenFraction:0,nitrogenFraction:0,biodegradationFraction:0}
  ];
}
export function syntheticGasDefaults() {
  return {projection:syntheticLandfillScenario().projection,materials:syntheticGasMaterials(),potentialMode:'manual' as const,
    methanePotential:90,methaneFraction:.52,decayRate:.04,postClosureYears:30,
    management:{collectionFraction:.70,coverOxidationFraction:.12,energyFractionOfCollected:.75,flareDestructionFraction:.985,energyDestructionFraction:.97},collectionStartYear:2033,collectionEndYear:2070,
    energy:{methaneLhvMJPerM3:35.9,installedCapacityKW:800,availabilityFraction:.85,electricalEfficiency:.33,thermalRecoveryEfficiency:.38,usefulHeatFraction:.45,parasiticFraction:.07,methaneDestructionFraction:.97,electricityPricePerMWh:65,usefulHeatPricePerMWh:18,variableCostPerGrossMWh:12,fixedAnnualCost:50000},
    climate:{methaneDensityKgPerM3:.716,methaneGwp:BIOGENIC_METHANE_GWP.ar6Corrected2025.years100,electricityDisplacementTCO2ePerMWh:.25,heatDisplacementTCO2ePerMWh:.12},additionalProjectTCO2ePerYear:0,additionalBaselineTCO2ePerYear:0};
}
