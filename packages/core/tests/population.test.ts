
import { test } from "node:test";
import assert from "node:assert/strict";
import { projectPopulation } from "../src/population.ts";

test("Sakarya 2060 reference projection", () => {
  const result = projectPopulation(
    2008, 851292, 2025, 1123693, 2060
  );

  assert.equal(Math.round(result.arithmetic), 1684519);
  assert.equal(Math.round(result.geometric), 1990115);
});

test("Known arithmetic and geometric growth", () => {
  const result = projectPopulation(
    2000, 1000, 2010, 2000, 2020
  );

  assert.equal(result.arithmetic, 3000);
  assert.ok(Math.abs(result.geometric - 4000) < 0.000001);
});

test("Target year equals base year", () => {
  const result = projectPopulation(
    2000, 1000, 2020, 1500, 2020
  );

  assert.equal(result.arithmetic, 1500);
  assert.equal(result.geometric, 1500);
});

test("Constant population remains constant", () => {
  const result = projectPopulation(
    2000, 1000, 2020, 1000, 2060
  );

  assert.equal(result.arithmetic, 1000);
  assert.equal(result.geometric, 1000);
});

test("Declining population", () => {
  const result = projectPopulation(
    2000, 2000, 2010, 1000, 2015
  );

  assert.equal(result.arithmetic, 500);
  assert.ok(Math.abs(result.geometric - 707.106781) < 0.000001);
});

test("Invalid historical year range is rejected", () => {
  assert.throws(
    () => projectPopulation(2025, 1000, 2000, 2000, 2060),
    RangeError
  );
});

test("Invalid population is rejected", () => {
  assert.throws(
    () => projectPopulation(2000, 0, 2025, 2000, 2060),
    RangeError
  );
});

test("Target year before base year is rejected", () => {
  assert.throws(
    () => projectPopulation(2000, 1000, 2025, 2000, 2020),
    RangeError
  );
});

test("Negative arithmetic projection is rejected", () => {
  assert.throws(
    () => projectPopulation(2000, 2000, 2010, 1000, 2030),
    RangeError
  );
});
