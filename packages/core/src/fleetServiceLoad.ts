/** Select the city-wide service load without duplicating allocation formulas. */
export type FleetLoadSource = "manual" | "generated" | "residual";
export type FleetLoadSnapshot = { totalWaste: number; residual: number };

export function resolveFleetServiceLoad(
  source: FleetLoadSource,
  manual: string,
  allocation: FleetLoadSnapshot | null
): number {
  let mass: number;
  switch (source) {
    case "manual":
      if (!manual.trim()) throw new RangeError("Enter a daily service load.");
      mass = Number(manual);
      break;
    case "generated":
    case "residual":
      if (allocation === null) throw new RangeError("Correct the Waste Lab inputs first.");
      mass = source === "generated" ? allocation.totalWaste : allocation.residual;
      break;
    default:
      throw new RangeError("Unknown waste load source.");
  }
  if (!Number.isFinite(mass) || mass < 0) {
    throw new RangeError("Service load must be finite and non-negative.");
  }
  return mass;
}
