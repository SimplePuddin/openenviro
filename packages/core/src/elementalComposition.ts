
/**
 * Elemental characterization of dry municipal solid waste.
 *
 * Mass: tonnes/day
 * Element fractions: 0 to 1, on a dry-mass basis
 * Molar mass: kg/kmol
 * Element amount: kmol/day
 */

export const ELEMENTS = [
    "C", "H", "O", "N", "S", "P"
  ] as const;
  
  export type Element = typeof ELEMENTS[number];
  
  export type ElementFractions = Record<Element, number>;
  
  export const ATOMIC_MASSES: ElementFractions = {
    C: 12.011,
    H: 1.008,
    O: 15.999,
    N: 14.007,
    S: 32.06,
    P: 30.974
  };
  
  export type ChemicalComponent = {
    name: string;
    dryMass: number;
    fractions: ElementFractions;
  };
  
  function emptyElements(): ElementFractions {
    return {
      C: 0,
      H: 0,
      O: 0,
      N: 0,
      S: 0,
      P: 0
    };
  }
  
  function sumElements(values: ElementFractions) {
    return ELEMENTS.reduce(
      (sum, element) => sum + values[element],
      0
    );
  }
  
  export function analyzeElementalComposition(
    components: ChemicalComponent[],
    referenceElement: Element = "P"
  ) {
    if (components.length === 0) {
      throw new RangeError("At least one component is required");
    }
  
    if (!ELEMENTS.includes(referenceElement)) {
      throw new RangeError("Invalid reference element");
    }
  
    const names = new Set<string>();
    const elementMasses = emptyElements();
  
    let totalDryMass = 0;
    let uncharacterizedDryMass = 0;
  
    const rows = components.map(component => {
      const name = component.name.trim().toLowerCase();
  
      if (!name || names.has(name)) {
        throw new RangeError(
          "Component names must be unique and non-empty"
        );
      }
  
      names.add(name);
  
      if (
        !Number.isFinite(component.dryMass) ||
        component.dryMass < 0
      ) {
        throw new RangeError("Invalid dry mass");
      }
  
      for (const element of ELEMENTS) {
        const value = component.fractions[element];
  
        if (
          !Number.isFinite(value) ||
          value < 0 ||
          value > 1
        ) {
          throw new RangeError(
            "Element fractions must be between 0 and 1"
          );
        }
      }
  
      const fractionSum = sumElements(component.fractions);
  
      if (fractionSum > 1 + 1e-12) {
        throw new RangeError(
          "Element fractions cannot exceed 100%"
        );
      }
  
      const masses = emptyElements();
  
      for (const element of ELEMENTS) {
        masses[element] =
          component.dryMass *
          component.fractions[element];
  
        elementMasses[element] += masses[element];
      }
  
      const unknownMass = Math.max(
        0,
        component.dryMass - sumElements(masses)
      );
  
      totalDryMass += component.dryMass;
      uncharacterizedDryMass += unknownMass;
  
      return {
        name: component.name,
        dryMass: component.dryMass,
        elementMasses: masses,
        uncharacterizedDryMass: unknownMass
      };
    });
  
    const totalElementMass = sumElements(elementMasses);
    const kmol = emptyElements();
  
    for (const element of ELEMENTS) {
      kmol[element] =
        elementMasses[element] *
        1000 /
        ATOMIC_MASSES[element];
    }
  
    if (
      !Number.isFinite(totalDryMass) ||
      !Number.isFinite(totalElementMass) ||
      !ELEMENTS.every(element =>
        Number.isFinite(kmol[element])
      )
    ) {
      throw new RangeError("Result exceeds model limits");
    }
  
    const referenceAmount = kmol[referenceElement];
  
    const moleRatios =
      referenceAmount > 0 ? emptyElements() : null;
  
    if (moleRatios !== null) {
      for (const element of ELEMENTS) {
        moleRatios[element] =
          kmol[element] / referenceAmount;
      }
    }
  
    const carbonNitrogenRatio =
      elementMasses.N > 0
        ? elementMasses.C / elementMasses.N
        : null;
  
    const massBalanceError =
      totalDryMass -
      totalElementMass -
      uncharacterizedDryMass;
  
    return {
      components: rows,
      totalDryMass,
      totalElementMass,
      uncharacterizedDryMass,
      elementMasses,
      kmol,
      referenceElement,
      moleRatios,
      carbonNitrogenRatio,
      massBalanceError
    };
  }
  