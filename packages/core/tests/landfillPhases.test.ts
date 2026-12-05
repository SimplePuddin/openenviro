import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateLandfillPhases, landfillLongitudinalVolume, landfillPositionAtVolume, landfillPhaseEndYears, evaluateLandfillPhaseScenario } from "../src/landfillPhases.ts";
import { calculateLandfillGeometry } from "../src/landfillGeometry.ts";
import { projectLandfillSchedule } from "../src/landfillWaste.ts";
import { calculateLandfillCapacitySchedule } from "../src/landfillCapacity.ts";

const geo = { baseLength: 1040, baseWidth: 720, height: 20, sideSlope: 3, supportAreaFraction: 0.25 };
const box = { baseLength: 100, baseWidth: 10, height: 2, sideSlope: 0 };
const years = (volumes: number[]) => volumes.map((occupiedVolume, i) => ({ year: 2031 + i, occupiedVolume }));
const historical = [851292, 861570, 872872, 888556, 902267, 917373, 932706, 953181, 976948, 990214, 1010700, 1029650, 1042649, 1060876, 1080080, 1098115, 1110735, 1123693];
const growth = historical.slice(1).reduce((s, p, i) => s + (p - historical[i]) / historical[i], 0) / 17;
function reference(density = 0.8, reject = 0) {
  const mass = projectLandfillSchedule({ baseYear: 2025, basePopulation: 1123693, annualPopulationGrowth: growth, startYear: 2031, endYear: 2060, baseWasteRate: 1.1, recyclingFraction: 0.3, compostFractionOfResidual: 0.5, compostRejectFraction: reject });
  return calculateLandfillCapacitySchedule(mass.rows.map(r => ({ year: r.year, annualLandfill: r.annualLandfill, compactedDensity: density, coverFractionOfWasteVolume: 0.2 }))).rows;
}
const options = { phaseEndYears: [2040, 2050, 2060], targetReserveFraction: 0.2 };
function close(a: number, b: number, tol = 1e-7) { assert.ok(Math.abs(a-b) <= tol, `Expected ${b}, received ${a}`); }

