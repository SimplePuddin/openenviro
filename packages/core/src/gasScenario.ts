/** M11.06: one consistent, screening-level landfill gas scenario.
 * All gas volumes must use a common reference basis. Buswell uses 0 C, 1 atm.
 * When using manual FOD potential, LHV and methane density must match its basis.
 * Climate and emissions are evaluated AFTER generator constraints and rerouting.
 */
import { calculateBuswell, sakaryaLandfillMaterials, type BuswellMaterial } from './buswell.ts';
import { projectLandfillGas, type LandfillGasWasteYear } from './landfillGas.ts';
import { projectMethaneManagement, type MethaneManagementAssumptions } from './methaneManagement.ts';
import { projectEnergyRecovery, EXAMPLE_ENERGY_ASSUMPTIONS, type EnergyRecoveryAssumptions } from './energyRecovery.ts';
import { projectClimateImpact, compareClimateScenarios, BIOGENIC_METHANE_GWP, EXAMPLE_CLIMATE_ASSUMPTIONS, type ClimateAssumptions } from './climateImpact.ts';
import { sakaryaLandfillScenario } from './landfillScenario.ts';
import type { LandfillProjectionInput } from './landfillWaste.ts';

export type GasScenarioInput = {
  waste: readonly LandfillGasWasteYear[];
  materials: BuswellMaterial[];
  potentialMode: 'manual' | 'buswell';
  methanePotential: number;
  methaneFraction: number;
  decayRate: number;
  postClosureYears: number;
  management: MethaneManagementAssumptions;
  collectionStartYear: number;
  collectionEndYear: number;
  energy: EnergyRecoveryAssumptions;
  climate: ClimateAssumptions;
  additionalProjectTCO2ePerYear: number;
  additionalBaselineTCO2ePerYear: number;
};
export function sakaryaGasDefaults() {
  return {
    projection: sakaryaLandfillScenario().projection as LandfillProjectionInput,
    materials: sakaryaLandfillMaterials(1), potentialMode: 'manual' as const,
    methanePotential: 100, methaneFraction: .5, decayRate: .05, postClosureYears: 50,
    management: {collectionFraction:.75, coverOxidationFraction:.1, energyFractionOfCollected:.8,
      flareDestructionFraction:.99, energyDestructionFraction:.98},
    collectionStartYear:2035,collectionEndYear:2080,
    energy:{...EXAMPLE_ENERGY_ASSUMPTIONS},climate:{...EXAMPLE_CLIMATE_ASSUMPTIONS},
    additionalProjectTCO2ePerYear:0,additionalBaselineTCO2ePerYear:0
  };
}
export function calculateGasScenario(input: GasScenarioInput) {
  if (input.potentialMode !== 'manual' && input.potentialMode !== 'buswell') throw new RangeError('Unknown potential source');
  if (!input.waste.length || input.waste.length > 200) throw new RangeError('Provide 1 to 200 consecutive annual waste rows');
  if (!Number.isInteger(input.postClosureYears) || input.postClosureYears < 0 || input.postClosureYears > 200) throw new RangeError('Post-closure years must be an integer from 0 to 200');
  for(const v of [input.additionalProjectTCO2ePerYear,input.additionalBaselineTCO2ePerYear]) if(!Number.isFinite(v)||v<0) throw new RangeError('Additional emissions must be finite and non-negative');
  const potential = calculateBuswell(input.materials);
  if(potential.totalWetMass<=0) throw new RangeError('Provide a positive representative wet sample mass');
  const methanePotential = input.potentialMode==='buswell' ? potential.methanePotential! : input.methanePotential;
  // If no CH4 potential, use a positive placeholder fraction solely for zero-gas FOD arithmetic.
  // A CH4-only kinetic model cannot represent CO2-only generation.
  if(input.potentialMode==='buswell' && methanePotential===0 && potential.carbonDioxideVolume>0) throw new RangeError('CO2-only Buswell yield cannot be represented by a methane-based FOD model');
  const methaneFraction = input.potentialMode==='buswell' ? (potential.methaneFraction??.5) : input.methaneFraction;
  const gas = projectLandfillGas({legacy_R10:true,waste:input.waste, decayRate:input.decayRate, methanePotential,methaneFraction,
    endYear:input.waste[input.waste.length-1].year+input.postClosureYears});
  const management=projectMethaneManagement({gas:gas.rows,assumptions:input.management,
    collectionStartYear:input.collectionStartYear,collectionEndYear:input.collectionEndYear,
    methaneDensityKgPerM3:input.climate.methaneDensityKgPerM3});
  const energy=projectEnergyRecovery({management:management.rows,assumptions:input.energy,methaneDensityKgPerM3:input.climate.methaneDensityKgPerM3});
  const annualOverrides=energy.rows.map(r=>({year:r.year,additionalProjectTCO2e:input.additionalProjectTCO2ePerYear,additionalBaselineTCO2e:input.additionalBaselineTCO2ePerYear}));
  const climate=projectClimateImpact({energy:energy.rows,assumptions:input.climate,annualOverrides});
  const sensitivities=compareClimateScenarios(energy.rows,[
    {name:'Selected GWP',assumptions:input.climate,annualOverrides},
    {name:'AR6 corrected 2025 GWP100',assumptions:{...input.climate,methaneGwp:BIOGENIC_METHANE_GWP.ar6Corrected2025.years100},annualOverrides},
    {name:'AR6 corrected 2025 GWP20',assumptions:{...input.climate,methaneGwp:BIOGENIC_METHANE_GWP.ar6Corrected2025.years20},annualOverrides},
    {name:'No avoided energy emissions',assumptions:{...input.climate,electricityDisplacementTCO2ePerMWh:0,heatDisplacementTCO2ePerMWh:0},annualOverrides}
  ]);
  const rows=gas.rows.map((g,i)=>({year:g.year,gas:g,management:energy.rows[i].adjustedManagement.volumes,
    energy:energy.rows[i].energy,climate:climate.rows[i],methaneReroutedToFlare:energy.rows[i].methaneReroutedToFlare}));
  const warnings:string[]=[];
  if(input.potentialMode==='manual' && methanePotential>(potential.methanePotential??0)+1e-8) warnings.push('Manual L0 exceeds the selected Buswell sample potential on an assumed common gas-volume basis. Review composition and volume conditions.');
  if(input.collectionStartYear>gas.endYear||input.collectionEndYear<gas.startYear) warnings.push('Collection period does not overlap the modeled years.');
  if(gas.endYear===gas.closureYear) warnings.push('No post-closure years included; the last accepted cohort has not yet contributed to LandGEM generation.');
  if(potential.methaneFraction===null && input.potentialMode==='buswell') warnings.push('No theoretical CH4/CO2 yield; the FOD output is zero.');
  return {potential,gas,energy,climate,rows,sensitivities,warnings};
}
