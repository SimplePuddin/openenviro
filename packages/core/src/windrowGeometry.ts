/**
 * Preliminary windrow sizing with a constant trapezoidal cross-section.
 * All dimensions are in metres, volumes in m3, areas in m2.
 * Bulk density is wet tonnes/m3. One planning module per windrow.
 * Flat ends, no taper, settlement, equipment or stability verification.
 */
export type WindrowGeometryInput = {
  baseWidth: number;
  topWidth: number;
  height: number;
  length: number;
  aisleWidth: number;
  endClearance: number; // clearance at EACH end
};

export const sakaryaWindrowGeometry: Readonly<WindrowGeometryInput> = Object.freeze({
  baseWidth: 4.5,
  topWidth: 1.5,
  height: 2,
  length: 50,
  aisleWidth: 3,
  endClearance: 6
});

export function calculateWindrowGeometry(input: WindrowGeometryInput) {
  const { baseWidth, topWidth, height, length, aisleWidth, endClearance } = input;
  if (![baseWidth, topWidth, height, length, aisleWidth, endClearance]
      .every(v => Number.isFinite(v) && v >= 0) ||
      baseWidth <= 0 || height <= 0 || length <= 0 || topWidth > baseWidth) {
    throw new RangeError('Invalid windrow dimensions or clearances');
  }
  const shape = topWidth === 0 ? 'triangular' :
    topWidth === baseWidth ? 'rectangular' : 'trapezoidal';
  const crossSectionArea = (baseWidth / 2 + topWidth / 2) * height;
  const volume = crossSectionArea * length;
  const pitch = baseWidth + aisleWidth;
  const moduleLength = length + 2 * endClearance;
  const moduleArea = pitch * moduleLength;
  const footprintArea = baseWidth * length;
  const sideRun = (baseWidth - topWidth) / 2;
  // Angle from horizontal, not an allowable geotechnical slope.
  const sideAngleDegrees = Math.atan2(height, sideRun) * 180 / Math.PI;
  const footprintFraction = footprintArea / moduleArea;
  if (![crossSectionArea, volume, pitch, moduleLength, moduleArea, footprintArea]
      .every(v => Number.isFinite(v) && v > 0) ||
      !Number.isFinite(sideAngleDegrees) || !Number.isFinite(footprintFraction) ||
      footprintFraction <= 0) {
    throw new RangeError('Geometry exceeds model limits');
  }
  return { shape, crossSectionArea, volume, pitch, moduleLength, moduleArea,
    footprintArea, sideAngleDegrees, footprintFraction };
}

export type WindrowCapacityInput = {
  geometry: WindrowGeometryInput;
  bulkDensity: number; // wet tonnes/m3
  requiredVolume: number; // simultaneous inventory, NOT daily inflow
};

/** Whole windrows reserved for a simultaneous volume inventory. */
export function calculateWindrowCapacity(input: WindrowCapacityInput) {
  const { geometry, bulkDensity, requiredVolume } = input;
  if (!Number.isFinite(bulkDensity) || bulkDensity <= 0 ||
      !Number.isFinite(requiredVolume) || requiredVolume < 0) {
    throw new RangeError('Invalid bulk density or required volume');
  }
  const g = calculateWindrowGeometry(geometry);
  const massPerWindrow = g.volume * bulkDensity;
  const requiredMass = requiredVolume * bulkDensity;
  const ratio = requiredVolume / g.volume;
  const nearest = Math.round(ratio);
  // Snap only machine-scale noise at integer boundaries, never a real
  // partial windrow. Cap the tolerance so large counts remain discrete.
  const tolerance = Math.min(1e-9, 8 * Number.EPSILON * Math.max(1, Math.abs(ratio)));
  const count = requiredVolume === 0 ? 0 : Math.max(1,
    Math.ceil(nearest > 0 && Math.abs(ratio - nearest) <= tolerance ? nearest : ratio));
  if (!Number.isSafeInteger(count) || !Number.isFinite(massPerWindrow) || massPerWindrow <= 0 ||
      !Number.isFinite(requiredMass) || (requiredVolume > 0 && requiredMass <= 0)) {
    throw new RangeError('Capacity exceeds model limits');
  }
  const providedVolume = count * g.volume;
  const providedMass = count * massPerWindrow;
  const padArea = count * g.moduleArea;
  const totalFootprintArea = count * g.footprintArea;
  const spareVolume = Math.max(0, providedVolume - requiredVolume);
  const utilization = count === 0 ? null : Math.min(1, requiredVolume / providedVolume);
  if (![providedVolume, providedMass, padArea, totalFootprintArea, spareVolume]
      .every(Number.isFinite) || (count > 0 && (providedVolume <= 0 || providedMass <= 0 || padArea <= 0)) ||
      (utilization !== null && !Number.isFinite(utilization))) {
    throw new RangeError('Capacity exceeds model limits');
  }
  return { geometry: g, bulkDensity, requiredVolume, requiredMass, massPerWindrow, count,
    providedVolume, providedMass, spareVolume, padArea, totalFootprintArea,
    padAreaHa: padArea / 10000, utilization };
}
