
/**
 * Hauled Container System (HCS).
 *
 * Mass: tonnes
 * Distance: kilometres
 * Time: hours, except explicit minute inputs
 * Utilization and off-route factors: 0 to 1
 *
 * One loaded container per collection trip.
 * Based on GTU ENVE307 HCS course equations.
 */

export type HCSInput = {
    dailyWaste: number;
    nominalPayload: number;
    utilization: number;
    pickupMinutes: number;
    unloadingMinutes: number;
    siteMinutes: number;
    localDistanceKm: number;
    localA: number;
    localB: number;
    haulOneWayKm: number;
    haulA: number;
    haulB: number;
    shiftHours: number;
    offRouteFraction: number;
    depotMinutes?: number;
  };
  
  // Avoid floating-point noise at integer trip boundaries.
  function snapInteger(value: number) {
    const nearest = Math.round(value);
  
    const tolerance = Math.min(
      1e-9,
      8 * Number.EPSILON * Math.max(1, Math.abs(value))
    );
  
    return nearest > 0 &&
      Math.abs(value - nearest) <= tolerance
        ? nearest
        : value;
  }
  
  export function calculateHCS(input: HCSInput) {
    const { depotMinutes = 0, ...p } = input;
  
    if (
      [...Object.values(p), depotMinutes].some(
        v => !Number.isFinite(v) || v < 0
      )
    ) {
      throw new RangeError(
        "Inputs must be finite and non-negative"
      );
    }
  
    if (
      p.nominalPayload <= 0 ||
      p.utilization <= 0 ||
      p.utilization > 1 ||
      p.shiftHours <= 0 ||
      p.offRouteFraction > 1
    ) {
      throw new RangeError(
        "Invalid payload, utilization or shift"
      );
    }
  
    const payload =
      p.nominalPayload * p.utilization;
  
    const localHours =
      p.localA + p.localB * p.localDistanceKm;
  
    const pickupHours =
      (p.pickupMinutes + p.unloadingMinutes) / 60 +
      localHours;
  
    const roundTripKm =
      2 * p.haulOneWayKm;
  
    const haulHours =
      p.haulA + p.haulB * roundTripKm;
  
    const tripHours =
      pickupHours +
      p.siteMinutes / 60 +
      haulHours;
  
    const availableHours = Math.max(
      0,
      p.shiftHours * (1 - p.offRouteFraction) -
      depotMinutes / 60
    );
  
    if (
      ![
        payload,
        tripHours,
        availableHours,
        roundTripKm
      ].every(Number.isFinite) ||
      payload <= 0 ||
      tripHours <= 0
    ) {
      throw new RangeError(
        "Invalid calculated payload or trip duration"
      );
    }
  
    const requiredTrips =
      p.dailyWaste === 0
        ? 0
        : Math.max(
            1,
            Math.ceil(
              snapInteger(p.dailyWaste / payload)
            )
          );
  
    const tripsPerVehicle = Math.floor(
      snapInteger(availableHours / tripHours)
    );
  
    const feasible =
      requiredTrips === 0 || tripsPerVehicle > 0;
  
    const requiredVehicles =
      requiredTrips === 0
        ? 0
        : tripsPerVehicle > 0
          ? Math.ceil(
              snapInteger(
                requiredTrips / tripsPerVehicle
              )
            )
          : null;
  
    const capacityPerVehicle =
      tripsPerVehicle * payload;
  
    const requiredRouteKmPerDay =
      requiredTrips *
      (roundTripKm + p.localDistanceKm);
  
    if (
      ![
        requiredTrips,
        tripsPerVehicle
      ].every(Number.isSafeInteger) ||
      (
        requiredVehicles !== null &&
        !Number.isSafeInteger(requiredVehicles)
      ) ||
      ![
        capacityPerVehicle,
        requiredRouteKmPerDay
      ].every(Number.isFinite)
    ) {
      throw new RangeError(
        "Result exceeds model limits"
      );
    }
  
    return {
      payload,
      localHours,
      pickupHours,
      roundTripKm,
      haulHours,
      tripHours,
      availableHours,
      requiredTrips,
      tripsPerVehicle,
      feasible,
      requiredVehicles,
      capacityPerVehicle,
      requiredRouteKmPerDay
    };
  }
  