/**
 * Screening-level ultimate CH4/CO2 potential from biodegradable CHON.
 * Based on the nitrogen-inclusive Buswell balance, excluding sulfur.
 * Wet and dry masses are metric tonnes (any common batch or time basis).
 * Elemental fractions are dry-basis; moisture is wet-basis; all fractions 0..1.
 * Gas volumes use ideal dry gas at 0 C and 1 atm (22.414 m3/kmol by default).
 * This is NOT a generation rate, measured methane yield, or collected gas.
 * See ENVE307 Sakarya Sections 5.2-5.4 and 6.4.1 (Tables 5.2, 5.3, 6.5).
 */
import { calculateCompostMix, sakaryaCompostFeed } from './compostMix.ts';
import type { CompostMaterial } from './compostMix.ts';

export type BuswellMaterial = CompostMaterial & {
  hydrogenFraction: number;
  oxygenFraction: number;
  biodegradationFraction: number;
};

export const normalMolarVolume = 22.414; // Nm3/kmol, 0 C, 1 atm
const atomic = { C: 12.01, H: 1.008, O: 16, N: 14.01 };
const fraction = (v: number) => Number.isFinite(v) && v >= 0 && v <= 1;
function finite(values: number[]) {
  if (!values.every(Number.isFinite)) throw new RangeError('Result exceeds model limits');
}

/**
 * Computes per-material and total potential. The biodegradable fraction is
 * a uniform dry-element conversion proxy, not a kinetic rate or VS measurement.
 * The reported gas fraction includes CH4 and CO2 only; NH3 is a stoichiometric
 * product, not a prediction of gas-phase ammonia. Net reaction water is signed:
 * positive = required by reaction; negative = produced. No moisture feasibility
 * or dissolved gas correction is imposed.
 */
