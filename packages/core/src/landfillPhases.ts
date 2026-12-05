import { calculateLandfillGeometry } from "./landfillGeometry.ts";
import type { LandfillGeometryInput } from "./landfillGeometry.ts";

/** Planning divisions along the length of ONE shared rectangular mound.
 * The exterior slopes apply only to the outside of the mound. No internal
 * slopes, berms, working faces, settlement or construction losses are modelled.
 * Volumes are m3, dimensions m, areas m2. Year rows are consecutive.
 */
export type LandfillPhaseYear = { year: number; occupiedVolume: number };
export type LandfillPhaseOptions = { phaseEndYears: readonly number[]; targetReserveFraction?: number };
type Geometry = ReturnType<typeof calculateLandfillGeometry>;

function nonnegative(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`${label} must be finite and non-negative`);
  return value;
}
function validYear(year: number) {
  if (!Number.isSafeInteger(year) || year < 1 || year > 9999) throw new RangeError("Invalid calendar year");
}
function validateRows(rows: readonly LandfillPhaseYear[]) {
  if (!rows.length || rows.length > 9999) throw new RangeError("Provide a non-empty annual airspace schedule");
  let total = 0;
  rows.forEach((row, i) => {
    validYear(row.year);
    if (i && row.year !== rows[i - 1].year + 1) throw new RangeError("Years must be consecutive and ordered");
    nonnegative(row.occupiedVolume, "Annual occupied volume");
    total = nonnegative(total + row.occupiedVolume, "Total occupied volume");
  });
  return total;
}

/** Exact integration over a longitudinal interval. The clipped section is
 * piecewise quadratic in height; split at every clipping breakpoint, then
 * use Simpson's rule, which is exact for each polynomial segment.
 */
function slice(g: Geometry, start: number, end: number): number {
  nonnegative(start, "Start position");
  nonnegative(end, "End position");
  const { baseLength: L, baseWidth: W, height: H, setback: d } = g;
  if (end < start || end > L) throw new RangeError("Longitudinal interval outside mound");
  if (start === end) return 0;
  if (start === 0 && end === L) return g.grossVolume;
  const cuts = [0, 1];
  if (d > 0) {
    for (const p of [start, end, L - start, L - end]) {
      const t = p / d;
      if (t > 0 && t < 1) cuts.push(t);
    }
  }
  cuts.sort((a, b) => a - b);
  function area(t: number) {
    const inset = d * t;
    const span = Math.max(0, Math.min(end, L - inset) - Math.max(start, inset));
    const width = (1 - t) * W + t * g.topWidth;
    return nonnegative(span * width, "Clipped section area");
  }
  let volume = 0;
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1], b = cuts[i];
    if (a === b) continue;
    const mean = area(a) / 6 + area(a + (b - a) / 2) * (2 / 3) + area(b) / 6;
    volume = nonnegative(volume + mean * (H * (b - a)), "Longitudinal airspace");
  }
  return volume;
}

export function landfillLongitudinalVolume(input: LandfillGeometryInput, start: number, end: number) {
  return slice(calculateLandfillGeometry(input), start, end);
}

function position(g: Geometry, volume: number): number {
  nonnegative(volume, "Target cumulative volume");
  if (volume > g.grossVolume) throw new RangeError("Target volume exceeds mound airspace");
  if (volume === 0) return 0;
  if (volume === g.grossVolume) return g.baseLength;
  // Solve against the smaller end volume to avoid subtractive cancellation.
  const reverse = volume > g.grossVolume / 2;
  const target = reverse ? g.grossVolume - volume : volume;
  let low = 0, high = g.baseLength / 2;
  for (let i = 0; i < 110; i++) {
    const mid = low + (high - low) / 2;
    if (mid === low || mid === high) break;
    const v = slice(g, 0, mid);
    if (v < target) low = mid; else high = mid;
  }
  const best = Math.abs(slice(g, 0, low) - target) < Math.abs(slice(g, 0, high) - target) ? low : high;
  return reverse ? g.baseLength - best : best;
}

/** Position x measured from the first base edge. */
export function landfillPositionAtVolume(input: LandfillGeometryInput, volume: number) {
  return position(calculateLandfillGeometry(input), volume);
}

