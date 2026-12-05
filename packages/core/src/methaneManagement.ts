/**
 * Annual landfill methane management screening model.
 * Reference: EPA GHGRP Subpart HH, explanation of HH-8 (uncollected methane
 * subject to cover oxidation; collected but undestroyed methane emitted).
 * https://www.epa.gov/ghgreporting/subpart-hh-municipal-solid-waste-landfills
 * Not a regulatory reporting calculator or an equipment sizing model.
 * All methane volumes retain the reference conditions of the supplied gas
 * generation model. Convert to mass only with a density on the same basis.
 */
export type MethaneManagementAssumptions = {
  /** Effective annual fraction of generated methane collected (includes uptime). */
  collectionFraction: number;
  /** Fraction of uncollected methane oxidized in the cover. */
  coverOxidationFraction: number;
  /** Fraction of collected methane sent to energy equipment; remainder to flare. */
  energyFractionOfCollected: number;
  /** Effective destruction fraction, including unavailability and methane slip. */
  flareDestructionFraction: number;
  energyDestructionFraction: number;
};
export type MethaneGasYear = { year: number; methaneVolume: number };
export type MethaneManagementChange = {
  year: number;
  assumptions: Partial<MethaneManagementAssumptions>;
};
export type MethaneManagementInput = {
  /** Directly accepts projectLandfillGas(...).rows. */
  gas: readonly MethaneGasYear[];
  assumptions: MethaneManagementAssumptions;
  /** Inclusive bounds; absent bounds impose no restriction. */
  collectionStartYear?: number;
  collectionEndYear?: number;
  /** Changes take effect in the stated year and persist until changed again. */
  changes?: readonly MethaneManagementChange[];
  /** kg CH4/m3, at the same temperature/pressure basis as methaneVolume. */
  methaneDensityKgPerM3?: number;
};
export type MethaneFlows = {
  generatedMethane: number;
  collectedMethane: number;
  uncollectedMethane: number;
  oxidizedMethane: number;
  fugitiveMethane: number;
  energyFeedMethane: number;
  flareFeedMethane: number;
  energyDestroyedMethane: number;
  flareDestroyedMethane: number;
  energySlipMethane: number;
  flareSlipMethane: number;
  destroyedMethane: number;
  collectedSlipMethane: number;
  emittedMethane: number;
  baselineEmittedMethane: number;
  avoidedMethane: number;
};
const assumptionKeys = [
  'collectionFraction', 'coverOxidationFraction', 'energyFractionOfCollected',
  'flareDestructionFraction', 'energyDestructionFraction'
] as const;
const flowKeys = [
  'generatedMethane', 'collectedMethane', 'uncollectedMethane', 'oxidizedMethane',
  'fugitiveMethane', 'energyFeedMethane', 'flareFeedMethane', 'energyDestroyedMethane',
  'flareDestroyedMethane', 'energySlipMethane', 'flareSlipMethane', 'destroyedMethane',
  'collectedSlipMethane', 'emittedMethane', 'baselineEmittedMethane', 'avoidedMethane'
] as const;
function finite(n: number, label: string) {
  if (!Number.isFinite(n)) throw new RangeError(`${label} must be finite`);
  return n;
}
function nonnegative(n: number, label: string) {
  if (finite(n, label) < 0) throw new RangeError(`${label} must be non-negative`);
  return n;
}
function yearCheck(year: number) {
  if (!Number.isSafeInteger(year) || year < 1 || year > 9999) {
    throw new RangeError('Year must be an integer between 1 and 9999');
  }
}
function validateAssumptions(a: MethaneManagementAssumptions) {
  for (const key of assumptionKeys) {
    if (!Number.isFinite(a[key]) || a[key] < 0 || a[key] > 1) {
      throw new RangeError(`${key} must be a fraction between 0 and 1`);
    }
  }
}
function validateDensity(density?: number) {
  if (density !== undefined && (!Number.isFinite(density) || density <= 0)) {
    throw new RangeError('Methane density must be finite and positive');
  }
}
function toTonnes(flows: MethaneFlows, density?: number): MethaneFlows | null {
  if (density === undefined) return null;
  const out = { ...flows };
  for (const key of flowKeys) out[key] = finite(flows[key] / 1000 * density, `Methane mass: ${key}`);
  return out;
}

/** All outputs are methane volumes, not total landfill gas. The terminal
 * balance is generated = oxidized + destroyed + emitted (within roundoff).
 * Baseline keeps cover oxidation unchanged but disables collection. Avoided
 * methane can be negative when collection bypasses oxidation and destroys too
 * little methane. No methane is counted as destroyed merely for being routed
 * to energy equipment. */
