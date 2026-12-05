/**
 * Screening-level aerobic CHON oxidation, with nitrogen ending as NH3.
 * All material and calculated oxygen/product masses are tonnes/day.
 * Elemental fractions are dry-basis; moisture is wet-basis (0..1).
 * The oxidation fraction is applied uniformly to dry elemental mass.
 * Air is dry air at the user-specified density; no kinetics, nitrification,
 * biomass synthesis, sulfur oxidation, airflow distribution or fan sizing.
 */
import { calculateCompostMix, sakaryaCompostFeed, sakaryaWoodChips } from './compostMix.ts';
import type { CompostMaterial } from './compostMix.ts';

export type AerobicMaterial = CompostMaterial & {
  hydrogenFraction: number;
  oxygenFraction: number;
  oxidationFraction: number;
};

export type AerationSettings = {
  oxygenMassFraction: number;
  airDensity: number; // kg/m3
  airFactor: number; // total air / stoichiometric air, >=1
  deliveryHours: number; // hours per day, (0,24]
};

export const defaultAerationSettings: Readonly<AerationSettings> = Object.freeze({
  oxygenMassFraction: 0.2315,
  airDensity: 1.204,
  airFactor: 2,
  deliveryHours: 24
});

const atomic = { C: 12.01, H: 1.008, O: 16, N: 14.01 };
const fraction = (v: number) => Number.isFinite(v) && v >= 0 && v <= 1;
const finite = (values: number[]) => {
  if (!values.every(Number.isFinite)) throw new RangeError('Result exceeds model limits');
};

