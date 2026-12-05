
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  analyzeElementalComposition
} from "../src/elementalComposition.ts";

import {
  characterizeWaste
} from "../src/wasteCharacterization.ts";

function fractions(
  C = 0,
  H = 0,
  O = 0,
  N = 0,
  S = 0,
  P = 0
) {
  return { C, H, O, N, S, P };
}

const sakarya = [
  {
    name: "Paper",
    dryMass: 13,
    fractions: fractions(
      0.435, 0.06, 0.44, 0.003, 0.002, 0.001
    )
  },
  {
    name: "Metal",
    dryMass: 2.8,
    fractions: fractions()
  },
  {
    name: "Glass",
    dryMass: 4.4,
    fractions: fractions()
  },
  {
    name: "Plastic",
    dryMass: 11.5,
    fractions: fractions(
      0.60, 0.072, 0.228
    )
  },
  {
    name: "Food",
    dryMass: 14,
    fractions: fractions(
      0.48, 0.064, 0.376, 0.026, 0.004, 0.004
    )
  },
  {
    name: "Ash and others",
    dryMass: 10.5,
    fractions: fractions(
      0.50, 0.06, 0.35, 0.02, 0.002, 0.001
    )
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

test("Sakarya elemental reference calculation", () => {
  const result = analyzeElementalComposition(sakarya);

  close(result.totalDryMass, 56.2);

  close(result.elementMasses.C, 24.525);
  close(result.elementMasses.H, 3.134);
  close(result.elementMasses.O, 17.281);
  close(result.elementMasses.N, 0.613);
  close(result.elementMasses.S, 0.103);
  close(result.elementMasses.P, 0.0795);

  close(result.totalElementMass, 45.7355);
  close(result.uncharacterizedDryMass, 10.4645);
  close(result.massBalanceError, 0);

  assert.ok(result.carbonNitrogenRatio !== null);

  close(
    result.carbonNitrogenRatio,
    24.525 / 0.613
  );

  assert.ok(result.moleRatios !== null);
  close(result.moleRatios.P, 1);
});

test("Element masses use the dry-mass basis", () => {
  const result = analyzeElementalComposition([
    {
      name: "Material",
      dryMass: 10,
      fractions: fractions(0.5)
    }
  ]);

  close(result.elementMasses.C, 5);
  close(result.uncharacterizedDryMass, 5);
});

test("Tonnes are correctly converted into kmol", () => {
  const result = analyzeElementalComposition([
    {
      name: "Carbon",
      dryMass: 12.011,
      fractions: fractions(1)
    },
    {
      name: "Hydrogen",
      dryMass: 1.008,
      fractions: fractions(0, 1)
    }
  ], "C");

  close(result.kmol.C, 1000);
  close(result.kmol.H, 1000);

  assert.ok(result.moleRatios !== null);
  close(result.moleRatios.C, 1);
  close(result.moleRatios.H, 1);
});

test("Missing denominator returns null ratios", () => {
  const result = analyzeElementalComposition([
    {
      name: "Carbon",
      dryMass: 1,
      fractions: fractions(1)
    }
  ]);

  assert.equal(result.carbonNitrogenRatio, null);
  assert.equal(result.moleRatios, null);
});

test("Zero dry mass produces zero elemental mass", () => {
  const result = analyzeElementalComposition([
    {
      name: "Food",
      dryMass: 0,
      fractions: fractions(
        0.48, 0.064, 0.376, 0.026
      )
    }
  ]);

  assert.equal(result.totalElementMass, 0);
  assert.equal(result.totalDryMass, 0);
  assert.equal(result.uncharacterizedDryMass, 0);
  assert.equal(result.massBalanceError, 0);
});

test("Invalid dry masses are rejected", () => {
  for (const mass of [-1, NaN, Infinity]) {
    assert.throws(
      () => analyzeElementalComposition([
        {
          name: "Food",
          dryMass: mass,
          fractions: fractions(0.48)
        }
      ]),
      RangeError
    );
  }
});

test("Invalid elemental fractions are rejected", () => {
  for (const value of [-0.1, 1.1, NaN, Infinity]) {
    assert.throws(
      () => analyzeElementalComposition([
        {
          name: "Food",
          dryMass: 10,
          fractions: fractions(value)
        }
      ]),
      RangeError
    );
  }
});

test("Element fractions exceeding 100% are rejected", () => {
  assert.throws(
    () => analyzeElementalComposition([
      {
        name: "Invalid material",
        dryMass: 10,
        fractions: fractions(0.6, 0.5)
      }
    ]),
    RangeError
  );
});

test("Empty and duplicate components are rejected", () => {
  assert.throws(
    () => analyzeElementalComposition([]),
    RangeError
  );

  assert.throws(
    () => analyzeElementalComposition([
      {
        name: "",
        dryMass: 10,
        fractions: fractions()
      }
    ]),
    RangeError
  );

  assert.throws(
    () => analyzeElementalComposition([
      sakarya[0],
      { ...sakarya[0], name: "paper" }
    ]),
    RangeError
  );
});

test("Physical and chemical models work together", () => {
  const physical = characterizeWaste(100, [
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

  const chemical = analyzeElementalComposition(
    physical.components.map((component, index) => ({
      name: component.name,
      dryMass: component.dryMass,
      fractions: sakarya[index].fractions
    }))
  );

  close(chemical.totalDryMass, physical.totalDry);
  close(chemical.elementMasses.C, 24.525);

  close(
    physical.totalWater +
    chemical.totalElementMass +
    chemical.uncharacterizedDryMass,
    100
  );
});