export function calculateMethaneManagement(methaneVolume: number, assumptions: MethaneManagementAssumptions, methaneDensityKgPerM3?: number) {
  const generatedMethane = nonnegative(methaneVolume, 'Generated methane');
  validateAssumptions(assumptions);
  validateDensity(methaneDensityKgPerM3);
  const collectedMethane = generatedMethane * assumptions.collectionFraction;
  const uncollectedMethane = generatedMethane - collectedMethane;
  const oxidizedMethane = uncollectedMethane * assumptions.coverOxidationFraction;
  const fugitiveMethane = uncollectedMethane - oxidizedMethane;
  const energyFeedMethane = collectedMethane * assumptions.energyFractionOfCollected;
  const flareFeedMethane = collectedMethane - energyFeedMethane;
  const energyDestroyedMethane = energyFeedMethane * assumptions.energyDestructionFraction;
  const flareDestroyedMethane = flareFeedMethane * assumptions.flareDestructionFraction;
  const energySlipMethane = energyFeedMethane - energyDestroyedMethane;
  const flareSlipMethane = flareFeedMethane - flareDestroyedMethane;
  const destroyedMethane = finite(energyDestroyedMethane + flareDestroyedMethane, 'Destroyed methane');
  const collectedSlipMethane = finite(energySlipMethane + flareSlipMethane, 'Collected methane slip');
  const emittedMethane = finite(fugitiveMethane + collectedSlipMethane, 'Emitted methane');
  const baselineEmittedMethane = generatedMethane - generatedMethane * assumptions.coverOxidationFraction;
  const avoidedMethane = baselineEmittedMethane - emittedMethane;
  const volumes: MethaneFlows = {
    generatedMethane, collectedMethane, uncollectedMethane, oxidizedMethane, fugitiveMethane,
    energyFeedMethane, flareFeedMethane, energyDestroyedMethane, flareDestroyedMethane,
    energySlipMethane, flareSlipMethane, destroyedMethane, collectedSlipMethane, emittedMethane,
    baselineEmittedMethane, avoidedMethane
  };
  return {
    volumes, massTonnes: toTonnes(volumes, methaneDensityKgPerM3),
    emittedFraction: generatedMethane > 0 ? emittedMethane / generatedMethane : null,
    avoidedFractionOfBaseline: baselineEmittedMethane > 0 ? avoidedMethane / baselineEmittedMethane : null
  };
}

/** Apply annual operating assumptions to a chronological FOD gas projection.
 * A scheduled change may precede the first modeled year but may not be after
 * the last modeled year. Changes remain active across the collection bounds;
 * outside those bounds only collection is disabled, not cover oxidation.
 * Nominal 8760-hour equivalents are not equipment design flow rates. */
export function projectMethaneManagement(input: MethaneManagementInput) {
  const { gas, assumptions, collectionStartYear, collectionEndYear, changes = [], methaneDensityKgPerM3 } = input;
  if (!gas.length || gas.length > 9999) throw new RangeError('Provide a non-empty gas schedule');
  validateAssumptions(assumptions);
  validateDensity(methaneDensityKgPerM3);
  if (collectionStartYear !== undefined) yearCheck(collectionStartYear);
  if (collectionEndYear !== undefined) yearCheck(collectionEndYear);
  if (collectionStartYear !== undefined && collectionEndYear !== undefined && collectionEndYear < collectionStartYear) {
    throw new RangeError('Collection end cannot precede collection start');
  }
  gas.forEach((row, i) => {
    yearCheck(row.year);
    if (i > 0 && row.year !== gas[i - 1].year + 1) throw new RangeError('Gas years must be consecutive and chronological');
    nonnegative(row.methaneVolume, 'Generated methane');
  });
  const endYear = gas[gas.length - 1].year;
  let validated = { ...assumptions };
  changes.forEach((change, i) => {
    yearCheck(change.year);
    if (change.year > endYear || (i > 0 && change.year <= changes[i - 1].year)) {
      throw new RangeError('Changes must be unique, chronological and not after projection end');
    }
    for (const key of Object.keys(change.assumptions)) {
      if (!(assumptionKeys as readonly string[]).includes(key)) throw new RangeError(`Unknown assumption: ${key}`);
    }
    validated = { ...validated, ...change.assumptions };
    validateAssumptions(validated);
  });
  const totals = calculateMethaneManagement(0, assumptions).volumes;
  let active = { ...assumptions };
  let nextChange = 0;
  const rows = gas.map(row => {
    while (nextChange < changes.length && changes[nextChange].year <= row.year) {
      active = { ...active, ...changes[nextChange].assumptions };
      nextChange++;
    }
    const collectionActive = (collectionStartYear === undefined || row.year >= collectionStartYear)
      && (collectionEndYear === undefined || row.year <= collectionEndYear);
    const effectiveAssumptions = { ...active, collectionFraction: collectionActive ? active.collectionFraction : 0 };
    const result = calculateMethaneManagement(row.methaneVolume, effectiveAssumptions, methaneDensityKgPerM3);
    for (const key of flowKeys) totals[key] = finite(totals[key] + result.volumes[key], `Cumulative ${key}`);
    return {
      year: row.year, collectionActive, effectiveAssumptions, ...result,
      collectedMethanePerHour: result.volumes.collectedMethane / 8760,
      energyFeedMethanePerHour: result.volumes.energyFeedMethane / 8760,
      emittedMethanePerHour: result.volumes.emittedMethane / 8760,
      cumulativeEmittedMethane: totals.emittedMethane
    };
  });
  const highest = rows.reduce((best, row) => row.volumes.emittedMethane > best.volumes.emittedMethane ? row : best);
  return {
    startYear: gas[0].year, endYear, rows, totals,
    totalMassTonnes: toTonnes(totals, methaneDensityKgPerM3),
    peakEmissions: highest.volumes.emittedMethane > 0 ? highest : null,
    avoidedFractionOfBaseline: totals.baselineEmittedMethane > 0 ? totals.avoidedMethane / totals.baselineEmittedMethane : null
  };
}
