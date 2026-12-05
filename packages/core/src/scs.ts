
/**
 * Stationary Container System (SCS).
 * Mass: tonnes; volume: m3; distance: km; time: hours.
 * Fields ending in Minutes use minutes.
 * One bin per collection location.
 * Uniform planned trip loads; final trip may be partial.
 */

export type SCSInput = {
    dailyWaste: number;
    containerVolume: number;
    utilization: number;
    looseDensity: number;
    vehicleVolume: number;
    compactionFactor: number;
    maxPayload: number;
    serviceMinutes: number;
    betweenMinutes: number;
    betweenDistanceKm: number;
    siteMinutes: number;
    haulOneWayKm: number;
    haulA: number;
    haulB: number;
    shiftHours: number;
    offRouteFraction: number;
    depotMinutes?: number;
  };
  
  function snapInteger(value: number) {
    const nearest = Math.round(value);
  
    const tolerance = Math.min(
      1e-9,
      8 * Number.EPSILON *
        Math.max(1, Math.abs(value))
    );
  
    return nearest > 0 &&
      Math.abs(value - nearest) <= tolerance
        ? nearest
        : value;
  }
  
  export function calculateSCS(input: SCSInput) {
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
      p.containerVolume <= 0 ||
      p.utilization <= 0 ||
      p.utilization > 1 ||
      p.looseDensity <= 0 ||
      p.vehicleVolume <= 0 ||
      p.compactionFactor < 1 ||
      p.maxPayload <= 0 ||
      p.shiftHours <= 0 ||
      p.offRouteFraction > 1
    ) {
      throw new RangeError(
        "Invalid capacity, density or shift"
      );
    }
  
    const binVolume =
      p.containerVolume * p.utilization;
  
    const binMass =
      binVolume * p.looseDensity;
  
    const looseVehicleVolume =
      p.vehicleVolume * p.compactionFactor;
  
    const roundTripKm =
      2 * p.haulOneWayKm;
  
    const haulHours =
      p.haulA + p.haulB * roundTripKm;
  
    const availableHours = Math.max(
      0,
      p.shiftHours * (1 - p.offRouteFraction) -
      depotMinutes / 60
    );
  
    const tripTime = (bins: number) =>
      bins * (p.serviceMinutes / 60) +
      (bins - 1) * (p.betweenMinutes / 60) +
      p.siteMinutes / 60 +
      haulHours;
  
    if (
      ![
        binVolume,
        binMass,
        looseVehicleVolume,
        roundTripKm,
        haulHours,
        availableHours,
        tripTime(1)
      ].every(Number.isFinite) ||
      binVolume <= 0 ||
      binMass <= 0 ||
      tripTime(1) <= 0
    ) {
      throw new RangeError(
        "Invalid calculated capacity or trip time"
      );
    }
  
    const volumeLimit = Math.floor(
      snapInteger(looseVehicleVolume / binVolume)
    );
  
    const massLimit = Math.floor(
      snapInteger(p.maxPayload / binMass)
    );
  
    const maxBins =
      Math.min(volumeLimit, massLimit);
  
    const requiredBins =
      p.dailyWaste === 0
        ? 0
        : Math.max(
            1,
            Math.ceil(
              snapInteger(p.dailyWaste / binMass)
            )
          );
  
    if (
      ![maxBins, requiredBins].every(Number.isSafeInteger) ||
      maxBins > 100000
    ) {
      throw new RangeError(
        "Bin count exceeds model limits"
      );
    }
  
    let binsPerTrip = 0;
    let tripsPerVehicle = 0;
    let binsPerVehicle = 0;
    let tripHours: number | null = null;
  
    // Maximize bins served per shift
    // using a uniform trip load.
  
    for (let bins = 1; bins <= maxBins; bins++) {
      const hours = tripTime(bins);
  
      if (!Number.isFinite(hours)) {
        throw new RangeError(
          "Trip time exceeds model limits"
        );
      }
  
      const trips = Math.floor(
        snapInteger(availableHours / hours)
      );
  
      if (trips === 0) break;
  
      const served = bins * trips;
  
      if (!Number.isSafeInteger(served)) {
        throw new RangeError(
          "Shift capacity exceeds model limits"
        );
      }
  
      // A tie favors larger loads
      // and fewer haul trips.
  
      if (served >= binsPerVehicle) {
        binsPerTrip = bins;
        tripsPerVehicle = trips;
        binsPerVehicle = served;
        tripHours = hours;
      }
    }
  
    const feasible =
      requiredBins === 0 || binsPerTrip > 0;
  
    const requiredTrips =
      requiredBins === 0
        ? 0
        : !feasible
          ? null
          : Math.ceil(
              snapInteger(requiredBins / binsPerTrip)
            );
  
    const requiredVehicles =
      requiredBins === 0
        ? 0
        : !feasible
          ? null
          : Math.ceil(
              snapInteger(requiredBins / binsPerVehicle)
            );
  
    const dailyRouteKm =
      requiredTrips === null
        ? null
        : requiredTrips * roundTripKm +
          (requiredBins - requiredTrips) *
          p.betweenDistanceKm;
  
    const lastTripBins =
      requiredTrips === null
        ? null
        : requiredTrips === 0
          ? 0
          : requiredBins -
            (requiredTrips - 1) * binsPerTrip;
  
    if (
      dailyRouteKm !== null &&
      !Number.isFinite(dailyRouteKm)
    ) {
      throw new RangeError(
        "Route distance exceeds model limits"
      );
    }
  
    return {
      binVolume,
      binMass,
      looseVehicleVolume,
      volumeLimit,
      massLimit,
      maxBins,
      requiredBins,
      roundTripKm,
      haulHours,
      availableHours,
      binsPerTrip,
      tripsPerVehicle,
      binsPerVehicle,
      tripHours,
      fullLoadVolume: binsPerTrip * binVolume,
      fullLoadMass: binsPerTrip * binMass,
      requiredTrips,
      requiredVehicles,
      dailyRouteKm,
      lastTripBins,
      feasible
    };
  }
  