export function calculateBuswell(materials: BuswellMaterial[]) {
  const mix = calculateCompostMix(materials);
  const components = materials.map((m, i) => {
    if (![m.hydrogenFraction, m.oxygenFraction, m.biodegradationFraction].every(fraction)) {
      throw new RangeError('Elemental and biodegradation fractions must be between 0 and 1');
    }
    if (m.carbonFraction + m.hydrogenFraction + m.oxygenFraction + m.nitrogenFraction > 1 + 1e-12) {
      throw new RangeError('CHON fractions cannot exceed dry mass');
    }
    const dryMass = mix.components[i].dryMass;
    const biodegradableDryMassProxy = dryMass * m.biodegradationFraction;
    const carbonMass = biodegradableDryMassProxy * m.carbonFraction;
    const hydrogenMass = biodegradableDryMassProxy * m.hydrogenFraction;
    const oxygenMass = biodegradableDryMassProxy * m.oxygenFraction;
    const nitrogenMass = biodegradableDryMassProxy * m.nitrogenFraction;
    const a = carbonMass / atomic.C * 1000;
    const b = hydrogenMass / atomic.H * 1000;
    const c = oxygenMass / atomic.O * 1000;
    const d = nitrogenMass / atomic.N * 1000;
    const rawMethane = a / 2 + b / 8 - c / 4 - 3 * d / 8;
    const rawCarbonDioxide = a / 2 - b / 8 + c / 4 + 3 * d / 8;
    const waterKmol = a - b / 4 - c / 2 + 3 * d / 4;
    finite([a, b, c, d, rawMethane, rawCarbonDioxide, waterKmol]);
    const tolerance = 1e-12 * Math.max(a, b, c, d);
    if (rawMethane < -tolerance || rawCarbonDioxide < -tolerance) {
      throw new RangeError(`Negative gas yield for ${m.name}: outside the CHON Buswell model`);
    }
    const methaneKmol = Math.max(0, rawMethane);
    const carbonDioxideKmol = Math.max(0, rawCarbonDioxide);
    const ammoniaKmol = d;
    const methaneVolume = methaneKmol * normalMolarVolume;
    const carbonDioxideVolume = carbonDioxideKmol * normalMolarVolume;
    const methaneMass = methaneKmol * (atomic.C + 4 * atomic.H) / 1000;
    const carbonDioxideMass = carbonDioxideKmol * (atomic.C + 2 * atomic.O) / 1000;
    const ammoniaMass = ammoniaKmol * (atomic.N + 3 * atomic.H) / 1000;
    const netWaterDemand = waterKmol * (2 * atomic.H + atomic.O) / 1000;
    const biodegradableCHONMass = carbonMass + hydrogenMass + oxygenMass + nitrogenMass;
    const reactionMassBalanceError = biodegradableCHONMass + netWaterDemand - methaneMass - carbonDioxideMass - ammoniaMass;
    const totalGasVolume = methaneVolume + carbonDioxideVolume;
    finite([methaneVolume, carbonDioxideVolume, methaneMass, carbonDioxideMass, ammoniaMass,
      netWaterDemand, biodegradableCHONMass, reactionMassBalanceError, totalGasVolume]);
    return { name: mix.components[i].name, wetMass: m.wetMass, dryMass,
      biodegradationFraction: m.biodegradationFraction, biodegradableDryMassProxy,
      biodegradableCHONMass, carbonMass, hydrogenMass, oxygenMass, nitrogenMass,
      carbonKmol: a, hydrogenKmol: b, oxygenKmol: c, nitrogenKmol: d,
      methaneKmol, carbonDioxideKmol, ammoniaKmol, waterKmol,
      methaneVolume, carbonDioxideVolume, totalGasVolume,
      methaneMass, carbonDioxideMass, ammoniaMass, netWaterDemand, reactionMassBalanceError };
  });
  type SumKey = Exclude<keyof typeof components[number], 'name' | 'biodegradationFraction'>;
  const sum = (key: SumKey) => components.reduce((total, row) => total + row[key], 0);
  const totalWetMass = mix.totalWetMass;
  const totalDryMass = mix.totalDryMass;
  const biodegradableDryMassProxy = sum('biodegradableDryMassProxy');
  const biodegradableCHONMass = sum('biodegradableCHONMass');
  const carbonKmol = sum('carbonKmol');
  const hydrogenKmol = sum('hydrogenKmol');
  const oxygenKmol = sum('oxygenKmol');
  const nitrogenKmol = sum('nitrogenKmol');
  const methaneKmol = sum('methaneKmol');
  const carbonDioxideKmol = sum('carbonDioxideKmol');
  const ammoniaKmol = sum('ammoniaKmol');
  const methaneVolume = sum('methaneVolume');
  const carbonDioxideVolume = sum('carbonDioxideVolume');
  const totalGasVolume = methaneVolume + carbonDioxideVolume;
  const methaneMass = sum('methaneMass');
  const carbonDioxideMass = sum('carbonDioxideMass');
  const ammoniaMass = sum('ammoniaMass');
  const netWaterDemand = sum('netWaterDemand');
  const reactionMassBalanceError = biodegradableCHONMass + netWaterDemand - methaneMass - carbonDioxideMass - ammoniaMass;
  finite([biodegradableDryMassProxy, biodegradableCHONMass, carbonKmol, hydrogenKmol, oxygenKmol, nitrogenKmol,
    methaneKmol, carbonDioxideKmol, ammoniaKmol, methaneVolume, carbonDioxideVolume, totalGasVolume,
    methaneMass, carbonDioxideMass, ammoniaMass, netWaterDemand, reactionMassBalanceError]);
  const methanePotential = totalWetMass > 0 ? methaneVolume / totalWetMass : null;
  const carbonDioxidePotential = totalWetMass > 0 ? carbonDioxideVolume / totalWetMass : null;
  const totalGasPotential = totalWetMass > 0 ? totalGasVolume / totalWetMass : null;
  const methaneFraction = totalGasVolume > 0 ? methaneVolume / totalGasVolume : null;
  finite([methanePotential ?? 0, carbonDioxidePotential ?? 0, totalGasPotential ?? 0, methaneFraction ?? 0]);
  return { components, totalWetMass, totalDryMass, biodegradableDryMassProxy, biodegradableCHONMass,
    carbonKmol, hydrogenKmol, oxygenKmol, nitrogenKmol, methaneKmol, carbonDioxideKmol, ammoniaKmol,
    methaneVolume, carbonDioxideVolume, totalGasVolume, methaneMass, carbonDioxideMass, ammoniaMass,
    netWaterDemand, reactionMassBalanceError, methanePotential, carbonDioxidePotential, totalGasPotential,
    methaneFraction };
}

/**
 * ENVE307 residual waste preset, no wood chips or compost product.
 * Food and paper factors are screening assumptions (wet-basis indicators
 * applied to dry CHON); ash/others 0..0.5 is the report's uncertainty range.
 */
export function sakaryaLandfillMaterials(wetMass: number, ashBiodegradability = 0.5): BuswellMaterial[] {
  if (!fraction(ashBiodegradability)) throw new RangeError('Ash biodegradation fraction must be between 0 and 1');
  const [food, paper, ash] = sakaryaCompostFeed(wetMass);
  return [
    { ...food, hydrogenFraction: 0.064, oxygenFraction: 0.376, biodegradationFraction: 0.82 },
    { ...paper, hydrogenFraction: 0.06, oxygenFraction: 0.44, biodegradationFraction: 0.5 },
    { ...ash, hydrogenFraction: 0.06, oxygenFraction: 0.35, biodegradationFraction: ashBiodegradability }
  ];
}
