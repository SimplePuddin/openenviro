
import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyWaste } from "../src/waste.ts";

test("Sakarya 2060 reference calculation", () => {
  const result = dailyWaste(1990578, 1.1);
  assert.ok(Math.abs(result - 2189.6358) < 0.000001);
});

test("One million inhabitants", () => {
  assert.equal(dailyWaste(1000000, 1.1), 1100);
});

test("Zero population produces zero waste", () => {
  assert.equal(dailyWaste(0, 1.1), 0);
});

test("Zero waste generation rate", () => {
  assert.equal(dailyWaste(1000000, 0), 0);
});

test("Negative population is rejected", () => {
  assert.throws(() => dailyWaste(-100, 1.1), RangeError);
});

test("Negative waste rate is rejected", () => {
  assert.throws(() => dailyWaste(1000000, -1), RangeError);
});

test("Non-finite inputs are rejected", () => {
  assert.throws(() => dailyWaste(NaN, 1.1), RangeError);
  assert.throws(() => dailyWaste(1000, Infinity), RangeError);
});
