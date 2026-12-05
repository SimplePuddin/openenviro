
import { calculateHCS } from "./hcs.ts";

export type TransferInput = {
  dailyWaste: number;
  nominalPayload: number;
  utilization: number;
  loadingMinutes: number;
  unloadingMinutes: number;
  siteMinutes: number;
  haulOneWayKm: number;
  haulA: number;
  haulB: number;
  shiftHours: number;
  offRouteFraction: number;
  depotMinutes?: number;
};

export type TransferRoute = TransferInput & {
  name: string;
};

/** Consolidated waste haul without inter-container travel. */
export function calculateTransfer(input: TransferInput) {
  return calculateHCS({
    dailyWaste: input.dailyWaste,
    nominalPayload: input.nominalPayload,
    utilization: input.utilization,
    pickupMinutes: input.loadingMinutes,
    unloadingMinutes: input.unloadingMinutes,
    siteMinutes: input.siteMinutes,
    localDistanceKm: 0,
    localA: 0,
    localB: 0,
    haulOneWayKm: input.haulOneWayKm,
    haulA: input.haulA,
    haulB: input.haulB,
    shiftHours: input.shiftHours,
    offRouteFraction: input.offRouteFraction,
    depotMinutes: input.depotMinutes ?? 0
  });
}

/** Aggregate independent transfer routes with dedicated fleets. */
export function calculateTransferNetwork(routes: TransferRoute[]) {
  const names = new Set<string>();

  const rows = routes.map(route => {
    const name = route.name.trim();
    const key = name.toLowerCase();

    if (!name || names.has(key)) {
      throw new RangeError(
        "Route names must be unique and non-empty"
      );
    }

    names.add(key);

    return {
      name,
      dailyWaste: route.dailyWaste,
      ...calculateTransfer(route)
    };
  });

  const totalDailyWaste = rows.reduce(
    (sum, row) => sum + row.dailyWaste, 0
  );

  const totalRequiredTrips = rows.reduce(
    (sum, row) => sum + row.requiredTrips, 0
  );

  const totalRequiredRouteKmPerDay = rows.reduce(
    (sum, row) => sum + row.requiredRouteKmPerDay, 0
  );

  const feasible = rows.every(row => row.feasible);

  const totalRequiredVehicles = feasible
    ? rows.reduce(
        (sum, row) => sum + (row.requiredVehicles ?? 0), 0
      )
    : null;

  if (
    !Number.isFinite(totalDailyWaste) ||
    !Number.isFinite(totalRequiredRouteKmPerDay) ||
    !Number.isSafeInteger(totalRequiredTrips) ||
    (totalRequiredVehicles !== null &&
      !Number.isSafeInteger(totalRequiredVehicles))
  ) {
    throw new RangeError("Network exceeds model limits");
  }

  return {
    routes: rows,
    totalDailyWaste,
    totalRequiredTrips,
    totalRequiredVehicles,
    totalRequiredRouteKmPerDay,
    feasible
  };
}