/** Generate consecutive phase end years; final phase may be shorter. */
export function landfillPhaseEndYears(startYear: number, endYear: number, yearsPerPhase: number) {
  validYear(startYear); validYear(endYear);
  if (endYear < startYear || !Number.isSafeInteger(yearsPerPhase) || yearsPerPhase < 1) throw new RangeError("Invalid phase duration or years");
  const years: number[] = [];
  let start = startYear;
  while (start <= endYear) {
    const end = start + Math.min(yearsPerPhase - 1, endYear - start);
    years.push(end); start = end + 1;
  }
  return years;
}

function group(rows: readonly LandfillPhaseYear[], ends: readonly number[]) {
  if (!ends.length || ends.length > rows.length || ends[ends.length - 1] !== rows[rows.length - 1].year) {
    throw new RangeError("Phase end years must cover the full schedule");
  }
  let index = 0;
  return ends.map(endYear => {
    validYear(endYear);
    const start = index;
    if (start >= rows.length || endYear < rows[start].year || endYear > rows[rows.length - 1].year) throw new RangeError("Phase end years must be strictly increasing and within the schedule");
    let requiredVolume = 0;
    while (index < rows.length && rows[index].year <= endYear) {
      requiredVolume = nonnegative(requiredVolume + rows[index++].occupiedVolume, "Phase occupied volume");
    }
    return { startYear: rows[start].year, endYear, years: index - start, requiredVolume, annualRows: rows.slice(start, index) };
  });
}

function meets(available: number, required: number) {
  return available >= required || required - available <= 64 * Number.EPSILON * Math.max(available, required);
}
function targetVolume(required: number, reserve: number) {
  return nonnegative(required + required * reserve, "Target phase airspace");
}
function reserveRatio(available: number, required: number) {
  if (required === 0) return null;
  const ratio = (available - required) / required;
  if (!Number.isFinite(ratio)) throw new RangeError("Reserve ratio exceeds model limits");
  return ratio;
}

/** Allocate all gross airspace in proportion to each phase's baseline demand.
 * A deficient mound is reported, not automatically enlarged. With zero total
 * demand, split the otherwise unused mound by phase duration. Zero-demand
 * phases in a positive-demand schedule get no dedicated footprint.
 */
export function calculateLandfillPhases(input: LandfillGeometryInput, annual: readonly LandfillPhaseYear[], options: LandfillPhaseOptions) {
  const totalRequiredVolume = validateRows(annual);
  const { phaseEndYears, targetReserveFraction = 0 } = options;
  nonnegative(targetReserveFraction, "Target reserve fraction");
  const groups = group(annual, phaseEndYears);
  const g = calculateLandfillGeometry(input);
  const allocationBasis = totalRequiredVolume > 0 ? "demand" as const : "duration" as const;
  let cumulativeWeight = 0, previousX = 0, cumulativeDesignVolume = 0;
  const totalWeight = totalRequiredVolume > 0 ? totalRequiredVolume : annual.length;
  const weights = groups.map(p => totalRequiredVolume > 0 ? p.requiredVolume : p.years);
  let lastPositiveIndex = weights.length - 1;
  while (lastPositiveIndex > 0 && weights[lastPositiveIndex] === 0) lastPositiveIndex--;
  const rows = groups.map((p, i) => {
    const weight = weights[i];
    cumulativeWeight = nonnegative(cumulativeWeight + weight, "Cumulative phase weight");
    // If remaining phases carry no demand, the last positive phase ends at L.
    const lastPositive = i === lastPositiveIndex;
    const cumulativeTarget = g.grossVolume * Math.min(1, cumulativeWeight / totalWeight);
    const endX = weight === 0 ? previousX : lastPositive ? g.baseLength : position(g, cumulativeTarget);
    const startX = previousX;
    if (endX < startX || (weight > 0 && endX === startX)) throw new RangeError("Phase footprint below numerical resolution");
    const designVolume = slice(g, startX, endX);
    const expectedVolume = g.grossVolume * (weight / totalWeight);
    if (weight > 0 && (designVolume === 0 || Math.abs(designVolume - expectedVolume) > Math.max(expectedVolume * 1e-8, g.grossVolume * 128 * Number.EPSILON))) {
      throw new RangeError("Phase capacity cannot be represented accurately");
    }
    previousX = endX;
    cumulativeDesignVolume = nonnegative(cumulativeDesignVolume + designVolume, "Cumulative phase capacity");
    const baseLength = endX - startX;
    const baseArea = nonnegative(baseLength * g.baseWidth, "Phase footprint");
    const target = targetVolume(p.requiredVolume, targetReserveFraction);
    return {
      phase: i + 1, startYear: p.startYear, endYear: p.endYear, years: p.years,
      startX, endX, baseLength, baseArea,
      requiredVolume: p.requiredVolume, designVolume, cumulativeDesignVolume,
      targetVolume: target, margin: designVolume - p.requiredVolume,
      reserveFraction: reserveRatio(designVolume, p.requiredVolume),
      capacityAdequate: meets(designVolume, p.requiredVolume), targetAdequate: meets(designVolume, target)
    };
  });
  const totalTargetVolume = targetVolume(totalRequiredVolume, targetReserveFraction);
  return {
    geometry: g, allocationBasis, targetReserveFraction,
    startYear: annual[0].year, endYear: annual[annual.length - 1].year,
    totalRequiredVolume, totalTargetVolume, totalDesignVolume: g.grossVolume,
    totalBaseArea: g.baseArea, totalSiteArea: g.totalSiteArea,
    totalMargin: g.grossVolume - totalRequiredVolume,
    actualReserveFraction: reserveRatio(g.grossVolume, totalRequiredVolume),
    capacityAdequate: rows.every(r => r.capacityAdequate), targetAdequate: rows.every(r => r.targetAdequate),
    rows
  };
}

