import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateLandfillCapacity, calculateLandfillCapacitySchedule } from "../src/landfillCapacity.ts";
import { projectLandfillSchedule } from "../src/landfillWaste.ts";

const base = { annualLandfill: 800, compactedDensity: 0.8, coverFractionOfWasteVolume: 0.2 };
const historical = [851292, 861570, 872872, 888556, 902267, 917373, 932706,
  953181, 976948, 990214, 1010700, 1029650, 1042649, 1060876, 1080080,
  1098115, 1110735, 1123693];
const growth = historical.slice(1).reduce((s, p, i) => s + (p - historical[i]) / historical[i], 0) / 17;
const sakarya = {
  baseYear: 2025, basePopulation: 1123693, annualPopulationGrowth: growth,
  startYear: 2031, endYear: 2060, baseWasteRate: 1.1,
  recyclingFraction: 0.3, compostFractionOfResidual: 0.5
};
function close(actual: number, expected: number, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `Expected ${expected}, received ${actual}`);
}
function reference(density = 0.8, rejects = 0) {
  const mass = projectLandfillSchedule({ ...sakarya, compostRejectFraction: rejects });
  return calculateLandfillCapacitySchedule(mass.rows.map(row => ({
    year: row.year, annualLandfill: row.annualLandfill,
    compactedDensity: density, coverFractionOfWasteVolume: 0.2
  })), { availableAirspace: 12960000 });
}

