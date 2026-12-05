
import { test } from "node:test";
import assert from "node:assert/strict";

import { calculateHCS } from "../src/hcs.ts";

const base = {
  dailyWaste: 1123693 * 1.1 / 1000 * 0.7 / 3,
  nominalPayload: 4,
  utilization: 0.9,
  pickupMinutes: 5,
  unloadingMinutes: 5,
  siteMinutes: 25,
  localDistanceKm: 1,
  localA: 0.060,
  localB: 0.042,
  haulOneWayKm: 20,
  haulA: 0.0022,
  haulB: 0.014,
  shiftHours: 8,
  offRouteFraction: 0.15
};

function close(
  actual: number,
  expected: number
) {
  assert.ok(
    Math.abs(actual - expected) < 1e-8,
    `Expected ${expected}, received ${actual}`
  );
}

test("Sakarya collection routes", () => {
  const routes = [
    [20, 1.247533333333333, 5, 17, 3321],
    [25, 1.387533333333333, 4, 21, 4131],
    [15, 1.107533333333333, 6, 14, 2511]
  ];

  for (
    const [distance, time, trips, vehicles, km]
    of routes
  ) {
    const result = calculateHCS({
      ...base,
      haulOneWayKm: distance
    });

    close(result.tripHours, time);
    close(result.payload, 3.6);
    close(result.availableHours, 6.8);

    assert.equal(result.requiredTrips, 81);
    assert.equal(result.tripsPerVehicle, trips);
    assert.equal(result.requiredVehicles, vehicles);
    assert.equal(result.requiredRouteKmPerDay, km);
    assert.equal(result.feasible, true);
  }
});

test("Sakarya transfer route", () => {
  const result = calculateHCS({
    ...base,
    nominalPayload: 20,
    haulOneWayKm: 36,
    localDistanceKm: 0,
    localA: 0,
    localB: 0
  });

  close(result.tripHours, 1.593533333333333);

  assert.equal(result.requiredTrips, 17);
  assert.equal(result.tripsPerVehicle, 4);
  assert.equal(result.requiredVehicles, 5);
  assert.equal(result.requiredRouteKmPerDay, 1224);
});

test("Floating-point integer boundaries", () => {
  const result = calculateHCS({
    ...base,
    dailyWaste: 0.3,
    nominalPayload: 0.1,
    utilization: 1,
    pickupMinutes: 6,
    unloadingMinutes: 0,
    siteMinutes: 0,
    localDistanceKm: 0,
    localA: 0,
    localB: 0,
    haulOneWayKm: 0,
    haulA: 0,
    haulB: 0,
    shiftHours: 0.3,
    offRouteFraction: 0
  });

  assert.equal(result.requiredTrips, 3);
  assert.equal(result.tripsPerVehicle, 3);
  assert.equal(result.requiredVehicles, 1);
});

test("Zero waste requires no fleet", () => {
  const result = calculateHCS({
    ...base,
    dailyWaste: 0
  });

  assert.equal(result.requiredTrips, 0);
  assert.equal(result.requiredVehicles, 0);
  assert.equal(result.requiredRouteKmPerDay, 0);
});

test("Trip longer than shift is infeasible", () => {
  const result = calculateHCS({
    ...base,
    haulOneWayKm: 1000
  });

  assert.equal(result.tripsPerVehicle, 0);
  assert.equal(result.feasible, false);
  assert.equal(result.requiredVehicles, null);
});

test("Depot travel reduces available hours", () => {
  const result = calculateHCS({
    ...base,
    depotMinutes: 60
  });

  close(result.availableHours, 5.8);

  assert.equal(result.tripsPerVehicle, 4);
  assert.equal(result.requiredVehicles, 21);
});

test("No usable work time", () => {
  const result = calculateHCS({
    ...base,
    offRouteFraction: 1
  });

  assert.equal(result.availableHours, 0);
  assert.equal(result.feasible, false);
});

test("Invalid parameters are rejected", () => {
  const invalidInputs = [
    { utilization: 0 },
    { utilization: 1.1 },
    { offRouteFraction: 1.1 },
    { nominalPayload: 0 },
    { dailyWaste: -1 },
    { haulOneWayKm: Infinity },
    { pickupMinutes: NaN },
    { shiftHours: 0 },
    { depotMinutes: -1 }
  ];

  for (const patch of invalidInputs) {
    assert.throws(
      () => calculateHCS({
        ...base,
        ...patch
      }),
      RangeError
    );
  }
});

test("Zero trip duration is rejected", () => {
  assert.throws(
    () => calculateHCS({
      ...base,
      pickupMinutes: 0,
      unloadingMinutes: 0,
      siteMinutes: 0,
      localA: 0,
      localB: 0,
      haulA: 0,
      haulB: 0
    }),
    RangeError
  );
});

test("Unsafe trip counts are rejected", () => {
  assert.throws(
    () => calculateHCS({
      ...base,
      dailyWaste: Number.MAX_VALUE
    }),
    RangeError
  );
});
