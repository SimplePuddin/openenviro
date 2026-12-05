import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateCompostMix, sakaryaCompostFeed, sakaryaWoodChips } from "../src/compostMix.ts";
import type { CompostMaterial } from "../src/compostMix.ts";

const close = (actual: number | null, expected: number, tolerance = 1e-8) => {
  assert.ok(actual !== null && Math.abs(actual - expected) <= tolerance,
    `Expected ${expected}, received ${actual}`);
};
const material: CompostMaterial = {
  name: "Food", wetMass: 100, moistureFraction: 0.6,
  carbonFraction: 0.5, nitrogenFraction: 0.025
};

test("Single material uses wet moisture and dry elemental bases", () => {
  const r = calculateCompostMix([material]);
  close(r.totalWetMass, 100);
  close(r.totalWaterMass, 60);
  close(r.totalDryMass, 40);
  close(r.totalCarbonMass, 20);
  close(r.totalNitrogenMass, 1);
  close(r.moistureFraction, 0.6);
  close(r.carbonNitrogenRatio, 20);
});

test("Mixture moisture and C/N use conserved masses, not mean ratios", () => {
  const r = calculateCompostMix([material, {
    name: "Wood", wetMass: 50, moistureFraction: 0.2,
    carbonFraction: 0.5, nitrogenFraction: 0.005
  }]);
  close(r.totalWetMass, 150);
  close(r.totalWaterMass, 70);
  close(r.totalDryMass, 80);
  close(r.moistureFraction, 70 / 150);
  close(r.carbonNitrogenRatio, 40 / 1.2);
});

test("Sakarya residual feed reproduces report Tables 5.2 and 5.3", () => {
  const r = calculateCompostMix(sakaryaCompostFeed(100));
  close(r.totalWetMass, 100);
  close(r.totalWaterMass, 59.87684729064039);
  close(r.totalDryMass, 40.12315270935961);
  close(r.totalCarbonMass, 19.32857142857143);
  close(r.totalNitrogenMass, 0.8353694581280791);
  close(r.carbonNitrogenRatio, 23.13775209340724);
});

test("Sakarya wood-chip conditioned mix matches reference report", () => {
  const r = calculateCompostMix([
    ...sakaryaCompostFeed(100), sakaryaWoodChips(13.93384940182967)
  ]);
  close(r.totalWetMass, 113.93384940182967);
  close(r.moistureFraction, 0.55);
  close(r.carbonNitrogenRatio, 28.969837701232407);
  close(r.massBalanceError, 0);
});

test("Sakarya 2060 feed and wood-chip loads remain distinct", () => {
  const r = calculateCompostMix([
    ...sakaryaCompostFeed(766.3723861496301),
    sakaryaWoodChips(106.78517414329801)
  ]);
  close(r.totalWetMass, 873.1575602929281);
  close(r.moistureFraction, 0.55);
  close(r.carbonNitrogenRatio, 28.969837701232407);
});

test("Masses scale with the feed and ratios stay constant", () => {
  const a = calculateCompostMix(sakaryaCompostFeed(100));
  const b = calculateCompostMix(sakaryaCompostFeed(200));
  close(b.totalWaterMass, 2 * a.totalWaterMass);
  close(b.totalDryMass, 2 * a.totalDryMass);
  close(b.totalCarbonMass, 2 * a.totalCarbonMass);
  close(b.carbonNitrogenRatio, a.carbonNitrogenRatio!);
});

test("Zero mass has undefined moisture and C/N", () => {
  const r = calculateCompostMix(sakaryaCompostFeed(0));
  assert.equal(r.totalWetMass, 0);
  assert.equal(r.moistureFraction, null);
  assert.equal(r.carbonNitrogenRatio, null);
  assert.equal(r.massBalanceError, 0);
});

test("Pure water adds moisture but no dry elements", () => {
  const r = calculateCompostMix([material, {
    name: "Water", wetMass: 20, moistureFraction: 1,
    carbonFraction: 0, nitrogenFraction: 0
  }]);
  close(r.totalWaterMass, 80);
  close(r.totalDryMass, 40);
  close(r.carbonNitrogenRatio, 20);
});

test("Zero nitrogen has no defined C/N ratio", () => {
  const r = calculateCompostMix([{ ...material, nitrogenFraction: 0 }]);
  assert.equal(r.carbonNitrogenRatio, null);
});

test("Mass balance holds across wet and dry mixtures", () => {
  for (const moistureFraction of [0, 0.25, 0.5, 0.75, 1]) {
    const r = calculateCompostMix([{ ...material, moistureFraction }, sakaryaWoodChips(75)]);
    close(r.totalWetMass, r.totalWaterMass + r.totalDryMass);
    assert.ok(r.totalCarbonMass + r.totalNitrogenMass <= r.totalDryMass + 1e-10);
  }
});

test("Invalid masses and fractions are rejected", () => {
  for (const patch of [
    { wetMass: -1 }, { wetMass: Infinity }, { wetMass: NaN },
    { moistureFraction: -0.1 }, { moistureFraction: 1.1 },
    { carbonFraction: NaN }, { nitrogenFraction: -0.1 },
    { carbonFraction: 0.8, nitrogenFraction: 0.3 }
  ]) {
    assert.throws(() => calculateCompostMix([{ ...material, ...patch }]), RangeError);
  }
  assert.throws(() => sakaryaCompostFeed(-1), RangeError);
  assert.throws(() => sakaryaWoodChips(Infinity), RangeError);
});

test("Empty and duplicate material names are rejected", () => {
  assert.throws(() => calculateCompostMix([]), RangeError);
  assert.throws(() => calculateCompostMix([{ ...material, name: " " }]), RangeError);
  assert.throws(() => calculateCompostMix([material, { ...material, name: " food " }]), RangeError);
});

test("Numerical overflow is rejected", () => {
  assert.throws(() => calculateCompostMix([
    { ...material, wetMass: Number.MAX_VALUE },
    { ...material, name: "Other", wetMass: Number.MAX_VALUE }
  ]), RangeError);
  assert.throws(() => calculateCompostMix([
    { ...material, wetMass: 1, moistureFraction: 0, nitrogenFraction: Number.MIN_VALUE }
  ]), RangeError);
});
