import { test } from "node:test";
import assert from "node:assert/strict";
import { compareFleetNetwork, SAKARYA_FLEET_ZONES, SAKARYA_SERVICE_LOAD, SAKARYA_FLEET_ASSUMPTIONS } from "../src/fleetComparison.ts";
import { compareFleetEconomics, EXAMPLE_FLEET_ECONOMICS as base, DIESEL_CO2_KG_PER_LITRE } from "../src/fleetEconomics.ts";

const network = compareFleetNetwork(SAKARYA_SERVICE_LOAD, SAKARYA_FLEET_ZONES);
function close(a: number, b: number) {
  assert.ok(Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(b)), `${a} != ${b}`);
}

test("Sakarya collection and transfer fuel totals", () => {
  const r = compareFleetEconomics(network, base);
  assert.ok(r.hcs && r.scs);
  close(r.hcs.collection.dailyFuel, 9963 * .35 + 243);
  close(r.scs.collection.dailyFuel, 8319 * .5 + 90 * 3);
  close(r.hcs.transfer.dailyFuel, 2516 * .32 + 34 * .5);
  close(r.hcs.dailyFuel, 4552.17);
  close(r.scs.dailyFuel, 5251.62);
});
test("Annual fuel and direct CO2 use operating days and EPA factor", () => {
  const r = compareFleetEconomics(network, base);
  assert.ok(r.hcs && r.scs);
  close(DIESEL_CO2_KG_PER_LITRE, 10.21 / 3.785411784);
  close(r.hcs.annualFuel, 4552.17 * 365);
  close(r.hcs.annualCO2Kg, 4552.17 * 365 * DIESEL_CO2_KG_PER_LITRE);
  close(r.hcs.dailyCO2Kg, 4552.17 * DIESEL_CO2_KG_PER_LITRE);
});
test("Annualized investment is counted once", () => {
  const r = compareFleetEconomics(network, base);
  assert.ok(r.hcs && r.scs);
  close(r.hcs.investmentCost, 52 * 90000 + 10 * 140000);
  close(r.hcs.annualCapitalCost, 608000);
  close(r.scs.annualCapitalCost, 1580000);
  close(r.hcs.annualCrewCost, (52 * 120 + 10 * 120) * 365);
  close(r.hcs.annualMaintenanceCost, (9963 * .2 + 2516 * .25) * 365);
  close(r.hcs.annualOperatingCost, r.hcs.annualFuelCost + r.hcs.annualCrewCost + r.hcs.annualMaintenanceCost);
  close(r.hcs.annualCost, 6772797.075);
  close(r.scs.annualCost, 11946777.45);
});
test("Per-tonne indicators count unique service mass", () => {
  const r = compareFleetEconomics(network, base);
  assert.ok(r.hcs && r.scs && r.hcs.costPerTonne !== null && r.hcs.fuelPerTonne !== null && r.hcs.co2KgPerTonne !== null);
  close(r.annualWaste, SAKARYA_SERVICE_LOAD * 365);
  close(r.hcs.costPerTonne, r.hcs.annualCost / r.annualWaste);
  close(r.hcs.fuelPerTonne, r.hcs.dailyFuel / SAKARYA_SERVICE_LOAD);
  close(r.hcs.co2KgPerTonne, r.hcs.dailyCO2Kg / SAKARYA_SERVICE_LOAD);
});
test("No transfer route produces zero transfer costs", () => {
  const r = compareFleetEconomics(compareFleetNetwork(100, [{name:"Direct",share:1,collectionKm:20,transferKm:null}]), base);
  assert.ok(r.hcs && r.scs);
  assert.ok(Object.values(r.hcs.transfer).every(v => v === 0));
});
test("Zero waste produces zero fleet cost and undefined intensities", () => {
  const r = compareFleetEconomics(compareFleetNetwork(0, SAKARYA_FLEET_ZONES), base);
  assert.ok(r.hcs && r.scs);
  assert.equal(r.annualWaste, 0);
  assert.equal(r.hcs.annualCost, 0);
  assert.equal(r.scs.annualCO2Kg, 0);
  assert.equal(r.hcs.costPerTonne, null);
  assert.equal(r.scs.fuelPerTonne, null);
  assert.equal(r.scs.co2KgPerTonne, null);
});
test("Infeasible systems do not receive fabricated estimates", () => {
  const r = compareFleetEconomics(compareFleetNetwork(100, [{name:"Far",share:1,collectionKm:1000,transferKm:null}]), base);
  assert.equal(r.hcs, null);
  assert.equal(r.scs, null);
  assert.equal(r.annualCostDifference, null);
  assert.equal(r.annualCO2DifferenceKg, null);
});
test("One infeasible system does not suppress feasible alternative", () => {
  // A truck unable to carry a single bin makes SCS infeasible only.
  const changed = compareFleetNetwork(SAKARYA_SERVICE_LOAD, SAKARYA_FLEET_ZONES, {
    ...SAKARYA_FLEET_ASSUMPTIONS, scs: { ...SAKARYA_FLEET_ASSUMPTIONS.scs, maxPayload: 0.01 }
  });
  const r = compareFleetEconomics(changed, base);
  assert.ok(r.hcs);
  assert.equal(r.scs, null);
  assert.equal(r.annualCostDifference, null);
});
test("Fuel price changes costs but not fuel or emissions", () => {
  const a = compareFleetEconomics(network, base);
  const b = compareFleetEconomics(network, {...base, fuelPricePerLitre: 0});
  assert.ok(a.hcs && b.hcs);
  close(a.hcs.annualCost - b.hcs.annualCost, a.hcs.annualFuelCost);
  close(a.hcs.annualCO2Kg, b.hcs.annualCO2Kg);
});
test("Operating days scale variable costs, not annualized capital", () => {
  const a = compareFleetEconomics(network, base);
  const b = compareFleetEconomics(network, {...base, operatingDays: 180});
  assert.ok(a.scs && b.scs);
  close(b.scs.annualOperatingCost, a.scs.annualOperatingCost * 180 / 365);
  close(a.scs.annualCapitalCost, b.scs.annualCapitalCost);
});
test("Vehicle-specific inputs affect only their assigned legs", () => {
  const a = compareFleetEconomics(network, base);
  const b = compareFleetEconomics(network, {...base, scs: {...base.scs, extraFuelLitresPerTrip: 0}});
  assert.ok(a.hcs && a.scs && b.hcs && b.scs);
  close(a.hcs.annualCost, b.hcs.annualCost);
  close(a.scs.dailyFuel - b.scs.dailyFuel, 270);
  close(a.scs.transfer.dailyFuel, b.scs.transfer.dailyFuel);
});
test("Invalid economics inputs are rejected", () => {
  for (const patch of [{operatingDays:0},{operatingDays:367},{operatingDays:2.5},{fuelPricePerLitre:-1},{co2KgPerLitre:Infinity}])
    assert.throws(() => compareFleetEconomics(network, {...base, ...patch}), RangeError);
  for (const patch of [{usefulLifeYears:0},{crewCostPerVehicleDay:-1},{fuelLitresPer100Km:NaN},{extraFuelLitresPerTrip:-1}])
    assert.throws(() => compareFleetEconomics(network, {...base, hcs:{...base.hcs,...patch}}), RangeError);
});
test("Numerical overflow is rejected", () => {
  assert.throws(() => compareFleetEconomics(network, {...base, fuelPricePerLitre:Number.MAX_VALUE}), RangeError);
});
test("Differences preserve signs and support equal scenarios", () => {
  const r = compareFleetEconomics(network, base);
  assert.ok(r.hcs && r.scs && r.annualCostDifference !== null && r.annualCO2DifferenceKg !== null);
  close(r.annualCostDifference, r.scs.annualCost - r.hcs.annualCost);
  close(r.annualCO2DifferenceKg, r.scs.annualCO2Kg - r.hcs.annualCO2Kg);
  const zero = compareFleetEconomics(compareFleetNetwork(0, SAKARYA_FLEET_ZONES), base);
  assert.equal(zero.annualCostDifference, 0);
  assert.equal(zero.annualCO2DifferenceKg, 0);
});
