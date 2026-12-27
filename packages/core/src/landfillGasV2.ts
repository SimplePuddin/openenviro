// V1 stays byte-identical because archived V1–V9 source fingerprints bind it.
import {projectLandfillGas as replay, landgemFirstYearFactor as oldFactor} from './landfillGas.ts';
/**
 * LandGEM 3.02-style first-order landfill methane generation (screening model).
 * Reference: US EPA, LandGEM Version 3.02 User's Guide, EPA-600/R-05/047,
 * Section 1.2 (2005); ENVE307 Sakarya, Section 6.4.2.
 * Waste is wet metric tonnes (Mg); k is 1/year, L0 is m3 CH4/Mg.
 * All volume outputs share the gas-volume reference basis of the supplied L0.
 * Calendar-year labels follow the report: acceptance year contributes first
 * in the next year, using ages 0.0 to 0.9 years (FOD-L10/1).
 * Pass legacy_R10=true to replay archived 0.1 to 1.0 year estimates.
 * This is generated gas, NOT recovered gas, atmospheric emissions, or an
 * exact time integral of the continuous decay curve.
 */
export type LandfillGasWasteYear = { year: number; annualLandfill: number };
export type LandfillGasInput = {
  waste: readonly LandfillGasWasteYear[];
  decayRate: number;
  methanePotential: number;
  methaneFraction?: number;
  endYear?: number;
  legacy_R10?: boolean;
};

function checkYear(year: number) {
  if (!Number.isSafeInteger(year) || year < 1 || year > 9999) {
    throw new RangeError('Year must be an integer between 1 and 9999');
  }
}
function nonnegative(value: number, label: string) {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be finite and non-negative`);
  }
  return value;
}

/**
 * Evaluate the 10 equally weighted age increments of a newly contributing
 * cohort. The recurrence below is algebraically equivalent to the double
 * sum: older contributions are multiplied by exp(-k) each year.
 */
export function landgemFirstYearFactor(decayRate: number, legacy_R10 = false) {
  if (typeof legacy_R10 !== 'boolean') throw new RangeError('Expected boolean legacy_R10');
  const k = nonnegative(decayRate, 'Decay rate');
  let average = 0;
  if (legacy_R10) return oldFactor(k);
  for (let j = 0; j < 10; j++) average += Math.exp(-k * (j / 10)) / 10;
  return nonnegative(k * average, 'First-year generation factor');
}

/**
 * Accept consecutive annual waste masses, including explicit zero-mass years.
 * Directly accepts projectLandfillSchedule(...).rows as the waste array.
 * A nominal 365-day year (8760 hours) is used for equivalent hourly flows.
 * The cumulative output sums modeled annual estimates; it is not an exact
 * integral, nor should its difference from the ultimate potential be treated
 * as a measured remaining gas inventory.
 */
export function projectLandfillGas(input: LandfillGasInput) {
  if (input.legacy_R10 === true) return replay(input);
  const { waste, decayRate, methanePotential, methaneFraction = 0.5 } = input;
  if (!waste.length || waste.length > 9999) throw new RangeError('Provide a non-empty annual waste schedule');
  const k = nonnegative(decayRate, 'Decay rate');
  const l0 = nonnegative(methanePotential, 'Methane potential');
  if (!Number.isFinite(methaneFraction) || methaneFraction <= 0 || methaneFraction > 1) {
    throw new RangeError('Methane volume fraction must be greater than 0 and at most 1');
  }
  let totalAcceptedMass = 0;
  waste.forEach((row, i) => {
    checkYear(row.year);
    if (i > 0 && row.year !== waste[i - 1].year + 1) {
      throw new RangeError('Waste years must be consecutive and chronological');
    }
    totalAcceptedMass = nonnegative(totalAcceptedMass + nonnegative(row.annualLandfill, 'Annual waste mass'), 'Total accepted mass');
  });
  const startYear = waste[0].year;
  const closureYear = waste[waste.length - 1].year;
  const endYear = input.endYear ?? closureYear + 50;
  checkYear(endYear);
  if (endYear < closureYear) throw new RangeError('Projection end year cannot precede closure');

  const ultimateMethanePotential = nonnegative(totalAcceptedMass * l0, 'Ultimate methane potential');
  const firstYearFactor = landgemFirstYearFactor(k, input.legacy_R10);
  const annualDecayFactor = Math.exp(-k);
  let methaneVolume = 0;
  let cumulativeMethaneVolume = 0;
  const rows = Array.from({ length: endYear - startYear + 1 }, (_, index) => {
    const year = startYear + index;
    const acceptedMass = index < waste.length ? waste[index].annualLandfill : 0;
    const previousMass = index > 0 && index <= waste.length ? waste[index - 1].annualLandfill : 0;
    const newContribution = previousMass * l0 * firstYearFactor;
    methaneVolume = nonnegative(methaneVolume * annualDecayFactor + newContribution, 'Annual methane generation');
    const totalGasVolume = nonnegative(methaneVolume / methaneFraction, 'Annual total gas generation');
    const carbonDioxideVolume = totalGasVolume - methaneVolume;
    cumulativeMethaneVolume = nonnegative(cumulativeMethaneVolume + methaneVolume, 'Cumulative modeled methane generation');
    return {
      year, acceptedMass, methaneVolume, carbonDioxideVolume, totalGasVolume,
      methaneVolumePerHour: methaneVolume / 8760,
      carbonDioxideVolumePerHour: carbonDioxideVolume / 8760,
      totalGasVolumePerHour: totalGasVolume / 8760,
      cumulativeMethaneVolume
    };
  });
  // Earliest year wins ties; a zero-output series has no generation peak.
  const highest = rows.reduce((best, row) => row.methaneVolume > best.methaneVolume ? row : best);
  const peak = highest.methaneVolume > 0 ? highest : null;
  return {
    startYear, closureYear, endYear, decayRate: k, methanePotential: l0, methaneFraction,
    totalAcceptedMass, ultimateMethanePotential, firstYearFactor, annualDecayFactor,
    cumulativeMethaneVolume, peak, rows
  };
}
