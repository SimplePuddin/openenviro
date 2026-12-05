import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveFleetServiceLoad } from "../src/fleetServiceLoad.ts";
import { allocateWaste } from "../src/wasteAllocation.ts";
import { dailyWaste } from "../src/waste.ts";
import { compareFleetNetwork, SAKARYA_FLEET_ZONES, SAKARYA_FLEET_ASSUMPTIONS } from "../src/fleetComparison.ts";

const allocation = allocateWaste(1000, 0.3, 0.5);

test("Manual load is independent of Waste Lab", () => {
  assert.equal(resolveFleetServiceLoad("manual", "125.5", null), 125.5);
  assert.equal(resolveFleetServiceLoad("manual", "125.5", allocation), 125.5);
});

test("Total generated load uses Waste Lab allocation", () => {
  assert.equal(resolveFleetServiceLoad("generated", "", allocation), 1000);
});

test("Residual load includes both compost and landfill", () => {
  const load = resolveFleetServiceLoad("residual", "", allocation);
  assert.equal(load, 700);
  assert.equal(load, allocation.compost + allocation.landfill);
});

test("Changing recycling changes linked residual, not generated load", () => {
  const updated = allocateWaste(1000, 0.5, 0.5);
  assert.equal(resolveFleetServiceLoad("generated", "", updated), 1000);
  assert.equal(resolveFleetServiceLoad("residual", "", updated), 500);
  const compostChanged = allocateWaste(1000, 0.5, 1);
  assert.equal(resolveFleetServiceLoad("residual", "", compostChanged), 500);
});

test("Complete recycling and zero waste produce valid zero loads", () => {
  assert.equal(resolveFleetServiceLoad("residual", "", allocateWaste(1000, 1, 0.5)), 0);
  assert.equal(resolveFleetServiceLoad("generated", "", allocateWaste(0, 0.3, 0.5)), 0);
  assert.equal(resolveFleetServiceLoad("manual", "0", null), 0);
});

test("Invalid linked Waste Lab inputs are rejected", () => {
  for (const source of ["generated", "residual"] as const) {
    assert.throws(() => resolveFleetServiceLoad(source, "100", null), RangeError);
    assert.throws(() => resolveFleetServiceLoad(source, "100", {totalWaste: Infinity, residual: -1}), RangeError);
  }
});

test("Invalid manual loads are rejected", () => {
  for (const value of ["", " ", "-1", "NaN", "Infinity"]) {
    assert.throws(() => resolveFleetServiceLoad("manual", value, allocation), RangeError);
  }
});

test("Population, allocation and network calculations work together", () => {
  const waste = dailyWaste(1000000, 1);
  const flows = allocateWaste(waste, 0.3, 0.5);
  const residual = resolveFleetServiceLoad("residual", "", flows);
  const r = compareFleetNetwork(residual, SAKARYA_FLEET_ZONES, SAKARYA_FLEET_ASSUMPTIONS);
  assert.equal(r.dailyWaste, 700);
  assert.ok(Math.abs(r.directWaste + r.transferredWaste - 700) < 1e-8);
  assert.equal(r.hcs.total.vehicles, 49);
  assert.equal(r.scs.total.vehicles, 80);
});
