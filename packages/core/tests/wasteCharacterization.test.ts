
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  characterizeWaste
} from "../src/wasteCharacterization.ts";

const sakarya = [
  {
    name: "Paper and cardboard",
    fraction: 0.145,
    moistureFraction: 1.5 / 14.5
  },
  {
    name: "Metal",
    fraction: 0.03,
    moistureFraction: 0.2 / 3
  },
  {
    name: "Glass",
    fraction: 0.045,
    moistureFraction: 0.1 / 4.5
  },
  {
    name: "Plastic",
    fraction: 0.12,
    moistureFraction: 0.5 / 12
  },
  {
    name: "Food",
    fraction: 0.52,
    moistureFraction: 38 / 52
  },
  {
    name: "Ash and others",
    fraction: 0.14,
    moistureFraction: 3.5 / 14
  }
];

function close(actual: number, expected: number) {
  assert.ok(
    Math.abs(actual - expected) < 0.000001,
    `Expected ${expected}, received ${actual}`
  );
}

test("Sakarya reference composition", () => {
  const result = characterizeWaste(100, sakarya);

  close(result.totalWater, 43.8);
  close(result.totalDry, 56.2);
  close(result.moistureFraction, 0.438);
  close(result.dryFraction, 0.562);
  close(result.massBalanceError, 0);
});

test("Food waste component mass balance", () => {
  const result = characterizeWaste(1000, sakarya);

  const food = result.components.find(
    component => component.name === "Food"
  );

  assert.ok(food);

  close(food.wetMass, 520);
  close(food.waterMass, 380);
  close(food.dryMass, 140);
});

test("Mass scales with total waste", () => {
  const result = characterizeWaste(1000, sakarya);

  close(result.totalWater, 438);
  close(result.totalDry, 562);
  close(result.massBalanceError, 0);
});

test("Zero waste produces zero masses", () => {
  const result = characterizeWaste(0, sakarya);

  assert.equal(result.totalWater, 0);
  assert.equal(result.totalDry, 0);

  close(result.moistureFraction, 0.438);
});

test("Completely dry and wet components", () => {
  const result = characterizeWaste(1000, [
    {
      name: "Dry material",
      fraction: 0.6,
      moistureFraction: 0
    },
    {
      name: "Water",
      fraction: 0.4,
      moistureFraction: 1
    }
  ]);

  close(result.totalWater, 400);
  close(result.totalDry, 600);
  close(result.massBalanceError, 0);
});

test("Invalid composition sum is rejected", () => {
  assert.throws(
    () => characterizeWaste(1000, [
      {
        name: "Food",
        fraction: 0.8,
        moistureFraction: 0.7
      }
    ]),
    RangeError
  );
});

test("Invalid moisture fraction is rejected", () => {
  for (const moisture of [-0.1, 1.1, NaN, Infinity]) {
    assert.throws(
      () => characterizeWaste(1000, [
        {
          name: "Food",
          fraction: 1,
          moistureFraction: moisture
        }
      ]),
      RangeError
    );
  }
});

test("Invalid waste mass is rejected", () => {
  for (const mass of [-100, NaN, Infinity]) {
    assert.throws(
      () => characterizeWaste(mass, sakarya),
      RangeError
    );
  }
});

test("Empty composition is rejected", () => {
  assert.throws(
    () => characterizeWaste(1000, []),
    RangeError
  );
});

test("Duplicate components are rejected", () => {
  assert.throws(
    () => characterizeWaste(1000, [
      {
        name: "Food",
        fraction: 0.5,
        moistureFraction: 0.7
      },
      {
        name: "food",
        fraction: 0.5,
        moistureFraction: 0.6
      }
    ]),
    RangeError
  );
});

test("Mass is conserved for different waste loads", () => {
  for (const mass of [0, 1, 100, 1000, 2189.6358, 10000]) {
    const result = characterizeWaste(mass, sakarya);

    close(
      result.totalWater + result.totalDry,
      mass
    );
  }
});
