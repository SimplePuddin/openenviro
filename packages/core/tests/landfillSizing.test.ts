import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateLandfillSizing, compareLandfillSizingHeights } from "../src/landfillSizing.ts";
import { calculateLandfillGeometry } from "../src/landfillGeometry.ts";

const base = {
  occupiedVolume: 10032251.36096024,
  height: 20, sideSlope: 3, aspectRatio: 1040 / 720,
  reserveFraction: .2, supportAreaFraction: .25
};
function close(actual: number, expected: number, tolerance = 1e-10) {
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `Expected ${expected}, received ${actual}`);
}
function geo(r: ReturnType<typeof calculateLandfillSizing>) {
  if (r.geometry === null) throw new Error("Expected positive-demand geometry");
  return r.geometry;
}

test("Sakarya reference dimensions recovered from gross capacity", () => {
  const r = calculateLandfillSizing({ ...base, occupiedVolume: 12960000, reserveFraction: 0 });
  const g = geo(r);
  close(g.baseLength, 1040); close(g.baseWidth, 720);
  close(g.grossVolume, 12960000); close(g.totalSiteArea, 936000);
});
test("Sakarya design with twenty percent target reserve", () => {
  const r = calculateLandfillSizing(base); const g = geo(r);
  close(r.targetAirspace, 12038701.633152287);
  close(g.baseLength, 1004.9481835053336); close(g.baseWidth, 695.7333578113848);
  close(r.actualReserveFraction!, .2);
  close(r.totalSiteArea, 873969.9676707719);
  assert.ok(g.grossVolume >= r.targetAirspace);
});
test("Ten metre grid rounds the Sakarya design upward", () => {
  const r = calculateLandfillSizing({ ...base, dimensionIncrement: 10 });
  const g = geo(r);
  assert.equal(g.baseLength, 1010); assert.equal(g.baseWidth, 700);
  close(g.grossVolume, 12184000); close(g.totalSiteArea, 883750);
  assert.ok(r.actualReserveFraction! >= .2);
  close(r.achievedAspectRatio!, 1010 / 700);
});
test("Exact grid boundary does not add a spurious ten metre increment", () => {
  const r = calculateLandfillSizing({ ...base, occupiedVolume: 12960000, reserveFraction: 0, dimensionIncrement: 10 });
  assert.equal(geo(r).baseLength, 1040); assert.equal(geo(r).baseWidth, 720);
});
test("Positive capacity increment cannot be lost by grid snapping", () => {
  const r = calculateLandfillSizing({ ...base, occupiedVolume: 12960000 + .01, reserveFraction: 0, dimensionIncrement: 10 });
  assert.ok(r.grossVolume >= r.targetAirspace);
  assert.ok(geo(r).baseLength > 1040 || geo(r).baseWidth > 720);
});
test("Square vertical prism is the analytical special case", () => {
  const r = calculateLandfillSizing({ occupiedVolume: 400, height: 4, sideSlope: 0, aspectRatio: 1 });
  close(geo(r).baseLength, 10); close(geo(r).baseWidth, 10);
  close(r.grossVolume, 400);
});
test("Rectangular vertical prism uses the requested aspect ratio", () => {
  const r = calculateLandfillSizing({ occupiedVolume: 200, height: 2, sideSlope: 0, aspectRatio: 4 });
  close(geo(r).baseLength, 20); close(geo(r).baseWidth, 5);
});
test("Ratios below one exchange the longitudinal and transverse sides", () => {
  const a = calculateLandfillSizing({ ...base, aspectRatio: 2 });
  const b = calculateLandfillSizing({ ...base, aspectRatio: .5 });
  close(geo(a).baseLength, geo(b).baseWidth); close(geo(a).baseWidth, geo(b).baseLength);
  close(a.grossVolume, b.grossVolume); close(b.achievedAspectRatio!, .5);
});
test("A small demand can be governed by minimum square pyramid geometry", () => {
  const r = calculateLandfillSizing({ occupiedVolume: 100, height: 3, sideSlope: 2, aspectRatio: 1 });
  assert.equal(r.minimumGeometryGoverns, true);
  close(geo(r).baseLength, 12); close(geo(r).topArea, 0); close(r.grossVolume, 144);
});
test("A rectangular ridge minimum can exceed the demand", () => {
  const r = calculateLandfillSizing({ occupiedVolume: 1, height: 2, sideSlope: 2, aspectRatio: 1.5 });
  assert.equal(r.minimumGeometryGoverns, true);
  close(geo(r).baseLength, 12); close(geo(r).baseWidth, 8); close(r.grossVolume, 224/3);
});
test("Exact minimum geometry boundary is feasible", () => {
  const r = calculateLandfillSizing({ occupiedVolume: 144, height: 3, sideSlope: 2, aspectRatio: 1 });
  assert.equal(r.minimumGeometryGoverns, true); close(r.targetMargin, 0);
});
test("Zero demand requires no artificial site or reserve ratio", () => {
  const r = calculateLandfillSizing({ ...base, occupiedVolume: 0, maxSiteArea: 0 });
  assert.equal(r.geometry, null); assert.equal(r.continuousGeometry, null);
  assert.equal(r.grossVolume, 0); assert.equal(r.totalSiteArea, 0);
  assert.equal(r.actualReserveFraction, null); assert.equal(r.siteAreaAdequate, true);
});
test("Support land allowance does not consume airspace", () => {
  const a = calculateLandfillSizing({ ...base, supportAreaFraction: 0 });
  const b = calculateLandfillSizing({ ...base, supportAreaFraction: .25 });
  close(a.grossVolume, b.grossVolume); close(b.totalSiteArea, a.totalSiteArea * 1.25);
});
test("More reserve increases required continuous site area", () => {
  const a = calculateLandfillSizing({ ...base, reserveFraction: 0 });
  const b = calculateLandfillSizing({ ...base, reserveFraction: .4 });
  assert.ok(b.totalSiteArea > a.totalSiteArea); close(b.actualReserveFraction!, .4);
});
test("Site area limit is checked independently of volume adequacy", () => {
  const a = calculateLandfillSizing({ ...base, dimensionIncrement: 10, maxSiteArea: 883750 });
  const b = calculateLandfillSizing({ ...base, dimensionIncrement: 10, maxSiteArea: 883749 });
  assert.equal(a.siteAreaAdequate, true); assert.equal(b.siteAreaAdequate, false);
  assert.equal(b.targetAdequate, true);
});
test("Forward and inverse geometry agree across several designs", () => {
  for (const g of [
    { baseLength: 30, baseWidth: 25, height: 3, sideSlope: 2 },
    { baseLength: 250, baseWidth: 160, height: 25, sideSlope: 1.5 },
    { baseLength: 500, baseWidth: 600, height: 40, sideSlope: 4 },
    { baseLength: 12, baseWidth: 8, height: 3, sideSlope: .1 }
  ]) {
    const v = calculateLandfillGeometry(g).grossVolume;
    const r = calculateLandfillSizing({ occupiedVolume: v, height: g.height,
      sideSlope: g.sideSlope, aspectRatio: g.baseLength / g.baseWidth });
    close(geo(r).baseLength, g.baseLength); close(geo(r).baseWidth, g.baseWidth);
    assert.ok(r.grossVolume >= v);
  }
});
test("Height comparison respects the site limit and reports smallest eligible footprint", () => {
  const r = compareLandfillSizingHeights({ ...base, dimensionIncrement: 10, maxSiteArea: 900000 }, [10, 20, 30]);
  assert.equal(r.rows.length, 3); assert.equal(r.rows[0].siteAreaAdequate, false);
  close(r.rows[1].totalSiteArea, 883750); close(r.rows[2].totalSiteArea, 663375);
  assert.equal(r.smallestSite?.height, 30);
});
test("Height comparison reports no eligible case if all exceed the site limit", () => {
  const r = compareLandfillSizingHeights({ ...base, maxSiteArea: 1 }, [10, 20]);
  assert.equal(r.smallestSite, null);
});
test("Height comparison need not decrease monotonically at extreme heights", () => {
  const r = compareLandfillSizingHeights({ occupiedVolume: 144, sideSlope: 2, aspectRatio: 1 }, [3, 30]);
  assert.ok(r.rows[1].totalSiteArea > r.rows[0].totalSiteArea);
  assert.equal(r.smallestSite?.height, 3);
});
test("Invalid input values and height lists are rejected", () => {
  for (const patch of [{ occupiedVolume: -1 }, { height: 0 }, { sideSlope: -1 },
    { aspectRatio: 0 }, { reserveFraction: -1 }, { supportAreaFraction: -1 },
    { dimensionIncrement: -1 }, { maxSiteArea: -1 }, { height: Infinity }, { aspectRatio: NaN }]) {
    assert.throws(() => calculateLandfillSizing({ ...base, ...patch }), RangeError);
  }
  for (const h of [[], [20, 20], [0], [NaN], Array.from({ length: 201 }, (_, i) => i + 1)]) {
    assert.throws(() => compareLandfillSizingHeights(base, h), RangeError);
  }
});
test("Unrepresentable geometries and unsafe grid counts are rejected", () => {
  for (const patch of [{ occupiedVolume: Number.MAX_VALUE, reserveFraction: 1 },
    { sideSlope: Number.MAX_VALUE }, { aspectRatio: Number.MIN_VALUE },
    { dimensionIncrement: 1e-20 }]) {
    assert.throws(() => calculateLandfillSizing({ ...base, ...patch }), RangeError);
  }
});
