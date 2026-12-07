
/**
 * Population projection using arithmetic
 * and geometric growth models.
 *
 * Population unit: persons
 * Time unit: years
 */
export function projectPopulation(
    firstYear: number,
    firstPopulation: number,
    baseYear: number,
    basePopulation: number,
    targetYear: number
  ) {
    const values = [
      firstYear,
      firstPopulation,
      baseYear,
      basePopulation,
      targetYear
    ];
  
    if (
      !values.every(Number.isSafeInteger) ||
      [firstYear, baseYear, targetYear].some(year => year < 1 || year > 9999) ||
      firstPopulation <= 0 ||
      basePopulation <= 0 ||
      baseYear <= firstYear ||
      targetYear < baseYear
    ) {
      throw new RangeError("Invalid population data");
    }
  
    const historicalYears = baseYear - firstYear;
    const futureYears = targetYear - baseYear;
  
    const arithmeticGrowth =
      (basePopulation - firstPopulation) /
      historicalYears;
  
    const geometricGrowth =
      Math.pow(
        basePopulation / firstPopulation,
        1 / historicalYears
      ) - 1;
  
    const arithmetic =
      basePopulation +
      arithmeticGrowth * futureYears;
  
    const geometric =
      basePopulation *
      Math.pow(1 + geometricGrowth, futureYears);
  
    if (
      arithmetic < 0 ||
      !Number.isFinite(arithmetic) ||
      !Number.isFinite(geometric)
    ) {
      throw new RangeError("Projection outside model limits");
    }
  
    return {
      arithmetic,
      geometric,
      arithmeticGrowth,
      geometricGrowth
    };
  }
  