export function calculateCompostAeration(materials: AerobicMaterial[],
  settings: AerationSettings = defaultAerationSettings) {
  const { oxygenMassFraction, airDensity, airFactor, deliveryHours } = settings;
  if (!fraction(oxygenMassFraction) || oxygenMassFraction === 0 ||
      !Number.isFinite(airDensity) || airDensity <= 0 ||
      !Number.isFinite(airFactor) || airFactor < 1 ||
      !Number.isFinite(deliveryHours) || deliveryHours <= 0 || deliveryHours > 24) {
    throw new RangeError('Invalid dry-air properties, air factor or delivery hours');
  }
  const mix = calculateCompostMix(materials);
  const components = materials.map((m, i) => {
    if (![m.hydrogenFraction, m.oxygenFraction, m.oxidationFraction].every(fraction)) {
      throw new RangeError('Elemental and oxidation fractions must be between 0 and 1');
    }
    if (m.carbonFraction + m.hydrogenFraction + m.oxygenFraction + m.nitrogenFraction > 1 + 1e-12) {
      throw new RangeError('CHON fractions cannot exceed dry mass');
    }
    const dryMass = mix.components[i].dryMass;
    const oxidizedDryMassProxy = dryMass * m.oxidationFraction;
    const carbonMass = oxidizedDryMassProxy * m.carbonFraction;
    const hydrogenMass = oxidizedDryMassProxy * m.hydrogenFraction;
    const oxygenMass = oxidizedDryMassProxy * m.oxygenFraction;
    const nitrogenMass = oxidizedDryMassProxy * m.nitrogenFraction;
    // tonnes -> kg -> kmol of atoms (not molecules).
    const c = carbonMass / atomic.C * 1000;
    const h = hydrogenMass / atomic.H * 1000;
    const o = oxygenMass / atomic.O * 1000;
    const n = nitrogenMass / atomic.N * 1000;
    const rawO2 = c + (h - 3 * n) / 4 - o / 2;
    finite([c, h, o, n, rawO2]);
    const tolerance = 1e-12 * Math.max(c, h, o, n);
    if (rawO2 < -tolerance) {
      throw new RangeError(`Negative oxygen demand for ${m.name}: outside the CHON oxidation model`);
    }
    const oxygenDemandKmol = Math.max(0, rawO2);
    const oxygenDemand = oxygenDemandKmol * 32 / 1000;
    const carbonDioxide = c * (atomic.C + 2 * atomic.O) / 1000;
    const ammonia = n * (atomic.N + 3 * atomic.H) / 1000;
    // Signed net reaction water; negative indicates stoichiometric consumption.
    // This is not a prediction of pile moisture or evaporation.
    const netReactionWater = ((h - 3 * n) / 2) * (2 * atomic.H + atomic.O) / 1000;
    finite([oxygenDemand, carbonDioxide, ammonia, netReactionWater]);
    return { name: mix.components[i].name, wetMass: m.wetMass, dryMass,
      oxidationFraction: m.oxidationFraction, oxidizedDryMassProxy,
      carbonMass, hydrogenMass, oxygenMass, nitrogenMass,
      oxygenDemandKmol, oxygenDemand, carbonDioxide, ammonia, netReactionWater };
  });
  const sum = (key: 'oxidizedDryMassProxy' | 'carbonMass' | 'hydrogenMass' | 'oxygenMass' |
    'nitrogenMass' | 'oxygenDemandKmol' | 'oxygenDemand' | 'carbonDioxide' | 'ammonia' | 'netReactionWater') =>
    components.reduce((total, row) => total + row[key], 0);
  const oxidizedDryMassProxy = sum('oxidizedDryMassProxy');
  const oxidizedCHONMass = sum('carbonMass') + sum('hydrogenMass') + sum('oxygenMass') + sum('nitrogenMass');
  const oxygenDemandKmol = sum('oxygenDemandKmol');
  const oxygenDemand = sum('oxygenDemand');
  const carbonDioxide = sum('carbonDioxide');
  const ammonia = sum('ammonia');
  const netReactionWater = sum('netReactionWater');
  const stoichiometricAirMass = oxygenDemand / oxygenMassFraction; // t/day
  const stoichiometricAirVolume = stoichiometricAirMass / airDensity * 1000; // m3/day
  const designAirMass = stoichiometricAirMass * airFactor;
  const designAirVolume = stoichiometricAirVolume * airFactor;
  const equivalentHourlyAirVolume = designAirVolume / deliveryHours;
  const reactionMassBalanceError = oxidizedCHONMass + oxygenDemand - carbonDioxide - ammonia - netReactionWater;
  finite([oxidizedDryMassProxy, oxidizedCHONMass, oxygenDemandKmol, oxygenDemand,
    carbonDioxide, ammonia, netReactionWater, stoichiometricAirMass, stoichiometricAirVolume,
    designAirMass, designAirVolume, equivalentHourlyAirVolume, reactionMassBalanceError]);
  return { components, totalWetMass: mix.totalWetMass, totalDryMass: mix.totalDryMass,
    oxidizedDryMassProxy, oxidizedCHONMass, oxygenDemandKmol, oxygenDemand,
    carbonDioxide, ammonia, netReactionWater, reactionMassBalanceError,
    stoichiometricAirMass, stoichiometricAirVolume, designAirMass, designAirVolume,
    equivalentHourlyAirVolume };
}

/**
 * ENVE307 Sakarya Sections 5.3-5.4. Feed properties are case-study assumptions.
 * Ash/others default to the upper sensitivity case; full wood oxidation is
 * a deliberately conservative case, not measured degradation in 60 days.
 * Food and paper wet-basis factors are applied to dry CHON as a proxy.
 */
export function sakaryaAerobicMaterials(feedMass: number, woodMass: number,
  ashOxidation = 0.5, woodOxidation = 1): AerobicMaterial[] {
  if (!fraction(ashOxidation) || !fraction(woodOxidation)) {
    throw new RangeError('Oxidation fractions must be between 0 and 1');
  }
  const [food, paper, ash] = sakaryaCompostFeed(feedMass);
  return [
    { ...food, hydrogenFraction: 0.064, oxygenFraction: 0.376, oxidationFraction: 0.82 },
    { ...paper, hydrogenFraction: 0.06, oxygenFraction: 0.44, oxidationFraction: 0.5 },
    { ...ash, hydrogenFraction: 0.06, oxygenFraction: 0.35, oxidationFraction: ashOxidation },
    { ...sakaryaWoodChips(woodMass), hydrogenFraction: 0.06, oxygenFraction: 0.443, oxidationFraction: woodOxidation }
  ];
}
