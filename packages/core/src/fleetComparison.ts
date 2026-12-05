import { calculateHCS } from "./hcs.ts";
import type { HCSInput } from "./hcs.ts";
import { calculateSCS } from "./scs.ts";
import type { SCSInput } from "./scs.ts";
import { calculateTransfer } from "./transfer.ts";
import type { TransferInput } from "./transfer.ts";

type RouteFields = "dailyWaste" | "haulOneWayKm";

export type FleetZone = {
  name: string;
  share: number;
  collectionKm: number;
  transferKm: number | null;
};

export type FleetAssumptions = {
  hcs: Omit<HCSInput, RouteFields>;
  scs: Omit<SCSInput, RouteFields>;
  transfer: Omit<TransferInput, RouteFields>;
};

export const SAKARYA_SERVICE_LOAD = 1123693 * 1.1 / 1000 * 0.7;

export const SAKARYA_FLEET_ZONES: FleetZone[] = [
  { name: "Geyve", share: 1 / 3, collectionKm: 20, transferKm: 36 },
  { name: "Karasu", share: 1 / 3, collectionKm: 25, transferKm: 38 },
  { name: "Direct to SEKAY", share: 1 / 3, collectionKm: 15, transferKm: null }
];

const common = {
  utilization: 0.9,
  haulA: 0.0022,
  haulB: 0.014,
  shiftHours: 8,
  offRouteFraction: 0.15
};

export const SAKARYA_FLEET_ASSUMPTIONS: FleetAssumptions = {
  hcs: {
    ...common,
    nominalPayload: 4,
    pickupMinutes: 5,
    unloadingMinutes: 5,
    siteMinutes: 25,
    localDistanceKm: 1,
    localA: 0.060,
    localB: 0.042
  },
  scs: {
    ...common,
    containerVolume: 0.8,
    looseDensity: 0.25,
    vehicleVolume: 20,
    compactionFactor: 2,
    maxPayload: 10,
    serviceMinutes: 3,
    betweenMinutes: 3,
    betweenDistanceKm: 1,
    siteMinutes: 15
  },
  transfer: {
    ...common,
    nominalPayload: 20,
    loadingMinutes: 5,
    unloadingMinutes: 5,
    siteMinutes: 25
  }
};

function sum(values: (number | null)[], integer = false) {
  if (values.some(value => value === null)) return null;

  const total = values.reduce<number>(
    (a, b) => a + (b ?? 0), 0
  );

  if (!Number.isFinite(total) ||
      (integer && !Number.isSafeInteger(total))) {
    throw new RangeError("Fleet total exceeds model limits");
  }

  return total;
}

type Leg = {
  feasible: boolean;
  vehicles: number | null;
  trips: number | null;
  routeKm: number | null;
};

function summarize(collection: Leg[], transfer: Leg[]) {
  const aggregate = (legs: Leg[]) => ({
    vehicles: sum(legs.map(r => r.feasible ? r.vehicles : null), true),
    trips: sum(legs.map(r => r.feasible ? r.trips : null), true),
    routeKm: sum(legs.map(r => r.feasible ? r.routeKm : null))
  });

  return {
    feasible: [...collection, ...transfer].every(r => r.feasible),
    collection: aggregate(collection),
    transfer: aggregate(transfer),
    total: aggregate([...collection, ...transfer])
  };
}

/** Independent collection and transfer fleets; no shared vehicles. */
export function compareFleetNetwork(
  dailyWaste: number,
  zones: FleetZone[],
  assumptions: FleetAssumptions = SAKARYA_FLEET_ASSUMPTIONS
) {
  if (!Number.isFinite(dailyWaste) || dailyWaste < 0 || zones.length === 0) {
    throw new RangeError("Enter a valid waste load and at least one zone");
  }

  const names = new Set<string>();

  for (const zone of zones) {
    const key = zone.name.trim().toLowerCase();

    if (!key || names.has(key)) {
      throw new RangeError("Zone names must be unique and non-empty");
    }
    names.add(key);

    if (!Number.isFinite(zone.share) || zone.share < 0 || zone.share > 1 ||
        !Number.isFinite(zone.collectionKm) || zone.collectionKm < 0 ||
        (zone.transferKm !== null &&
          (!Number.isFinite(zone.transferKm) || zone.transferKm < 0))) {
      throw new RangeError("Invalid zone share or distance");
    }
  }

  const shareSum = zones.reduce((a, z) => a + z.share, 0);

  if (Math.abs(shareSum - 1) > 1e-9) {
    throw new RangeError("Zone shares must add up to 100%");
  }

  const rows = zones.map(zone => {
    // Normalize only numerical noise within the accepted tolerance.
    const mass = dailyWaste * (zone.share / shareSum);
    const hcs = calculateHCS({
      ...assumptions.hcs, dailyWaste: mass, haulOneWayKm: zone.collectionKm
    });
    const scs = calculateSCS({
      ...assumptions.scs, dailyWaste: mass, haulOneWayKm: zone.collectionKm
    });
    const transfer = zone.transferKm === null ? null : calculateTransfer({
      ...assumptions.transfer, dailyWaste: mass, haulOneWayKm: zone.transferKm
    });

    return { ...zone, dailyWaste: mass, hcs, scs, transfer };
  });

  const hcsLeg = (r: ReturnType<typeof calculateHCS>): Leg => ({
    feasible: r.feasible,
    vehicles: r.requiredVehicles,
    trips: r.requiredTrips,
    routeKm: r.requiredRouteKmPerDay
  });

  const transfers = rows.flatMap(r => r.transfer ? [hcsLeg(r.transfer)] : []);
  const hcs = summarize(rows.map(r => hcsLeg(r.hcs)), transfers);
  const scs = summarize(rows.map(r => ({
    feasible: r.scs.feasible,
    vehicles: r.scs.requiredVehicles,
    trips: r.scs.requiredTrips,
    routeKm: r.scs.dailyRouteKm
  })), transfers);

  const transferredWaste = rows.reduce((a, r) => a + (r.transfer ? r.dailyWaste : 0), 0);
  const directWaste = rows.reduce((a, r) => a + (r.transfer ? 0 : r.dailyWaste), 0);
  const massBalanceError = dailyWaste - (transferredWaste + directWaste);

  if (![transferredWaste, directWaste, massBalanceError].every(Number.isFinite)) {
    throw new RangeError("Network mass exceeds model limits");
  }

  return { dailyWaste, rows, hcs, scs, transferredWaste, directWaste, massBalanceError };
}