export type LandfillPhasePlan = ReturnType<typeof calculateLandfillPhases>;

/** Stress-test a FIXED phase plan using a different annual capacity schedule.
 * No shifting of boundaries, borrowing from other phases, or early opening.
 * The first shortfall year is the first annual cumulative demand exceeding
 * the assigned phase capacity; it does not predict an exact closure date.
 */
export function evaluateLandfillPhaseScenario(plan: LandfillPhasePlan, annual: readonly LandfillPhaseYear[]) {
  const totalRequiredVolume = validateRows(annual);
  if (annual[0].year !== plan.startYear || annual[annual.length - 1].year !== plan.endYear) throw new RangeError("Scenario years must match the fixed phase plan");
  const groups = group(annual, plan.rows.map(r => r.endYear));
  const rows = groups.map((p, i) => {
    const phase = plan.rows[i];
    let used = 0;
    let firstShortfallYear: number | null = null;
    for (const row of p.annualRows) {
      used = nonnegative(used + row.occupiedVolume, "Cumulative scenario demand");
      if (firstShortfallYear === null && !meets(phase.designVolume, used)) firstShortfallYear = row.year;
    }
    const target = targetVolume(p.requiredVolume, plan.targetReserveFraction);
    return {
      phase: phase.phase, startYear: p.startYear, endYear: p.endYear,
      requiredVolume: p.requiredVolume, designVolume: phase.designVolume,
      margin: phase.designVolume - p.requiredVolume,
      reserveFraction: reserveRatio(phase.designVolume, p.requiredVolume),
      capacityAdequate: firstShortfallYear === null,
      targetAdequate: meets(phase.designVolume, target), firstShortfallYear
    };
  });
  return {
    rows, totalRequiredVolume, totalDesignVolume: plan.totalDesignVolume,
    totalMargin: plan.totalDesignVolume - totalRequiredVolume,
    actualReserveFraction: reserveRatio(plan.totalDesignVolume, totalRequiredVolume),
    aggregateCapacityAdequate: meets(plan.totalDesignVolume, totalRequiredVolume),
    capacityAdequate: rows.every(r => r.capacityAdequate), targetAdequate: rows.every(r => r.targetAdequate),
    firstShortfallYear: rows.find(r => r.firstShortfallYear !== null)?.firstShortfallYear ?? null
  };
}
