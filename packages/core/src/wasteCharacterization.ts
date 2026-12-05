
/**
 * Physical characterization of municipal solid waste.
 *
 * Mass unit: tonnes/day
 * All fractions range from 0 to 1.
 *
 * Moisture fraction is expressed on a wet-mass basis.
 */

export type WasteComponent = {
    name: string;
    fraction: number;
    moistureFraction: number;
  };
  
  export function characterizeWaste(
    totalWaste: number,
    components: WasteComponent[]
  ) {
    if (
      !Number.isFinite(totalWaste) ||
      totalWaste < 0
    ) {
      throw new RangeError("Invalid total waste");
    }
  
    if (components.length === 0) {
      throw new RangeError("At least one component is required");
    }
  
    for (const component of components) {
      if (!component.name.trim()) {
        throw new RangeError("Component name is required");
      }
  
      const values = [
        component.fraction,
        component.moistureFraction
      ];
  
      if (
        values.some(value =>
          !Number.isFinite(value) ||
          value < 0 ||
          value > 1
        )
      ) {
        throw new RangeError(
          "Component fractions must be between 0 and 1"
        );
      }
    }
  
    const names = components.map(component =>
      component.name.trim().toLowerCase()
    );
  
    if (new Set(names).size !== names.length) {
      throw new RangeError("Duplicate component names");
    }
  
    const compositionSum = components.reduce(
      (sum, component) => sum + component.fraction,
      0
    );
  
    if (Math.abs(compositionSum - 1) > 1e-9) {
      throw new RangeError(
        "Waste composition must add up to 100%"
      );
    }
  
    const rows = components.map(component => {
      const wetMass =
        totalWaste * component.fraction;
  
      const waterMass =
        wetMass * component.moistureFraction;
  
      const dryMass =
        wetMass - waterMass;
  
      return {
        ...component,
        wetMass,
        waterMass,
        dryMass
      };
    });
  
    const totalWater = rows.reduce(
      (sum, row) => sum + row.waterMass,
      0
    );
  
    const totalDry = rows.reduce(
      (sum, row) => sum + row.dryMass,
      0
    );
  
    const moistureFraction = components.reduce(
      (sum, component) =>
        sum +
        component.fraction *
        component.moistureFraction,
      0
    );
  
    const dryFraction = components.reduce(
      (sum, component) =>
        sum +
        component.fraction *
        (1 - component.moistureFraction),
      0
    );
  
    const massBalanceError =
      totalWaste - (totalWater + totalDry);
  
    return {
      totalWaste,
      compositionSum,
      components: rows,
      totalWater,
      totalDry,
      moistureFraction,
      dryFraction,
      massBalanceError
    };
  }
  