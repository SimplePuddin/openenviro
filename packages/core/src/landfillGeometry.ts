/**
 * Conceptual above-grade rectangular landfill mound.
 * Dimensions: metres; areas: m2; volumes: m3.
 * sideSlope is horizontal run per unit vertical rise (H:V),
 * identical on all four outer faces. Zero represents vertical walls
 * for mathematical comparison only, not a stable landfill design.
 * Exact integration of rectangular horizontal sections; no settlement,
 * internal benches, liner displacement or final-cover thickness.
 */
export type LandfillGeometryInput = {
  baseLength: number;
  baseWidth: number;
  height: number;
  sideSlope: number;
  supportAreaFraction?: number;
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

function dimensions(input: LandfillGeometryInput) {
  const { baseLength, baseWidth, height, sideSlope, supportAreaFraction = 0 } = input;
  positive(baseLength, "Base length");
  positive(baseWidth, "Base width");
  positive(height, "Mound height");
  nonnegative(sideSlope, "Horizontal-to-vertical slope ratio");
  nonnegative(supportAreaFraction, "Support area fraction");
  const limit = Math.min(baseLength, baseWidth) / 2;
  positive(limit, "Half base span");
  const rawSetback = product(sideSlope, height, "Horizontal setback");
  // Only forgive machine-scale rounding at a zero-width/length top.
  const tolerance = 4 * Number.EPSILON * limit;
  if (rawSetback - limit > tolerance) {
    throw new RangeError("Height and slope exceed the available base span");
  }
  const setback = Math.min(rawSetback, limit);
  const topLength = nonnegative(baseLength - 2 * setback, "Top length");
  const topWidth = nonnegative(baseWidth - 2 * setback, "Top width");
  return { baseLength, baseWidth, height, sideSlope, supportAreaFraction, setback, topLength, topWidth };
}

type Dimensions = ReturnType<typeof dimensions>;

function section(d: Dimensions, elevation: number) {
  nonnegative(elevation, "Elevation above base");
  if (elevation > d.height) throw new RangeError("Elevation exceeds mound height");
  const fraction = elevation / d.height;
  // Interpolate the dimensions; retain exact top dimensions at full height.
  const length = (1 - fraction) * d.baseLength + fraction * d.topLength;
  const width = (1 - fraction) * d.baseWidth + fraction * d.topWidth;
  const area = product(length, width, "Horizontal section area");
  return { elevation, length, width, area };
}

/** Exact horizontal section at elevation z, measured from the base. */
export function landfillSectionAtHeight(input: LandfillGeometryInput, elevation: number) {
  return section(dimensions(input), elevation);
}

function integrate(d: Dimensions, lower: number, upper: number) {
  const a0 = section(d, lower).area;
  const a1 = section(d, upper).area;
  if (upper < lower) throw new RangeError("Upper elevation must not precede lower elevation");
  if (upper === lower) return 0;
  const thickness = upper - lower;
  const am = section(d, lower + thickness / 2).area;
  // Simpson's rule is exact: section area is a quadratic in elevation.
  // Weighted terms avoid the cancellation in the expanded polynomial.
  const meanArea = nonnegative(a0 / 6 + am * (2 / 3) + a1 / 6, "Mean section area");
  positive(meanArea, "Mean section area");
  return product(thickness, meanArea, "Integrated airspace");
}

/** Airspace between any two horizontal elevations, including cover space. */
export function landfillVolumeBetweenHeights(input: LandfillGeometryInput, lower: number, upper: number) {
  return integrate(dimensions(input), lower, upper);
}

export function landfillVolumeBelowHeight(input: LandfillGeometryInput, elevation: number) {
  return landfillVolumeBetweenHeights(input, 0, elevation);
}

/** Full mound geometry and planning-level land requirement. */
export function calculateLandfillGeometry(input: LandfillGeometryInput) {
  const d = dimensions(input);
  const baseArea = section(d, 0).area;
  const topArea = section(d, d.height).area;
  const midArea = section(d, d.height / 2).area;
  const grossVolume = integrate(d, 0, d.height);
  const supportArea = product(baseArea, d.supportAreaFraction, "Support area");
  const totalSiteArea = nonnegative(baseArea + supportArea, "Total site area");
  const slantHeight = positive(Math.hypot(d.height, d.setback), "Slant height");
  // Four trapezoidal faces, two for each pair of opposite sides.
  const lateralArea = nonnegative(
    product(d.baseLength, slantHeight, "Lateral area") +
    product(d.topLength, slantHeight, "Lateral area") +
    product(d.baseWidth, slantHeight, "Lateral area") +
    product(d.topWidth, slantHeight, "Lateral area"), "Lateral area");
  const exposedSurfaceArea = nonnegative(lateralArea + topArea, "Exposed surface area");
  return {
    ...d, baseArea, topArea, midArea, grossVolume,
    supportArea, totalSiteArea, slantHeight, lateralArea, exposedSurfaceArea,
    slopeAngleDegrees: Math.atan2(1, d.sideSlope) * 180 / Math.PI
  };
}

/** Nominal horizontal lifts; last lift may have a smaller thickness. */
export function calculateLandfillLifts(input: LandfillGeometryInput, liftHeight: number) {
  const d = dimensions(input);
  positive(liftHeight, "Nominal lift height");
  const quotient = d.height / liftHeight;
  if (!Number.isFinite(quotient)) throw new RangeError("Lift count exceeds model limits");
  const nearest = Math.round(quotient);
  const snapped = nearest > 0 && Math.abs(quotient - nearest) <= 4 * Number.EPSILON * Math.max(1, quotient)
    ? nearest : quotient;
  const count = Math.max(1, Math.ceil(snapped));
  if (!Number.isSafeInteger(count) || count > 10000) {
    throw new RangeError("Maximum supported lift count is 10000");
  }
  const rows = Array.from({ length: count }, (_, i) => {
    const lowerElevation = i === 0 ? 0 : i * liftHeight;
    const upperElevation = i === count - 1 ? d.height : Math.min(d.height, (i + 1) * liftHeight);
    const thickness = positive(upperElevation - lowerElevation, "Lift thickness");
    return {
      lift: i + 1, lowerElevation, upperElevation, thickness,
      lowerArea: section(d, lowerElevation).area,
      upperArea: section(d, upperElevation).area,
      volume: integrate(d, lowerElevation, upperElevation),
      cumulativeVolume: integrate(d, 0, upperElevation)
    };
  });
  return { nominalLiftHeight: liftHeight, count, rows, grossVolume: integrate(d, 0, d.height) };
}
