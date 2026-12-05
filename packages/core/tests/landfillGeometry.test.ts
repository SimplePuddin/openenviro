import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calculateLandfillGeometry, landfillSectionAtHeight,
  landfillVolumeBelowHeight, landfillVolumeBetweenHeights,
  calculateLandfillLifts
} from "../src/landfillGeometry.ts";

const sakarya = { baseLength: 1040, baseWidth: 720, height: 20, sideSlope: 3, supportAreaFraction: 0.25 };
function close(actual: number, expected: number, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `Expected ${expected}, received ${actual}`);
}

test("Sakarya gross airspace and site area", () => {
  const r = calculateLandfillGeometry(sakarya);
  close(r.grossVolume, 12960000);
  close(r.baseArea, 748800);
  close(r.topArea, 552000);
  close(r.supportArea, 187200);
  close(r.totalSiteArea, 936000);
});
test("Sakarya top dimensions and midpoint area", () => {
  const r = calculateLandfillGeometry(sakarya);
  assert.equal(r.setback, 60);
  assert.equal(r.topLength, 920);
  assert.equal(r.topWidth, 600);
  close(r.midArea, 980 * 660);
});
test("Non-similar rectangles agree with expanded analytic integral", () => {
  const { baseLength: l, baseWidth: w, height: h, sideSlope: s } = sakarya;
  close(calculateLandfillGeometry(sakarya).grossVolume, l*w*h-s*(l+w)*h*h+4*s*s*h*h*h/3);
});
test("Horizontal section at arbitrary elevation", () => {
  const r = landfillSectionAtHeight(sakarya, 5);
  close(r.length, 1010); close(r.width, 690); close(r.area, 696900);
});
test("Base and top sections are exact", () => {
  close(landfillSectionAtHeight(sakarya, 0).area, 748800);
  close(landfillSectionAtHeight(sakarya, 20).area, 552000);
});
test("Cumulative volume at intermediate elevation", () => {
  close(landfillVolumeBelowHeight(sakarya, 10), 6972000);
  assert.equal(landfillVolumeBelowHeight(sakarya, 0), 0);
  close(landfillVolumeBelowHeight(sakarya, 20), 12960000);
});
test("Volume of adjacent intervals sums to the whole mound", () => {
  close(landfillVolumeBetweenHeights(sakarya, 0, 7) + landfillVolumeBetweenHeights(sakarya, 7, 20), 12960000);
  assert.equal(landfillVolumeBetweenHeights(sakarya, 5, 5), 0);
});
test("Vertical wall limit is a rectangular prism", () => {
  const r = calculateLandfillGeometry({ baseLength: 10, baseWidth: 8, height: 4, sideSlope: 0 });
  close(r.grossVolume, 320); close(r.topArea, 80); close(r.slopeAngleDegrees, 90);
  close(r.lateralArea, 144); close(r.exposedSurfaceArea, 224);
});
test("Square pyramid boundary has zero plateau", () => {
  const r = calculateLandfillGeometry({ baseLength: 12, baseWidth: 12, height: 3, sideSlope: 2 });
  assert.equal(r.topArea, 0); close(r.grossVolume, 144);
});
test("Rectangular ridge boundary is geometrically valid", () => {
  const r = calculateLandfillGeometry({ baseLength: 12, baseWidth: 8, height: 2, sideSlope: 2 });
  assert.equal(r.topWidth, 0); assert.equal(r.topLength, 4);
  close(r.grossVolume, 224/3);
});
test("Decimal setback boundary is tolerated", () => {
  const r = calculateLandfillGeometry({ baseLength: 1, baseWidth: 0.6, height: 3, sideSlope: 0.1 });
  assert.equal(r.topWidth, 0); close(r.topLength, 0.4);
});
test("Longitudinal and transverse dimensions are interchangeable", () => {
  close(calculateLandfillGeometry({ ...sakarya, baseLength: 720, baseWidth: 1040 }).grossVolume, 12960000);
});
test("Uniform length scale changes area quadratically and volume cubically", () => {
  const original = calculateLandfillGeometry(sakarya);
  const r = calculateLandfillGeometry({ ...sakarya, baseLength: 2080, baseWidth: 1440, height: 40 });
  close(r.grossVolume, 8*original.grossVolume); close(r.totalSiteArea, 4*original.totalSiteArea);
});
test("Support allowance changes land area but not airspace", () => {
  const r = calculateLandfillGeometry({ ...sakarya, supportAreaFraction: 0 });
  close(r.totalSiteArea, 748800); close(r.grossVolume, 12960000);
});
test("Slant length and slope angle use H over V convention", () => {
  const r = calculateLandfillGeometry(sakarya);
  close(r.slantHeight, Math.sqrt(4000));
  close(r.slopeAngleDegrees, 18.43494882292201);
  close(r.lateralArea, (1040+920+720+600)*Math.sqrt(4000));
  close(r.exposedSurfaceArea, r.lateralArea+r.topArea);
});
test("Ten two-metre lifts conserve Sakarya airspace", () => {
  const r = calculateLandfillLifts(sakarya, 2);
  assert.equal(r.count, 10);
  close(r.rows.reduce((sum, row) => sum+row.volume, 0), 12960000);
  close(r.rows[9].cumulativeVolume, 12960000);
  assert.ok(r.rows.every((row, i) => i===0 || row.volume < r.rows[i-1].volume));
});
test("Final lift may be shorter than nominal", () => {
  const r = calculateLandfillLifts(sakarya, 3);
  assert.equal(r.count, 7); close(r.rows[6].thickness, 2);
  close(r.rows[6].upperElevation, 20); close(r.rows.reduce((s,x)=>s+x.volume,0), r.grossVolume);
});
test("Nominal lift exceeding mound height yields one lift", () => {
  const r = calculateLandfillLifts(sakarya, 30);
  assert.equal(r.count, 1); close(r.rows[0].thickness, 20); close(r.rows[0].volume,12960000);
});
test("Machine-scale lift quotient does not create a phantom lift", () => {
  const r = calculateLandfillLifts({ baseLength: 2, baseWidth: 2, height: 0.3, sideSlope: 1 }, 0.1);
  assert.equal(r.count, 3); close(r.rows[2].upperElevation, 0.3);
});
test("Meaningful extra lift is not rounded away", () => {
  const r = calculateLandfillLifts({ ...sakarya, height: 20.0000001 }, 2);
  assert.equal(r.count, 11); assert.ok(r.rows[10].volume > 0);
});
test("Invalid dimensions, slopes, and support areas are rejected", () => {
  for (const patch of [{baseLength:0},{baseWidth:-1},{height:0},{height:121},{sideSlope:-1},{sideSlope:Infinity},{supportAreaFraction:-0.1},{baseLength:NaN}]) {
    assert.throws(() => calculateLandfillGeometry({...sakarya,...patch}), RangeError);
  }
  assert.throws(() => calculateLandfillGeometry({...sakarya, baseWidth:120-1e-8}), RangeError);
});
test("Invalid elevations and lift sizes are rejected", () => {
  for (const z of [-1, 21, NaN, Infinity]) assert.throws(() => landfillSectionAtHeight(sakarya,z), RangeError);
  assert.throws(() => landfillVolumeBetweenHeights(sakarya,10,9),RangeError);
  for (const h of [0,-1,Infinity,0.000001]) assert.throws(() => calculateLandfillLifts(sakarya,h),RangeError);
});
test("Overflow and underflow geometry are rejected", () => {
  for (const patch of [{baseLength:1e200,baseWidth:1e200},{baseLength:1e-200,baseWidth:1e-200,height:1,sideSlope:0},{supportAreaFraction:Number.MAX_VALUE}]) {
    assert.throws(() => calculateLandfillGeometry({...sakarya,...patch}),RangeError);
  }
});
