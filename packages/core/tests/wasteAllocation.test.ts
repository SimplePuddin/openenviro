
import { test } from "node:test";
import assert from "node:assert/strict";
import { allocateWaste } from "../src/wasteAllocation.ts";

function close(actual: number, expected: number) {
  assert.ok(
    Math.abs(actual - expected) < 0.000001,
    `Expected ${expected}, received ${actual}`
  );
}

test("Sakarya 2060 waste allocation", () => {
  const result = allocateWaste(2189.6358, 0.3, 0.5);

  close(result.recycled, 656.89074);
  close(result.residual, 1532.74506);
  close(result.compost, 766.37253);
  close(result.landfill, 766.37253);
  close(result.massBalanceError, 0);
});

test("Known 30-35-35 allocation", () => {
  const result = allocateWaste(1000, 0.3, 0.5);

  close(result.recycled, 300);
  close(result.compost, 350);
  close(result.landfill, 350);
});

test("Zero waste produces zero flows", () => {
  const result = allocateWaste(0, 0.3, 0.5);

  assert.equal(result.recycled, 0);
  assert.equal(result.compost, 0);
  assert.equal(result.landfill, 0);
});

test("Complete recycling leaves no residual waste", () => {
  const result = allocateWaste(1000, 1, 0.5);

  assert.equal(result.recycled, 1000);
  assert.equal(result.residual, 0);
  assert.equal(result.compost, 0);
  assert.equal(result.landfill, 0);
});

test("Composting fraction boundaries", () => {
  const noCompost = allocateWaste(1000, 0.3, 0);
  const fullCompost = allocateWaste(1000, 0.3, 1);

  close(noCompost.landfill, 700);
  close(noCompost.compost, 0);

  close(fullCompost.landfill, 0);
  close(fullCompost.compost, 700);
});

test("Invalid fractions are rejected", () => {
  assert.throws(
    () => allocateWaste(1000, -0.1, 0.5),
    RangeError
  );

  assert.throws(
    () => allocateWaste(1000, 0.3, 1.1),
    RangeError
  );

  assert.throws(
    () => allocateWaste(1000, NaN, 0.5),
    RangeError
  );
});

test("Invalid waste mass is rejected", () => {
  assert.throws(
    () => allocateWaste(-100, 0.3, 0.5),
    RangeError
  );

  assert.throws(
    () => allocateWaste(Infinity, 0.3, 0.5),
    RangeError
  );
});

test("Mass is conserved across multiple scenarios", () => {
  for (const recycling of [0, 0.25, 0.5, 0.75, 1]) {
    for (const compost of [0, 0.25, 0.5, 0.75, 1]) {
      const result = allocateWaste(
        1234.567,
        recycling,
        compost
      );

      close(
        result.recycled +
        result.compost +
        result.landfill,
        result.totalWaste
      );

      assert.ok(result.recycled >= 0);
      assert.ok(result.compost >= 0);
      assert.ok(result.landfill >= 0);
    }
  }
});