test("Sakarya capacity-balanced phases reproduce report Table 6.4", () => {
  const r = calculateLandfillPhases(geo, reference(), options);
  close(r.totalRequiredVolume, 10032251.36096024, 1e-6);
  close(r.totalDesignVolume, 12960000);
  close(r.totalSiteArea, 936000);
  const expected = [[304.58, 3.636e6, 21.93], [324.38, 4.282e6, 23.36], [411.04, 5.042e6, 29.59]];
  r.rows.forEach((p,i) => {
    close(p.baseLength, expected[i][0], 0.01);
    close(p.designVolume, expected[i][1], 500);
    close(p.baseArea/10000, expected[i][2], 0.0051);
    close(p.reserveFraction!, r.actualReserveFraction!, 1e-10);
    assert.equal(p.capacityAdequate, true);
  });
  assert.equal(r.targetAdequate, true);
});
test("Full longitudinal volume equals existing geometry engine", () => {
  close(landfillLongitudinalVolume(geo, 0, 1040), calculateLandfillGeometry(geo).grossVolume);
});
test("Three slices conserve volume and base footprint", () => {
  const r = calculateLandfillPhases(geo, reference(), options);
  close(r.rows.reduce((s,p) => s+p.designVolume,0), r.totalDesignVolume, 1e-6);
  close(r.rows.reduce((s,p) => s+p.baseArea,0), r.totalBaseArea, 1e-6);
  close(r.rows.reduce((s,p) => s+p.baseLength,0), geo.baseLength);
});
test("Symmetric end sections and half-mound boundary", () => {
  close(landfillLongitudinalVolume(geo, 0, 60), landfillLongitudinalVolume(geo, 980, 1040));
  close(landfillLongitudinalVolume(geo, 0, 520), 6480000);
  close(landfillPositionAtVolume(geo, 6480000), 520);
});
test("Outer end wedge agrees with analytic integration", () => {
  // x=30, zmax=10: integral (30-3z)(720-6z) dz = 105000.
  close(landfillLongitudinalVolume(geo, 0, 30), 105000);
});
test("Central slices have constant volume per metre", () => {
  // Height times average width = 20*(720+600)/2.
  close(landfillLongitudinalVolume(geo, 100, 200), 1320000);
});
test("Slice volume is additive across clipping breakpoints", () => {
  close(landfillLongitudinalVolume(geo, 10, 1030), [10, 60, 500, 980].reduce((s,x,i) => s+landfillLongitudinalVolume(geo,x,[60,500,980,1030][i]),0), 1e-6);
});
test("Inverse volume recovers positions in both end wedges and centre", () => {
  for (const x of [0, 1, 30, 60, 200, 520, 980, 1010, 1039, 1040]) close(landfillPositionAtVolume(geo, landfillLongitudinalVolume(geo,0,x)), x, 1e-8);
});
test("Vertical wall geometry reduces to rectangular slices", () => {
  close(landfillLongitudinalVolume(box, 20, 50), 600);
  close(landfillPositionAtVolume(box, 500), 25);
});
test("Ridge geometry also supports longitudinal allocation", () => {
  const ridge = { baseLength: 120, baseWidth: 60, height: 10, sideSlope: 3 };
  const v = calculateLandfillGeometry(ridge).grossVolume;
  close(landfillLongitudinalVolume(ridge, 0, 60), v/2);
  close(landfillPositionAtVolume(ridge,v*0.9), 120-landfillPositionAtVolume(ridge,v*0.1));
});
test("Demand-proportional phases differ from equal-length phases", () => {
  const r = calculateLandfillPhases(box, years([100, 300, 600]), { phaseEndYears:[2031,2032,2033] });
  r.rows.forEach((p,i) => close(p.baseLength,[10,30,60][i]));
  assert.equal(r.allocationBasis,"demand");
});
test("Phase end-year generator includes a shorter final phase", () => {
  assert.deepEqual(landfillPhaseEndYears(2031, 2054, 10), [2040,2050,2054]);
  assert.deepEqual(landfillPhaseEndYears(2031, 2031, 10), [2031]);
});
test("Custom phase periods may have unequal durations", () => {
  const r = calculateLandfillPhases(box,years([100,100,200,300]),{phaseEndYears:[2032,2033,2034]});
  assert.deepEqual(r.rows.map(p=>p.years),[2,1,1]);
  assert.deepEqual(r.rows.map(p=>p.requiredVolume),[200,200,300]);
});
test("Zero-demand phases get no footprint when other demand exists", () => {
  const r = calculateLandfillPhases(box, years([0,100,0,300,0]), { phaseEndYears:[2031,2032,2033,2034,2035] });
  assert.deepEqual(r.rows.map(p=>Math.round(p.baseLength)),[0,25,0,75,0]);
  assert.equal(r.rows[4].endX,100);
  assert.equal(r.rows[0].reserveFraction,null);
});
test("All-zero schedule allocates unused geometry by duration", () => {
  const r = calculateLandfillPhases(box,years([0,0,0]),{phaseEndYears:[2032,2033]});
  assert.equal(r.allocationBasis,"duration");
  close(r.rows[0].designVolume,2000*2/3);
  assert.equal(r.actualReserveFraction,null);
  assert.equal(r.capacityAdequate,true);
});
test("Capacity shortage and target reserve shortage are distinct", () => {
  const r = calculateLandfillPhases(box,years([1000,900]),{phaseEndYears:[2031,2032],targetReserveFraction:0.1});
  assert.equal(r.capacityAdequate,true); assert.equal(r.targetAdequate,false);
  const s = calculateLandfillPhases(box,years([1000,1200]),{phaseEndYears:[2031,2032]});
  assert.equal(s.capacityAdequate,false); assert.ok(s.totalMargin<0);
});
test("Exact target boundary is adequate despite floating-point rounding", () => {
  const r = calculateLandfillPhases(box,years([500,1500]),{phaseEndYears:[2031,2032]});
  assert.equal(r.capacityAdequate,true); assert.equal(r.targetAdequate,true);
  close(r.actualReserveFraction!,0);
});
test("Fixed Sakarya phases retain their geometry under joint stress", () => {
  const p = calculateLandfillPhases(geo,reference(),options);
  const r = evaluateLandfillPhaseScenario(p,reference(0.7,0.1));
  close(r.totalRequiredVolume,12611973.13949287,1e-6);
  close(r.totalMargin,348026.86050713,1e-6);
  assert.equal(r.capacityAdequate,true); assert.equal(r.targetAdequate,false);
  assert.deepEqual(r.rows.map(x=>x.designVolume),p.rows.map(x=>x.designVolume));
});
test("Aggregate surplus does not hide a local phase shortage", () => {
  const p = calculateLandfillPhases(box,years([500,500,500,500]),{phaseEndYears:[2032,2034]});
  const r = evaluateLandfillPhaseScenario(p,years([1100,0,100,100]));
  assert.equal(r.aggregateCapacityAdequate,true); assert.equal(r.capacityAdequate,false);
  assert.equal(r.firstShortfallYear,2031); assert.equal(r.rows[1].firstShortfallYear,null);
});
test("Fixed phase scenario reports first year exceeding capacity", () => {
  const p = calculateLandfillPhases(box,years([500,500,1000]),{phaseEndYears:[2032,2033]});
  const r = evaluateLandfillPhaseScenario(p,years([600,500,1000]));
  assert.equal(r.rows[0].firstShortfallYear,2032); assert.equal(r.rows[1].firstShortfallYear,null);
});
test("Invalid longitudinal positions and target volumes are rejected", () => {
  for (const [a,b] of [[-1,2],[2,1],[0,1041],[NaN,1]]) assert.throws(()=>landfillLongitudinalVolume(geo,a,b),RangeError);
  for (const v of [-1,12960001,Infinity]) assert.throws(()=>landfillPositionAtVolume(geo,v),RangeError);
});
test("Invalid annual schedules and phase periods are rejected", () => {
  for (const a of [[],years([-1]),years([NaN]),[{year:2031,occupiedVolume:1},{year:2033,occupiedVolume:1}]]) assert.throws(()=>calculateLandfillPhases(box,a,{phaseEndYears:[2031]}),RangeError);
  for (const ends of [[],[2031],[2033],[2032,2032],[2030,2032]]) assert.throws(()=>calculateLandfillPhases(box,years([1,2]),{phaseEndYears:ends}),RangeError);
  for (const duration of [0,-1,1.5,Infinity]) assert.throws(()=>landfillPhaseEndYears(2031,2060,duration),RangeError);
  assert.throws(()=>calculateLandfillPhases(box,years([1]),{phaseEndYears:[2031],targetReserveFraction:-1}),RangeError);
});
test("Scenario year range must match the plan", () => {
  const p = calculateLandfillPhases(box,years([1,2]),{phaseEndYears:[2032]});
  assert.throws(()=>evaluateLandfillPhaseScenario(p,years([1])),RangeError);
});
test("Invalid geometry and overflowing demand are rejected", () => {
  assert.throws(()=>calculateLandfillPhases({...geo,height:200},years([1]),{phaseEndYears:[2031]}),RangeError);
  assert.throws(()=>calculateLandfillPhases(box,years([Number.MAX_VALUE,Number.MAX_VALUE]),{phaseEndYears:[2032]}),RangeError);
});
