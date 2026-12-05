import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calculateLandfillYear, calculateLandfillSchedule, projectLandfillSchedule
} from "../src/landfillWaste.ts";

const year = {
  year: 2031, population: 1_000_000, wasteRate: 1,
  recyclingFraction: 0.3, compostFractionOfResidual: 0.5
};
const historical = [851292, 861570, 872872, 888556, 902267, 917373, 932706,
  953181, 976948, 990214, 1010700, 1029650, 1042649, 1060876, 1080080,
  1098115, 1110735, 1123693];
const growth = historical.slice(1).reduce((sum, p, i) =>
  sum + (p - historical[i]) / historical[i], 0) / (historical.length - 1);
const sakarya = {
  baseYear: 2025, basePopulation: 1123693, annualPopulationGrowth: growth,
  startYear: 2031, endYear: 2060, baseWasteRate: 1.1,
  recyclingFraction: 0.3, compostFractionOfResidual: 0.5
};
function close(actual: number, expected: number, tolerance = 1e-7) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    `Expected ${expected}, received ${actual}`);
}

test("Sakarya 2031-2060 reference mass schedule", () => {
  const r = projectLandfillSchedule(sakarya);
  assert.equal(r.designYears, 30);
  assert.equal(r.totalDays, 10950);
  close(r.rows[0].dailyLandfill, 477.17700771124566);
  close(r.rows[29].dailyLandfill, 766.3723861496301);
  close(r.totalLandfillMass, 6688167.573973494, 1e-6);
  close(r.peakDailyLandfill, r.rows[29].dailyLandfill);
});
test("Sakarya intermediate cumulative mass milestones", () => {
  const r = projectLandfillSchedule(sakarya);
  close(r.rows[9].cumulativeLandfill, 1876630.4031969763, 1e-6);
  close(r.rows[19].cumulativeLandfill, 4086316.5291621196, 1e-6);
  close(r.rows[29].cumulativeLandfill, r.totalLandfillMass);
});
test("Known 30-35-35 daily allocation and annual mass", () => {
  const r = calculateLandfillYear(year);
  close(r.dailyGenerated, 1000);
  close(r.dailyRecycled, 300);
  close(r.dailyCompostFeed, 350);
  close(r.dailyLandfill, 350);
  close(r.annualLandfill, 127750);
  close(r.effectiveLandfillFraction!, 0.35);
});
test("Compost rejects return to landfill without double counting", () => {
  const r = calculateLandfillYear({ ...year, compostRejectFraction: 0.1 });
  close(r.dailyCompostReject, 35);
  close(r.dailyCompostRetained, 315);
  close(r.dailyDirectLandfill, 350);
  close(r.dailyLandfill, 385);
  close(r.annualMassBalanceError, 0);
});
test("All compost feed rejected is equivalent to no compost diversion", () => {
  const r = calculateLandfillYear({ ...year, compostRejectFraction: 1 });
  close(r.dailyLandfill, 700);
  close(r.dailyCompostRetained, 0);
});
test("Complete recycling removes landfill demand", () => {
  const r = calculateLandfillYear({ ...year, recyclingFraction: 1 });
  close(r.dailyLandfill, 0);
  close(r.dailyCompostFeed, 0);
});
test("Complete compost diversion without rejects removes landfill demand", () => {
  const r = calculateLandfillYear({ ...year, compostFractionOfResidual: 1 });
  close(r.dailyLandfill, 0);
  close(r.dailyCompostFeed, 700);
});
test("No diversion sends all waste to landfill", () => {
  const r = calculateLandfillYear({ ...year, recyclingFraction: 0, compostFractionOfResidual: 0 });
  close(r.dailyLandfill, 1000);
});
test("Zero population or waste rate yields zero demand", () => {
  for (const patch of [{ population: 0 }, { wasteRate: 0 }]) {
    const r = calculateLandfillYear({ ...year, ...patch });
    close(r.annualLandfill, 0);
    assert.equal(r.effectiveLandfillFraction, null);
  }
});
test("Explicit 366-day year and nominal 365-day default", () => {
  const leap = calculateLandfillYear({ ...year, year: 2032, daysInYear: 366 });
  close(leap.annualLandfill, 128100);
  close(calculateLandfillYear(year).annualLandfill, 127750);
});
test("Consecutive annual rows can use different diversion rates", () => {
  const r = calculateLandfillSchedule([year, { ...year, year: 2032, recyclingFraction: 0.5 }]);
  close(r.rows[1].dailyLandfill, 250);
  close(r.totalLandfillMass, 219000);
  close(r.averageDailyLandfill, 300);
  close(r.peakDailyLandfill, 350);
});
test("Mass is conserved across variable yearly scenarios", () => {
  const inputs = Array.from({ length: 30 }, (_, i) => ({ ...year, year: 2031 + i,
    population: 1e6 + i * 15000, wasteRate: 1 + i * 0.01,
    recyclingFraction: i / 40, compostFractionOfResidual: 0.8 - i / 50,
    compostRejectFraction: i / 100 }));
  const r = calculateLandfillSchedule(inputs);
  for (const row of r.rows) close(row.annualMassBalanceError, 0, 1e-6);
  close(r.massBalanceError, 0, 1e-6);
  close(r.totals.landfill, r.totals.directLandfill + r.totals.compostReject, 1e-6);
});
test("Projection includes both endpoint years and preserves base values", () => {
  const r = projectLandfillSchedule({ ...sakarya, startYear: 2025, endYear: 2025 });
  assert.equal(r.designYears, 1);
  assert.equal(r.rows[0].population, sakarya.basePopulation);
  assert.equal(r.rows[0].wasteRate, 1.1);
});
test("Population decline and waste-rate growth are independent", () => {
  const r = projectLandfillSchedule({ ...sakarya, baseYear: 2031, startYear: 2031,
    endYear: 2032, basePopulation: 1000, baseWasteRate: 1,
    annualPopulationGrowth: -0.1, annualWasteRateGrowth: 0.2 });
  close(r.rows[1].population, 900);
  close(r.rows[1].wasteRate, 1.2);
  close(r.rows[1].dailyGenerated, 1.08);
});
test("A -100 percent annual population change reaches zero after base year", () => {
  const r = projectLandfillSchedule({ ...sakarya, annualPopulationGrowth: -1, startYear: 2025, endYear: 2026 });
  assert.equal(r.rows[0].population, sakarya.basePopulation);
  assert.equal(r.rows[1].population, 0);
  assert.equal(r.rows[1].dailyLandfill, 0);
});
test("Empty, missing, duplicate or unordered calendar years are rejected", () => {
  for (const rows of [[], [year, year], [year, { ...year, year: 2033 }], [year, { ...year, year: 2030 }]]) {
    assert.throws(() => calculateLandfillSchedule(rows), RangeError);
  }
});
test("Invalid numeric inputs, fractions and day counts are rejected", () => {
  for (const patch of [{ population: -1 }, { wasteRate: NaN }, { population: Infinity },
    { recyclingFraction: 1.1 }, { compostFractionOfResidual: -0.01 },
    { compostRejectFraction: Infinity }, { compostRejectFraction: -1 },
    { daysInYear: 367 }, { daysInYear: 0 }, { daysInYear: 1.5 }, { year: 2031.5 }]) {
    assert.throws(() => calculateLandfillYear({ ...year, ...patch }), RangeError);
  }
});
test("Invalid projection periods, growth and numerical overflow are rejected", () => {
  for (const patch of [{ startYear: 2024 }, { endYear: 2030 }, { endYear: 10000 },
    { annualPopulationGrowth: -1.01 }, { annualWasteRateGrowth: NaN },
    { basePopulation: -1 }, { annualPopulationGrowth: Number.MAX_VALUE }]) {
    assert.throws(() => projectLandfillSchedule({ ...sakarya, ...patch }), RangeError);
  }
  assert.throws(() => calculateLandfillYear({ ...year, population: Number.MAX_VALUE, wasteRate: 1000 }), RangeError);
  assert.throws(() => calculateLandfillSchedule([
    { ...year, population: Number.MAX_VALUE / 2, wasteRate: 1000, daysInYear: 1 },
    { ...year, year: 2032, population: Number.MAX_VALUE / 2, wasteRate: 1000, daysInYear: 1 },
    { ...year, year: 2033, population: Number.MAX_VALUE / 2, wasteRate: 1000, daysInYear: 1 }
  ]), RangeError);
});