test("Sakarya 2031-2060 reference airspace", () => {
  const r = reference();
  close(r.totalLandfillMass, 6688167.573973494, 1e-6);
  close(r.wasteVolume, 8360209.467466868, 1e-6);
  close(r.coverVolume, 1672041.893493374, 1e-6);
  close(r.occupiedVolume, 10032251.360960241, 1e-6);
  assert.equal(r.rows.length, 30);
  assert.equal(r.capacityAdequate, true);
  close(r.actualReserveFraction!, 12960000 / r.occupiedVolume - 1);
});
test("Sakarya annual and cumulative capacity milestones", () => {
  const r = reference();
  close(r.rows[0].occupiedVolume, 477.17700771124566 * 365 * 1.5, 1e-6);
  close(r.rows[9].cumulativeOccupiedVolume, 1876630.4031969763 * 1.5, 1e-6);
  close(r.rows[19].cumulativeOccupiedVolume, 4086316.5291621196 * 1.5, 1e-6);
  close(r.rows[29].cumulativeOccupiedVolume, r.occupiedVolume);
});
test("Known mass density and cover calculation", () => {
  const r = calculateLandfillCapacity(base);
  close(r.wasteVolume, 1000);
  close(r.coverVolume, 200);
  close(r.occupiedVolume, 1200);
  close(r.coverFractionOfOccupiedVolume!, 1 / 6);
});
test("Cover fraction is relative to waste volume", () => {
  const r = calculateLandfillCapacity({ ...base, coverFractionOfWasteVolume: 1.2 });
  close(r.coverVolume, 1200);
  close(r.occupiedVolume, 2200);
});
test("No cover consumes only compacted waste volume", () => {
  const r = calculateLandfillCapacity({ ...base, coverFractionOfWasteVolume: 0 });
  close(r.occupiedVolume, 1000);
  close(r.coverVolume, 0);
});
test("Zero waste produces zero occupied airspace", () => {
  const r = calculateLandfillCapacity({ ...base, annualLandfill: 0 });
  assert.equal(r.occupiedVolume, 0);
  assert.equal(r.coverFractionOfOccupiedVolume, null);
});
test("Lower compaction density increases required airspace", () => {
  const r = calculateLandfillCapacity({ ...base, compactedDensity: 0.4 });
  close(r.occupiedVolume, 2400);
});
test("Annual density and cover changes are evaluated separately", () => {
  const r = calculateLandfillCapacitySchedule([
    { ...base, year: 2031 },
    { ...base, year: 2032, compactedDensity: 0.4, coverFractionOfWasteVolume: 0.1 }
  ]);
  close(r.totalLandfillMass, 1600);
  close(r.wasteVolume, 3000);
  close(r.coverVolume, 400);
  close(r.occupiedVolume, 3400);
});
test("Reserve increases design target without consuming airspace", () => {
  const r = calculateLandfillCapacitySchedule([{ ...base, year: 2031 }], { reserveFraction: 0.25 });
  close(r.occupiedVolume, 1200);
  close(r.reserveVolume, 300);
  close(r.targetAirspace, 1500);
});
test("Available capacity equal to demand is adequate", () => {
  const r = calculateLandfillCapacitySchedule([{ ...base, year: 2031 }], { availableAirspace: 1200 });
  assert.equal(r.capacityAdequate, true);
  close(r.occupiedAirspaceMargin!, 0);
  close(r.actualReserveFraction!, 0);
});
test("Physical capacity and reserve target are distinct checks", () => {
  const r = calculateLandfillCapacitySchedule([{ ...base, year: 2031 }], { availableAirspace: 1300, reserveFraction: 0.25 });
  assert.equal(r.capacityAdequate, true);
  assert.equal(r.targetAdequate, false);
  close(r.occupiedAirspaceMargin!, 100);
  close(r.targetAirspaceMargin!, -200);
});
test("Capacity shortfall is explicitly negative", () => {
  const r = calculateLandfillCapacitySchedule([{ ...base, year: 2031 }], { availableAirspace: 1000 });
  assert.equal(r.capacityAdequate, false);
  close(r.occupiedAirspaceMargin!, -200);
});
test("Unspecified available airspace leaves comparison undefined", () => {
  const r = calculateLandfillCapacitySchedule([{ ...base, year: 2031 }]);
  assert.equal(r.capacityAdequate, null);
  assert.equal(r.targetAdequate, null);
  assert.equal(r.actualReserveFraction, null);
});
test("Zero demand and zero available capacity have no reserve ratio", () => {
  const r = calculateLandfillCapacitySchedule([{ ...base, year: 2031, annualLandfill: 0 }], { availableAirspace: 0, reserveFraction: 0.3 });
  assert.equal(r.capacityAdequate, true);
  assert.equal(r.targetAdequate, true);
  assert.equal(r.actualReserveFraction, null);
  assert.equal(r.targetAirspace, 0);
});
test("Sakarya joint low-density and compost reject sensitivity", () => {
  const r = reference(0.7, 0.1);
  close(r.occupiedVolume, 6688167.573973494 * 1.1 / 0.7 * 1.2, 1e-6);
  assert.equal(r.capacityAdequate, true);
});
test("Invalid mass density and cover inputs are rejected", () => {
  for (const patch of [{ annualLandfill: -1 }, { compactedDensity: 0 }, { compactedDensity: -1 },
    { compactedDensity: Infinity }, { coverFractionOfWasteVolume: -0.1 }, { coverFractionOfWasteVolume: NaN }]) {
    assert.throws(() => calculateLandfillCapacity({ ...base, ...patch }), RangeError);
  }
});
test("Invalid reserve or available capacity is rejected", () => {
  for (const options of [{ reserveFraction: -1 }, { reserveFraction: Infinity }, { availableAirspace: -1 }, { availableAirspace: NaN }]) {
    assert.throws(() => calculateLandfillCapacitySchedule([{ ...base, year: 2031 }], options), RangeError);
  }
});
test("Empty, unordered, duplicate and nonconsecutive years are rejected", () => {
  for (const years of [[], [2032, 2031], [2031, 2031], [2031, 2033], [2031.5], [10000], [0]]) {
    assert.throws(() => calculateLandfillCapacitySchedule(years.map(year => ({ ...base, year }))), RangeError);
  }
});
test("Numerical overflow and underflow are rejected", () => {
  for (const patch of [{ annualLandfill: Number.MAX_VALUE, compactedDensity: 0.1 },
    { annualLandfill: Number.MIN_VALUE, compactedDensity: Number.MAX_VALUE },
    { coverFractionOfWasteVolume: Number.MAX_VALUE }]) {
    assert.throws(() => calculateLandfillCapacity({ ...base, ...patch }), RangeError);
  }
});
test("Cumulative overflow is rejected", () => {
  const row = { ...base, annualLandfill: Number.MAX_VALUE * 0.6, compactedDensity: 1, coverFractionOfWasteVolume: 0 };
  assert.throws(() => calculateLandfillCapacitySchedule([{ ...row, year: 2031 }, { ...row, year: 2032 }]), RangeError);
});
