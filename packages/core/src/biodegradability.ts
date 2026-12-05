
/**
 * Estimates biodegradable dry matter
 * using user-defined component fractions.
 *
 * Mass unit: tonnes/day
 * Biodegradable fractions: 0 to 1
 *
 * This is a scenario-based mass allocation model,
 * not a kinetic model or methane yield calculation.
 */

export type BiodegradableComponent = {
    name: string;
    dryMass: number;
    biodegradableFraction: number;
  };
  
  export function analyzeBiodegradability(
    components: BiodegradableComponent[]
  ) {
    if (components.length === 0) {
      throw new RangeError(
        "At least one component is required"
      );
    }
  
    const names = new Set<string>();
  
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
  
      if (
        !Number.isFinite(
          component.biodegradableFraction
        ) ||
        component.biodegradableFraction < 0 ||
        component.biodegradableFraction > 1
      ) {
        throw new RangeError(
          "Biodegradable fraction must be between 0 and 1"
        );
      }
  
      const biodegradableDryMass =
        component.dryMass *
        component.biodegradableFraction;
  
      const remainingDryMass =
        component.dryMass -
        biodegradableDryMass;
  
      return {
        ...component,
        biodegradableDryMass,
        remainingDryMass
      };
    });
  
    const totalDryMass = rows.reduce(
      (sum, row) => sum + row.dryMass,
      0
    );
  
    const biodegradableDryMass = rows.reduce(
      (sum, row) =>
        sum + row.biodegradableDryMass,
      0
    );
  
    const remainingDryMass = rows.reduce(
      (sum, row) =>
        sum + row.remainingDryMass,
      0
    );
  
    if (
      ![
        totalDryMass,
        biodegradableDryMass,
        remainingDryMass
      ].every(Number.isFinite)
    ) {
      throw new RangeError(
        "Result exceeds model limits"
      );
    }
  
    const biodegradableFraction =
      totalDryMass > 0
        ? biodegradableDryMass / totalDryMass
        : null;
  
    const remainingFraction =
      totalDryMass > 0
        ? remainingDryMass / totalDryMass
        : null;
  
    const massBalanceError =
      totalDryMass -
      biodegradableDryMass -
      remainingDryMass;
  
    return {
      components: rows,
      totalDryMass,
      biodegradableDryMass,
      remainingDryMass,
      biodegradableFraction,
      remainingFraction,
      massBalanceError
    };
  }
  