
import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateSCS } from "../src/scs.ts";

const base = {
  dailyWaste: 1123693 * 1.1 / 1000 * 0.7 / 3,
  containerVolume: 0.8,
  utilization: 0.9,
  looseDensity: 0.25,
  vehicleVolume: 20,
  compactionFactor: 2,
  maxPayload: 10,
  serviceMinutes: 3,
  betweenMinutes: 3,
  betweenDistanceKm: 1,
  siteMinutes: 15,
  haulOneWayKm: 20,
  haulA: 0.0022,
  haulB: 0.014,
  shiftHours: 8,
  offRouteFraction: 0.15
};

function close(actual: number, expected: number) {
  assert.ok(
    Math.abs(actual - expected) < 1e-8,
    `Expected ${expected}, received ${actual}`
  );
}

test("Sakarya SCS collection routes", () => {
  for (const [distance, hours, km] of [
    [20, 6.2622, 2773],
    [25, 6.4022, 3073],
    [15, 6.1222, 2473]
  ]) {
    const r = calculateSCS({
      ...base,
      haulOneWayKm: distance
    });

    assert.ok(r.tripHours !== null);

    close(r.tripHours, hours);

    assert.equal(r.requiredBins, 1603);
    assert.equal(r.binsPerTrip, 55);
    assert.equal(r.tripsPerVehicle, 1);
    assert.equal(r.requiredTrips, 30);
    assert.equal(r.requiredVehicles, 30);
    assert.equal(r.dailyRouteKm, km);
    assert.equal(r.feasible, true);
  }
});

test("Volume and mass capacity are not rounded upward", () => {
  const r = calculateSCS(base);

  assert.equal(r.volumeLimit, 55);
  assert.equal(r.massLimit, 55);

  close(r.fullLoadVolume, 39.6);
  close(r.fullLoadMass, 9.9);
});

test("Mass limit can be more restrictive than volume", () => {
  const r = calculateSCS({
    ...base,
    maxPayload: 5
  });

  assert.equal(r.maxBins, 27);
  assert.ok(r.fullLoadMass <= 5);
});

test("Smaller loads can improve shift productivity", () => {
  const r = calculateSCS({
    ...base,
    dailyWaste: 17,
    containerVolume: 1,
    utilization: 1,
    looseDensity: 1,
    vehicleVolume: 5,
    compactionFactor: 1,
    maxPayload: 5,
    serviceMinutes: 10,
    betweenMinutes: 0,
    siteMinutes: 5,
    haulOneWayKm: 0,
    haulA: 0,
    haulB: 0,
    shiftHours: 1.5,
    offRouteFraction: 0
  });

  assert.equal(r.maxBins, 5);
  assert.equal(r.binsPerTrip, 4);
  assert.equal(r.tripsPerVehicle, 2);
  assert.equal(r.binsPerVehicle, 8);
  assert.equal(r.requiredTrips, 5);
  assert.equal(r.requiredVehicles, 3);
  assert.equal(r.lastTripBins, 1);
});

test("Last partial trip uses only actual local links", () => {
  const r = calculateSCS(base);

  assert.equal(r.lastTripBins, 8);

  assert.equal(
    r.dailyRouteKm,
    30 * 40 + 1603 - 30
  );
});

test("Zero waste requires no collection vehicles", () => {
  const r = calculateSCS({
    ...base,
    dailyWaste: 0
  });

  assert.equal(r.requiredBins, 0);
  assert.equal(r.requiredTrips, 0);
  assert.equal(r.requiredVehicles, 0);
  assert.equal(r.dailyRouteKm, 0);
  assert.equal(r.feasible, true);
});

test("No complete trip fits in the shift", () => {
  const r = calculateSCS({
    ...base,
    haulOneWayKm: 1000
  });

  assert.equal(r.feasible, false);
  assert.equal(r.requiredVehicles, null);
  assert.equal(r.dailyRouteKm, null);
});

test("A vehicle unable to carry one bin is infeasible", () => {
  const r = calculateSCS({
    ...base,
    maxPayload: 0.01
  });

  assert.equal(r.maxBins, 0);
  assert.equal(r.feasible, false);
  assert.equal(r.requiredTrips, null);
});

test("Depot time reduces effective shift", () => {
  const r = calculateSCS({
    ...base,
    depotMinutes: 60
  });

  close(r.availableHours, 5.8);

  assert.ok(r.binsPerTrip < 55);

  assert.ok(
    r.tripHours !== null &&
    r.tripHours <= 5.8
  );
});

test("Exact decimal trip and bin boundaries", () => {
  const r = calculateSCS({
    ...base,
    dailyWaste: 0.3,
    containerVolume: 0.1,
    utilization: 1,
    looseDensity: 1,
    vehicleVolume: 0.3,
    compactionFactor: 1,
    maxPayload: 0.3,
    serviceMinutes: 6,
    betweenMinutes: 0,
    siteMinutes: 0,
    haulOneWayKm: 0,
    haulA: 0,
    haulB: 0,
    shiftHours: 0.3,
    offRouteFraction: 0
  });

  assert.equal(r.maxBins, 3);
  assert.equal(r.requiredBins, 3);
  assert.equal(r.binsPerVehicle, 3);
  assert.equal(r.requiredVehicles, 1);
});

test("Invalid inputs are rejected", () => {
  for (const patch of [
    { looseDensity: 0 },
    { utilization: 1.1 },
    { compactionFactor: 0.5 },
    { dailyWaste: -1 },
    { maxPayload: 0 },
    { shiftHours: 0 },
    { offRouteFraction: 1.1 },
    { haulB: NaN },
    { depotMinutes: -1 },
    { containerVolume: Infinity }
  ]) {
    assert.throws(
      () => calculateSCS({
        ...base,
        ...patch
      }),
      RangeError
    );
  }
});

test("Zero trip duration is rejected", () => {
  assert.throws(
    () => calculateSCS({
      ...base,
      serviceMinutes: 0,
      siteMinutes: 0,
      haulA: 0,
      haulB: 0
    }),
    RangeError
  );
});

test("Unsafe or excessive bin counts are rejected", () => {
  assert.throws(
    () => calculateSCS({
      ...base,
      dailyWaste: Number.MAX_VALUE
    }),
    RangeError
  );

  assert.throws(
    () => calculateSCS({
      ...base,
      containerVolume: 0.000001
    }),
    RangeError
  );
});
