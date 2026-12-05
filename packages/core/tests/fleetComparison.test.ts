import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compareFleetNetwork,
  SAKARYA_SERVICE_LOAD,
  SAKARYA_FLEET_ZONES as zones,
  SAKARYA_FLEET_ASSUMPTIONS as defaults
} from "../src/fleetComparison.ts";

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8);

test("Sakarya network reproduces collection and transfer totals", () => {
  const r = compareFleetNetwork(SAKARYA_SERVICE_LOAD, zones);
  assert.deepEqual(r.hcs.collection, { vehicles: 52, trips: 243, routeKm: 9963 });
  assert.deepEqual(r.scs.collection, { vehicles: 90, trips: 90, routeKm: 8319 });
  assert.deepEqual(r.hcs.transfer, { vehicles: 10, trips: 34, routeKm: 2516 });
  assert.deepEqual(r.scs.transfer, r.hcs.transfer);
  assert.deepEqual(r.hcs.total, { vehicles: 62, trips: 277, routeKm: 12479 });
  assert.deepEqual(r.scs.total, { vehicles: 100, trips: 124, routeKm: 10835 });
});

test("Transfer mass is not counted twice", () => {
  const r = compareFleetNetwork(SAKARYA_SERVICE_LOAD, zones);
  close(r.transferredWaste, SAKARYA_SERVICE_LOAD * 2 / 3);
  close(r.directWaste, SAKARYA_SERVICE_LOAD / 3);
  close(r.transferredWaste + r.directWaste, r.dailyWaste);
  close(r.massBalanceError, 0);
});

test("Unequal zone shares are supported", () => {
  const r = compareFleetNetwork(1000, [
    { ...zones[0], share: 0.25 },
    { ...zones[2], share: 0.75 }
  ]);
  close(r.rows[0].dailyWaste, 250);
  close(r.rows[1].dailyWaste, 750);
  close(r.transferredWaste, 250);
  close(r.directWaste, 750);
});

test("Direct-only network requires no transfer fleet", () => {
  const r = compareFleetNetwork(100, [{ ...zones[2], share: 1 }]);
  assert.deepEqual(r.hcs.transfer, { vehicles: 0, trips: 0, routeKm: 0 });
  assert.deepEqual(r.hcs.total, r.hcs.collection);
  assert.deepEqual(r.scs.total, r.scs.collection);
  close(r.transferredWaste, 0);
});

test("Zero waste needs no vehicles or trips", () => {
  const r = compareFleetNetwork(0, zones);
  for (const system of [r.hcs, r.scs]) {
    assert.equal(system.feasible, true);
    assert.deepEqual(system.total, { vehicles: 0, trips: 0, routeKm: 0 });
  }
});

test("Invalid shares and missing zones are rejected", () => {
  for (const share of [0.5, -1, 1.1, NaN]) {
    assert.throws(() => compareFleetNetwork(100, [{ ...zones[0], share }]), RangeError);
  }
  assert.throws(() => compareFleetNetwork(100, []), RangeError);
});

test("Invalid distance and load inputs are rejected", () => {
  for (const patch of [{ collectionKm: -1 }, { transferKm: Infinity }]) {
    assert.throws(() => compareFleetNetwork(100, [{ ...zones[0], share: 1, ...patch }]), RangeError);
  }
  for (const mass of [-1, NaN, Infinity]) {
    assert.throws(() => compareFleetNetwork(mass, zones), RangeError);
  }
});

test("Duplicate and empty zone names are rejected", () => {
  assert.throws(() => compareFleetNetwork(100, [
    { ...zones[0], share: 0.5 }, { ...zones[1], name: " geyve ", share: 0.5 }
  ]), RangeError);
  assert.throws(() => compareFleetNetwork(100, [{ ...zones[0], name: " ", share: 1 }]), RangeError);
});

test("Infeasible collection affects only its own system", () => {
  const r = compareFleetNetwork(100, zones, {
    ...defaults, hcs: { ...defaults.hcs, shiftHours: 0.1 }
  });
  assert.equal(r.hcs.feasible, false);
  assert.deepEqual(r.hcs.total, { vehicles: null, trips: null, routeKm: null });
  assert.equal(r.scs.feasible, true);
  assert.ok(r.scs.total.vehicles !== null);
});

test("Infeasible transfer affects both systems", () => {
  const r = compareFleetNetwork(100, [{ ...zones[0], share: 1, transferKm: 1000 }]);
  assert.equal(r.hcs.feasible, false);
  assert.equal(r.scs.feasible, false);
  assert.equal(r.hcs.total.vehicles, null);
  assert.equal(r.scs.total.routeKm, null);
});

test("Zero transfer distance differs from direct delivery", () => {
  const r = compareFleetNetwork(100, [{ ...zones[0], share: 1, transferKm: 0 }]);
  close(r.transferredWaste, 100);
  assert.ok(r.rows[0].transfer);
  assert.equal(r.hcs.transfer.trips, 6);
});

test("Near-exact shares preserve the mass balance", () => {
  const r = compareFleetNetwork(1000, [
    { ...zones[0], share: 0.3333333333 },
    { ...zones[1], share: 0.3333333333 },
    { ...zones[2], share: 0.3333333333 }
  ]);
  close(r.massBalanceError, 0);
});
