/** Canonical connected settings -> existing controls; dormant independent inputs stay local. */
import type {EngineeringLandfillSettings,EngineeringGasSettings} from '../../../packages/core/src/engineeringProject'
import type {Draft as LandfillDraft} from './components/useLandfillDesign'
import type {GasDraft,MaterialDraft} from './components/GasLab'

export type LandfillSettings=EngineeringLandfillSettings
export type GasSettings=EngineeringGasSettings
const raw=(value:number|undefined)=>{if(value===undefined||!Number.isFinite(value))throw new RangeError('An explicit finite engineering setting is required.');return String(value)}
const pct=(value:number)=>raw(value*100)
const divided=(value:number|undefined,scale:number)=>{if(value!==undefined&&value!==0&&value/scale===0)throw new RangeError('Engineering display-unit conversion underflow.');return raw(value===undefined?undefined:value/scale)}
export function landfillSettingsDraft(current:LandfillDraft,s:LandfillSettings){
 const g=s.geometry,t=s.stress
 return {mode:s.sizingMode,draft:{...current,
  ...(s.sizingMode==='manual'?{length:raw(g.baseLength),width:raw(g.baseWidth)}:{}),
  density:raw(s.compactedDensity),cover:pct(s.coverFraction),reserve:pct(s.reserveFraction),
  height:raw(g.height),slope:raw(g.sideSlope),support:pct(g.supportAreaFraction??0),ratio:raw(s.aspectRatio),
  increment:raw(s.dimensionIncrement),land:divided(s.maxSiteArea,10000),
  lift:raw(s.liftHeight),phase:raw(s.yearsPerPhase),stressDensity:raw(t.compactedDensity),
  stressCover:pct(t.coverFraction),stressRejects:pct(t.compostRejectFraction),stressGrowth:pct(t.annualPopulationGrowth)}}
}
export function gasSettingsDraft(current:GasDraft,s:GasSettings){
 const m=s.management,e=s.energy,c=s.climate
 if(m.energyDestructionFraction!==e.methaneDestructionFraction)throw new RangeError('Gas destruction settings cannot be represented by the current control.')
 const materials:MaterialDraft[]=s.materials.map(z=>({name:z.name,wetMass:raw(z.wetMass),moistureFraction:pct(z.moistureFraction),carbonFraction:pct(z.carbonFraction),hydrogenFraction:pct(z.hydrogenFraction),oxygenFraction:pct(z.oxygenFraction),nitrogenFraction:pct(z.nitrogenFraction),biodegradationFraction:pct(z.biodegradationFraction)}))
 return {mode:s.potentialMode,materials,draft:{...current,
  ...(s.potentialMode==='manual'?{l0:raw(s.methanePotential),fraction:pct(s.methaneFraction)}:{}),
  k:raw(s.decayRate),post:raw(s.postClosureYears),collect:pct(m.collectionFraction),oxidize:pct(m.coverOxidationFraction),
  energyShare:pct(m.energyFractionOfCollected),flare:pct(m.flareDestructionFraction),collectionStart:raw(s.collectionStartYear),collectionEnd:raw(s.collectionEndYear),
  lhv:raw(e.methaneLhvMJPerM3),capacity:divided(e.installedCapacityKW,1000),
  availability:pct(e.availabilityFraction),electrical:pct(e.electricalEfficiency),thermal:pct(e.thermalRecoveryEfficiency),heatUse:pct(e.usefulHeatFraction),aux:pct(e.parasiticFraction),destruction:pct(e.methaneDestructionFraction),
  price:raw(e.electricityPricePerMWh),heatPrice:raw(e.usefulHeatPricePerMWh),variable:raw(e.variableCostPerGrossMWh),fixed:raw(e.fixedAnnualCost),
  density:raw(c.methaneDensityKgPerM3),gwp:raw(c.methaneGwp),grid:raw(c.electricityDisplacementTCO2ePerMWh),heatFactor:raw(c.heatDisplacementTCO2ePerMWh),extra:raw(s.additionalProjectTCO2ePerYear),baselineExtra:raw(s.additionalBaselineTCO2ePerYear)}}
}
