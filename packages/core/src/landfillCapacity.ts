/**
 * Planning-level landfill airspace accounting.
 * Mass: metric tonnes; density: t/m3; volume: m3.
 * Cover fraction is relative to compacted WASTE volume, not gross airspace.
 * Reserve fraction is relative to occupied (waste + cover) volume.
 * Reserve is a design allowance, not a material stream or consumed volume.
 * No settlement credit, liner displacement or final-cap geometry is modelled.
 */
export type LandfillCapacityInput = {
  annualLandfill: number;
  compactedDensity: number;
  coverFractionOfWasteVolume: number;
};

export type LandfillCapacityYear = LandfillCapacityInput & { year: number };

export type LandfillCapacityOptions = {
  reserveFraction?: number;
  availableAirspace?: number;
};

function nonnegative(value: number, label: string) {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be finite and non-negative`);
  }
  return value;
}

function positive(value: number, label: string) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be finite and positive`);
  }
  return value;
}

function product(a: number, b: number, label: string) {
  const result = nonnegative(a * b, label);
  if (a > 0 && b > 0 && result === 0) {
    throw new RangeError(`${label} is below numerical resolution`);
  }
  return result;
}

/** Convert an accepted waste mass into occupied airspace. */
export function calculateLandfillCapacity(input: LandfillCapacityInput) {
  const { annualLandfill, compactedDensity, coverFractionOfWasteVolume } = input;
  nonnegative(annualLandfill, "Accepted waste mass");
  positive(compactedDensity, "Compacted waste density");
  // This ratio is cover/waste, so it is not bounded above by one.
  nonnegative(coverFractionOfWasteVolume, "Cover-to-waste volume ratio");

  const wasteVolume = nonnegative(annualLandfill / compactedDensity, "Compacted waste volume");
  if (annualLandfill > 0 && wasteVolume === 0) {
    throw new RangeError("Waste volume is below numerical resolution");
  }
  const coverVolume = product(wasteVolume, coverFractionOfWasteVolume, "Cover soil volume");
  const occupiedVolume = nonnegative(wasteVolume + coverVolume, "Occupied airspace");

  return {
    annualLandfill, compactedDensity, coverFractionOfWasteVolume,
    wasteVolume, coverVolume, occupiedVolume,
    coverFractionOfOccupiedVolume: occupiedVolume > 0 ? coverVolume / occupiedVolume : null
  };
}

/** Ordered consecutive annual rows; each year may use its own density and cover ratio. */
export function calculateLandfillCapacitySchedule(
  inputs: readonly LandfillCapacityYear[],
  options: LandfillCapacityOptions = {}
) {
  const { reserveFraction = 0, availableAirspace } = options;
  nonnegative(reserveFraction, "Design reserve ratio");
  if (availableAirspace !== undefined) nonnegative(availableAirspace, "Available airspace");
  if (inputs.length === 0 || inputs.length > 9999) {
    throw new RangeError("Provide a non-empty annual capacity schedule");
  }

  let cumulativeMass = 0;
  let cumulativeWasteVolume = 0;
  let cumulativeCoverVolume = 0;
  let previousYear: number | undefined;
  const rows = inputs.map(input => {
    const { year } = input;
    if (!Number.isSafeInteger(year) || year < 1 || year > 9999 ||
        (previousYear !== undefined && year !== previousYear + 1)) {
      throw new RangeError("Years must be valid, consecutive and in chronological order");
    }
    previousYear = year;
    const r = calculateLandfillCapacity(input);
    cumulativeMass = nonnegative(cumulativeMass + r.annualLandfill, "Cumulative waste mass");
    cumulativeWasteVolume = nonnegative(cumulativeWasteVolume + r.wasteVolume, "Cumulative waste volume");
    cumulativeCoverVolume = nonnegative(cumulativeCoverVolume + r.coverVolume, "Cumulative cover volume");
    const cumulativeOccupiedVolume = nonnegative(cumulativeWasteVolume + cumulativeCoverVolume, "Cumulative occupied airspace");
    return { year, ...r, cumulativeMass, cumulativeWasteVolume, cumulativeCoverVolume, cumulativeOccupiedVolume };
  });

  const occupiedVolume = rows[rows.length - 1].cumulativeOccupiedVolume;
  const reserveVolume = product(occupiedVolume, reserveFraction, "Design reserve volume");
  const targetAirspace = nonnegative(occupiedVolume + reserveVolume, "Target design airspace");
  const occupiedAirspaceMargin = availableAirspace === undefined ? null : availableAirspace - occupiedVolume;
  const targetAirspaceMargin = availableAirspace === undefined ? null : availableAirspace - targetAirspace;
  const capacityAdequate = occupiedAirspaceMargin === null ? null : occupiedAirspaceMargin >= 0;
  const targetAdequate = targetAirspaceMargin === null ? null : targetAirspaceMargin >= 0;
  const actualReserveFraction = availableAirspace === undefined || occupiedVolume === 0
    ? null : (availableAirspace - occupiedVolume) / occupiedVolume;
  if (actualReserveFraction !== null && !Number.isFinite(actualReserveFraction)) {
    throw new RangeError("Available airspace ratio exceeds numerical limits");
  }

  return {
    startYear: rows[0].year,
    endYear: rows[rows.length - 1].year,
    rows,
    totalLandfillMass: cumulativeMass,
    wasteVolume: cumulativeWasteVolume,
    coverVolume: cumulativeCoverVolume,
    occupiedVolume,
    reserveFraction,
    reserveVolume,
    targetAirspace,
    availableAirspace: availableAirspace ?? null,
    occupiedAirspaceMargin,
    targetAirspaceMargin,
    capacityAdequate,
    targetAdequate,
    actualReserveFraction
  };
}
