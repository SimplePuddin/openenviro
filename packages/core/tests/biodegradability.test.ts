
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  analyzeBiodegradability
} from "../src/biodegradability.ts";

import {
  characterizeWaste
} from "../src/wasteCharacterization.ts";

const scenario = [
  {
    name: "Paper",
    dryMass: 130,
    biodegradableFraction: 0.6
  },
  {
    name: "Metal",
    dryMass: 28,
    biodegradableFraction: 0
  },
  {
    name: "Glass",
    dryMass: 44,
    biodegradableFraction: 0
  },
  {
    name: "Plastic",
    dryMass: 115,
    biodegradableFraction: 0
  },
  {
    name: "Food",
    dryMass: 140,
    biodegradableFraction: 0.8
  },
  {
    name: "Ash and others",
    dryMass: 105,
    biodegradableFraction: 0
  }
];

function close(
  actual: number,
  expected: number
) {
  assert.ok(
    Math.abs(actual - expected) < 0.000001,
    `Expected ${expected}, received ${actual}`
  );
}

test("Example biodegradable waste calculation", () => {
  const result = analyzeBiodegradability(scenario);

  close(result.totalDryMass, 562);
  close(result.biodegradableDryMass, 190);
  close(result.remainingDryMass, 372);
  close(result.massBalanceError, 0);

  assert.ok(
    result.biodegradableFraction !== null
  );

  assert.ok(
    result.remainingFraction !== null
  );

  close(
    result.biodegradableFraction,
    190 / 562
  );

  close(
    result.remainingFraction,
    372 / 562
  );
});

test("Individual component calculations", () => {
  const result = analyzeBiodegradability([
    {
      name: "Food",
      dryMass: 100,
      biodegradableFraction: 0.8
    }
  ]);

  close(
    result.components[0].biodegradableDryMass,
    80
  );

  close(
    result.components[0].remainingDryMass,
    20
  );
});

test("Fraction boundary values", () => {
  const result = analyzeBiodegradability([
    {
      name: "Non-biodegradable",
      dryMass: 50,
      biodegradableFraction: 0
    },
    {
      name: "Biodegradable",
      dryMass: 50,
      biodegradableFraction: 1
    }
  ]);

  close(result.biodegradableDryMass, 50);
  close(result.remainingDryMass, 50);
});

test("Zero dry mass returns undefined fractions", () => {
  const result = analyzeBiodegradability([
    {
      name: "Food",
      dryMass: 0,
      biodegradableFraction: 0.8
    }
  ]);

  assert.equal(result.totalDryMass, 0);
  assert.equal(result.biodegradableDryMass, 0);
  assert.equal(result.remainingDryMass, 0);

  assert.equal(
    result.biodegradableFraction,
    null
  );

  assert.equal(
    result.remainingFraction,
    null
  );
});

test("Invalid biodegradable fractions are rejected", () => {
  for (const fraction of [-0.1, 1.1, NaN, Infinity]) {
    assert.throws(
      () => analyzeBiodegradability([
        {
          name: "Food",
          dryMass: 100,
          biodegradableFraction: fraction
        }
      ]),
      RangeError
    );
  }
});

test("Invalid dry masses are rejected", () => {
  for (const mass of [-1, NaN, Infinity]) {
    assert.throws(
      () => analyzeBiodegradability([
        {
          name: "Food",
          dryMass: mass,
          biodegradableFraction: 0.8
        }
      ]),
      RangeError
    );
  }
});

test("Empty and duplicate components are rejected", () => {
  assert.throws(
    () => analyzeBiodegradability([]),
    RangeError
  );

  assert.throws(
    () => analyzeBiodegradability([
      {
        name: "",
        dryMass: 100,
        biodegradableFraction: 0.5
      }
    ]),
    RangeError
  );

  assert.throws(
    () => analyzeBiodegradability([
      scenario[0],
      {
        ...scenario[0],
        name: "paper"
      }
    ]),
    RangeError
  );
});

test("Mass is conserved across multiple fractions", () => {
  for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
    const result = analyzeBiodegradability(
      scenario.map(component => ({
        ...component,
        biodegradableFraction: fraction
      }))
    );

    close(
      result.biodegradableDryMass +
      result.remainingDryMass,
      result.totalDryMass
    );

    close(result.massBalanceError, 0);
  }
});

test("Physical and biological models work together", () => {
  const physical = characterizeWaste(1000, [
    {
      name: "Paper",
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
      moistureFraction: 0.25
    }
  ]);

  const biological = analyzeBiodegradability(
    physical.components.map(component => ({
      name: component.name,
      dryMass: component.dryMass,
      biodegradableFraction:
        component.name === "Paper" ? 0.6 :
        component.name === "Food" ? 0.8 : 0
    }))
  );

  close(
    biological.totalDryMass,
    physical.totalDry
  );

  close(biological.biodegradableDryMass, 190);

  close(
    physical.totalWater +
    biological.biodegradableDryMass +
    biological.remainingDryMass,
    1000
  );
});

test("Results scale with waste mass", () => {
  const result = analyzeBiodegradability(
    scenario.map(component => ({
      ...component,
      dryMass: component.dryMass * 2
    }))
  );

  close(result.totalDryMass, 1124);
  close(result.biodegradableDryMass, 380);
  close(result.remainingDryMass, 744);
});

test("Numerical overflow is rejected", () => {
  assert.throws(
    () => analyzeBiodegradability([
      {
        name: "First",
        dryMass: Number.MAX_VALUE,
        biodegradableFraction: 0.5
      },
      {
        name: "Second",
        dryMass: Number.MAX_VALUE,
        biodegradableFraction: 0.5
      }
    ]),
    RangeError
  );
});
