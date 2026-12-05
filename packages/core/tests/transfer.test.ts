
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  calculateTransfer,
  calculateTransferNetwork
} from "../src/transfer.ts";

const base = {
  dailyWaste: 1123693 * 1.1 / 1000 * 0.7 / 3,
  nominalPayload: 20,
  utilization: 0.9,
  loadingMinutes: 5,
  unloadingMinutes: 5,
  siteMinutes: 25,
  haulOneWayKm: 36,
  haulA: 0.0022,
  haulB: 0.014,
  shiftHours: 8,
  offRouteFraction: 0.15
};

const geyve = { ...base, name: "Geyve" };

const karasu = {
  ...base, name: "Karasu", haulOneWayKm: 38
};

function close(actual: number, expected: number) {
  assert.ok(
    Math.abs(actual - expected) < 1e-8,
    `Expected ${expected}, received ${actual}`
  );
}

test("Sakarya Geyve transfer route", () => {
  const r = calculateTransfer(geyve);

  close(r.payload, 18);
  close(r.localHours, 0);
  close(r.tripHours, 1.593533333333333);
  close(r.availableHours, 6.8);

  assert.equal(r.requiredTrips, 17);
  assert.equal(r.tripsPerVehicle, 4);
  assert.equal(r.requiredVehicles, 5);
  assert.equal(r.requiredRouteKmPerDay, 1224);
});

test("Sakarya Karasu transfer route", () => {
  const r = calculateTransfer(karasu);

  close(r.tripHours, 1.649533333333333);

  assert.equal(r.requiredTrips, 17);
  assert.equal(r.requiredVehicles, 5);
  assert.equal(r.requiredRouteKmPerDay, 1292);
});

test("Sakarya transfer network totals", () => {
  const r = calculateTransferNetwork([geyve, karasu]);

  close(r.totalDailyWaste, base.dailyWaste * 2);

  assert.equal(r.totalRequiredTrips, 34);
  assert.equal(r.totalRequiredVehicles, 10);
  assert.equal(r.totalRequiredRouteKmPerDay, 2516);
  assert.equal(r.feasible, true);
});

test("Exact payload boundary", () => {
  const r = calculateTransfer({
    ...base,
    dailyWaste: 288
  });

  assert.equal(r.requiredTrips, 16);
  assert.equal(r.requiredVehicles, 4);
});

test("Zero waste requires no transfer vehicles", () => {
  const r = calculateTransfer({
    ...base,
    dailyWaste: 0
  });

  assert.equal(r.requiredTrips, 0);
  assert.equal(r.requiredVehicles, 0);
  assert.equal(r.requiredRouteKmPerDay, 0);
});

test("Empty network represents direct delivery only", () => {
  const r = calculateTransferNetwork([]);

  assert.equal(r.totalDailyWaste, 0);
  assert.equal(r.totalRequiredTrips, 0);
  assert.equal(r.totalRequiredVehicles, 0);
  assert.equal(r.totalRequiredRouteKmPerDay, 0);
  assert.equal(r.feasible, true);
});

test("Long trip exceeding the shift is infeasible", () => {
  const r = calculateTransfer({
    ...base,
    haulOneWayKm: 1000
  });

  assert.equal(r.feasible, false);
  assert.equal(r.requiredVehicles, null);
});

test("Infeasible route invalidates network fleet total", () => {
  const r = calculateTransferNetwork([
    geyve,
    { ...karasu, haulOneWayKm: 1000 }
  ]);

  assert.equal(r.feasible, false);
  assert.equal(r.totalRequiredVehicles, null);
  assert.equal(r.totalRequiredTrips, 34);
});

test("Depot time reduces transfer productivity", () => {
  const r = calculateTransfer({
    ...base,
    depotMinutes: 60
  });

  close(r.availableHours, 5.8);

  assert.equal(r.tripsPerVehicle, 3);
  assert.equal(r.requiredVehicles, 6);
});

test("Invalid transfer parameters are rejected", () => {
  for (const patch of [
    { loadingMinutes: -1 },
    { utilization: 0 },
    { dailyWaste: -1 },
    { nominalPayload: 0 },
    { haulOneWayKm: Infinity },
    { offRouteFraction: 1.1 }
  ]) {
    assert.throws(
      () => calculateTransfer({
        ...base,
        ...patch
      }),
      RangeError
    );
  }
});

test("Empty or duplicate route names are rejected", () => {
  assert.throws(
    () => calculateTransferNetwork([
      { ...geyve, name: " " }
    ]),
    RangeError
  );

  assert.throws(
    () => calculateTransferNetwork([
      geyve,
      { ...karasu, name: " geyve " }
    ]),
    RangeError
  );
});
