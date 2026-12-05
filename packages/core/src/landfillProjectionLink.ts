/** Explicit reference-year connection between Waste Lab and landfill projections. */
export type LandfillProjectionSource = 'manual' | 'waste-lab';
export type WasteProjectionSnapshot = {
  population: number;
  wasteRate: number;
  recyclingFraction: number;
  compostFractionOfResidual: number;
};
export type ManualProjectionBasis = {
  baseYear: string;
  population: string;
  wasteRate: string;
  recycling: string;
  compost: string;
};
export type LandfillProjectionBasis = {
  baseYear: number;
  basePopulation: number;
  baseWasteRate: number;
  recyclingFraction: number;
  compostFractionOfResidual: number;
};
function numeric(raw: string, label: string): number {
  if (!raw.trim() || !Number.isFinite(Number(raw))) throw new RangeError(`Enter a finite ${label}.`);
  return Number(raw);
}
export function resolveLandfillProjectionBasis(
  source: LandfillProjectionSource,
  manual: ManualProjectionBasis,
  snapshot: WasteProjectionSnapshot | null,
  linkedReferenceYear: string
): LandfillProjectionBasis {
  let basis: LandfillProjectionBasis;
  if (source === 'manual') {
    basis = {
      baseYear: numeric(manual.baseYear, 'population base year'),
      basePopulation: numeric(manual.population, 'base population'),
      baseWasteRate: numeric(manual.wasteRate, 'base waste rate'),
      recyclingFraction: numeric(manual.recycling, 'recycling percentage') / 100,
      compostFractionOfResidual: numeric(manual.compost, 'compost percentage') / 100
    };
  } else if (source === 'waste-lab') {
    if (snapshot === null) throw new RangeError('Correct the Waste Lab inputs first.');
    if (!linkedReferenceYear.trim()) throw new RangeError('Enter the reference year of the Waste Lab population. No year is inferred.');
    basis = {
      baseYear: numeric(linkedReferenceYear, 'Waste Lab reference year'),
      basePopulation: snapshot.population,
      baseWasteRate: snapshot.wasteRate,
      recyclingFraction: snapshot.recyclingFraction,
      compostFractionOfResidual: snapshot.compostFractionOfResidual
    };
  } else {
    throw new RangeError('Unknown landfill projection source.');
  }
  if (!Number.isSafeInteger(basis.baseYear) || basis.baseYear < 1 || basis.baseYear > 9999) throw new RangeError('Reference year must be an integer from 1 to 9999.');
  for (const v of [basis.basePopulation, basis.baseWasteRate]) {
    if (!Number.isFinite(v) || v < 0) throw new RangeError('Base population and waste rate must be finite and non-negative.');
  }
  for (const f of [basis.recyclingFraction, basis.compostFractionOfResidual]) {
    if (!Number.isFinite(f) || f < 0 || f > 1) throw new RangeError('Recycling and compost fractions must be between 0 and 1.');
  }
  return basis;
}
