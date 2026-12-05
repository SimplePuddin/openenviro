
/**
 * Calculates municipal solid waste generation.
 *
 * @param population Population in persons
 * @param wasteRate Waste generation in kg/person/day
 * @returns Total waste in tonnes/day
 */
export function dailyWaste(
    population: number,
    wasteRate: number
  ): number {
    if (
      !Number.isFinite(population) ||
      !Number.isFinite(wasteRate) ||
      population < 0 ||
      wasteRate < 0
    ) {
      throw new RangeError("Invalid input values");
    }
  
    return (population * wasteRate) / 1000;
  }
  