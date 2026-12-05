import { calculateLandfillGeometry } from "./landfillGeometry.ts";

/**
 * Inverse, planning-level sizing of a rectangular above-grade mound.
 * Units: m, m2, m3. Aspect ratio = base length / base width.
 * Reserve and support allowances are fractions, not percentages.
 * Height and slope are fixed geometric assumptions, not stability checks.
 */
export type LandfillSizingInput = {
  occupiedVolume: number;
  height: number;
  sideSlope: number;
  aspectRatio: number;
  reserveFraction?: number;
  supportAreaFraction?: number;
  dimensionIncrement?: number;
  maxSiteArea?: number;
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

function roundUp(value: number, increment: number, snap: boolean) {
  if (increment === 0) return value;
  const q = value / increment;
  if (!Number.isFinite(q) || q > Number.MAX_SAFE_INTEGER) {
    throw new RangeError("Dimension grid exceeds numerical limits");
  }
  const nearest = Math.round(q);
  const onGrid = snap && nearest > 0 &&
    Math.abs(q - nearest) <= 4 * Number.EPSILON * Math.max(1, q);
  let units = Math.max(1, onGrid ? nearest : Math.ceil(q));
  // Without snapping, never round a dimension below its input value.
  if (!snap && units * increment < value) units++;
  if (!Number.isSafeInteger(units)) throw new RangeError("Dimension grid exceeds numerical limits");
  return positive(units * increment, "Rounded dimension");
}

export function calculateLandfillSizing(input: LandfillSizingInput) {
  const {
    occupiedVolume, height, sideSlope, aspectRatio,
    reserveFraction = 0, supportAreaFraction = 0,
    dimensionIncrement = 0, maxSiteArea
  } = input;
  nonnegative(occupiedVolume, "Occupied volume");
  positive(height, "Mound height");
  nonnegative(sideSlope, "Slope ratio");
  positive(aspectRatio, "Base length-to-width ratio");
  nonnegative(reserveFraction, "Reserve fraction");
  nonnegative(supportAreaFraction, "Support area fraction");
  nonnegative(dimensionIncrement, "Dimension increment");
  if (maxSiteArea !== undefined) nonnegative(maxSiteArea, "Maximum site area");

  const reserveVolume = nonnegative(occupiedVolume * reserveFraction, "Target reserve volume");
  const targetAirspace = nonnegative(occupiedVolume + reserveVolume, "Target airspace");
  const common = { occupiedVolume, height, sideSlope, aspectRatio, reserveFraction,
    supportAreaFraction, dimensionIncrement, reserveVolume, targetAirspace,
    maxSiteArea: maxSiteArea ?? null };

  // Zero demand means no mound is required; do not size an unnecessary site.
  if (targetAirspace === 0) {
    return { ...common, continuousGeometry: null, geometry: null,
      minimumGeometryGoverns: false, grossVolume: 0, totalSiteArea: 0,
      achievedAspectRatio: null, occupiedMargin: 0, targetMargin: 0,
      actualReserveFraction: null, targetAdequate: true,
      siteAreaAdequate: maxSiteArea === undefined ? null : true };
  }

  const longerRatio = positive(aspectRatio >= 1 ? aspectRatio : 1 / aspectRatio, "Normalized aspect ratio");
  const setback = nonnegative(sideSlope * height, "Side setback");
  if (sideSlope > 0 && setback === 0) throw new RangeError("Setback is below numerical resolution");
  const minShort = nonnegative(2 * setback, "Minimum base span");
  const dimensions = (short: number) => {
    const long = positive(short * longerRatio, "Longer base span");
    return { baseLength: aspectRatio >= 1 ? long : short,
      baseWidth: aspectRatio >= 1 ? short : long };
  };
  const geometryAt = (short: number) => calculateLandfillGeometry({
    ...dimensions(short), height, sideSlope, supportAreaFraction
  });

  // For fixed height, slope and aspect ratio, gross volume increases
  // monotonically with the shorter base span in the valid domain.
  // At zero top span the minimum geometric mound may already fit the load.
  const minimum = minShort > 0 ? geometryAt(minShort) : null;
  const minimumGeometryGoverns = minimum !== null && minimum.grossVolume >= targetAirspace;
  let continuousGeometry: ReturnType<typeof calculateLandfillGeometry>;
  if (minimumGeometryGoverns && minimum !== null) {
    continuousGeometry = minimum;
  } else {
    let low = minShort;
    // This upper bracket follows from V >= H * r * (short - 2sH)^2.
    // Use square roots separately to reduce intermediate overflow risk.
    const span = positive(Math.sqrt(targetAirspace) / Math.sqrt(height) / Math.sqrt(longerRatio), "Sizing span");
    let high = positive(minShort + span, "Upper sizing span");
    let upper = geometryAt(high);
    // Guard against rounding at a mathematically exact bracket.
    for (let i = 0; upper.grossVolume < targetAirspace && i < 8; i++) {
      high = positive(high * 2, "Upper sizing span");
      upper = geometryAt(high);
    }
    if (upper.grossVolume < targetAirspace) throw new RangeError("Unable to bracket the target airspace");
    // Retain the feasible upper endpoint throughout the search.
    for (let i = 0; i < 100; i++) {
      const mid = low + (high - low) / 2;
      if (mid === low || mid === high) break;
      const candidate = geometryAt(mid);
      if (candidate.grossVolume >= targetAirspace) {
        high = mid;
        upper = candidate;
      } else {
        low = mid;
      }
    }
    continuousGeometry = upper;
  }

  let geometry = continuousGeometry;
  if (dimensionIncrement > 0) {
    const rounded = (snap: boolean) => calculateLandfillGeometry({
      baseLength: roundUp(continuousGeometry.baseLength, dimensionIncrement, snap),
      baseWidth: roundUp(continuousGeometry.baseWidth, dimensionIncrement, snap),
      height, sideSlope, supportAreaFraction
    });
    geometry = rounded(true);
    // Exact-grid snapping must never invalidate capacity.
    if (geometry.grossVolume < targetAirspace) geometry = rounded(false);
  }

  if (geometry.grossVolume < targetAirspace) throw new RangeError("Calculated geometry cannot satisfy target airspace");
  const occupiedMargin = geometry.grossVolume - occupiedVolume;
  const actualReserveFraction = nonnegative(occupiedMargin / occupiedVolume, "Actual reserve fraction");
  const achievedAspectRatio = positive(geometry.baseLength / geometry.baseWidth, "Achieved aspect ratio");
  return { ...common, continuousGeometry, geometry, minimumGeometryGoverns,
    grossVolume: geometry.grossVolume, totalSiteArea: geometry.totalSiteArea,
    achievedAspectRatio, occupiedMargin, targetMargin: geometry.grossVolume - targetAirspace,
    actualReserveFraction, targetAdequate: true,
    siteAreaAdequate: maxSiteArea === undefined ? null : geometry.totalSiteArea <= maxSiteArea };
}

/** Compare independent fixed-height cases without implying geotechnical feasibility. */
export function compareLandfillSizingHeights(
  input: Omit<LandfillSizingInput, "height">,
  heights: readonly number[]
) {
  if (heights.length === 0 || heights.length > 200 || new Set(heights).size !== heights.length) {
    throw new RangeError("Provide 1 to 200 distinct candidate heights");
  }
  const rows = heights.map(height => calculateLandfillSizing({ ...input, height }));
  const eligible = rows.filter(row => row.siteAreaAdequate !== false);
  const smallestSite = eligible.reduce<(typeof rows)[number] | null>((best, row) =>
    best === null || row.totalSiteArea < best.totalSiteArea ||
    (row.totalSiteArea === best.totalSiteArea && row.height < best.height) ? row : best, null);
  return { rows, smallestSite };
}
