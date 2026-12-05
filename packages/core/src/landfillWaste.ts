/**
 * Annual landfill waste mass accounting (planning model).
 * Population in persons, waste generation in kg/person/day,
 * all mass flows in tonnes, all fractions between 0 and 1.
 * A year is 365 nominal days unless daysInYear is explicitly supplied.
 * Compost rejects are a fraction of incoming allocated wet MSW,
 * NOT of the conditioned mixture or finished compost product.
 */
export type LandfillYearInput = {
  year: number;
  population: number;
  wasteRate: number;
  recyclingFraction: number;
  compostFractionOfResidual: number;
  compostRejectFraction?: number;
  daysInYear?: number;
};

export type LandfillProjectionInput = {
  baseYear: number;
  basePopulation: number;
  annualPopulationGrowth: number;
  startYear: number;
  endYear: number;
  baseWasteRate: number;
  annualWasteRateGrowth?: number;
  recyclingFraction: number;
  compostFractionOfResidual: number;
  compostRejectFraction?: number;
  daysInYear?: number;
};

function checkYear(year: number) {
  if (!Number.isSafeInteger(year) || year < 1 || year > 9999) {
    throw new RangeError("Year must be an integer between 1 and 9999");
  }
}

function nonnegative(value: number, label: string) {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be finite and non-negative`);
  }
  return value;
}

function fraction(value: number, label: string) {
  nonnegative(value, label);
  if (value > 1) throw new RangeError(`${label} must be between 0 and 1`);
  return value;
}

/** Evaluate a single calendar year's daily and annual mass flows. */
export function calculateLandfillYear(input: LandfillYearInput) {
  const {
    year, population, wasteRate, recyclingFraction,
    compostFractionOfResidual, compostRejectFraction = 0,
    daysInYear = 365
  } = input;

  checkYear(year);
  nonnegative(population, "Population");
  nonnegative(wasteRate, "Waste generation rate");
  fraction(recyclingFraction, "Recycling fraction");
  fraction(compostFractionOfResidual, "Composting fraction");
  fraction(compostRejectFraction, "Compost reject fraction");

  if (!Number.isInteger(daysInYear) || daysInYear < 1 || daysInYear > 366) {
    throw new RangeError("Represented days must be an integer from 1 to 366");
  }

  const dailyGenerated = nonnegative(population * (wasteRate / 1000), "Daily generation");
  const dailyRecycled = dailyGenerated * recyclingFraction;
  const dailyResidual = dailyGenerated - dailyRecycled;
  const dailyCompostFeed = dailyResidual * compostFractionOfResidual;
  const dailyDirectLandfill = dailyResidual - dailyCompostFeed;
  const dailyCompostReject = dailyCompostFeed * compostRejectFraction;
  const dailyCompostRetained = dailyCompostFeed - dailyCompostReject;
  const dailyLandfill = dailyDirectLandfill + dailyCompostReject;

  const annual = (daily: number) => nonnegative(daily * daysInYear, "Annual mass");

  const annualGenerated = annual(dailyGenerated);
  const annualRecycled = annual(dailyRecycled);
  const annualCompostFeed = annual(dailyCompostFeed);
  const annualDirectLandfill = annual(dailyDirectLandfill);
  const annualCompostReject = annual(dailyCompostReject);
  const annualCompostRetained = annual(dailyCompostRetained);
  const annualLandfill = annual(dailyLandfill);

  return {
    year, population, wasteRate, recyclingFraction,
    compostFractionOfResidual, compostRejectFraction, daysInYear,
    dailyGenerated, dailyRecycled, dailyResidual, dailyCompostFeed,
    dailyDirectLandfill, dailyCompostReject, dailyCompostRetained, dailyLandfill,
    annualGenerated, annualRecycled, annualCompostFeed,
    annualDirectLandfill, annualCompostReject, annualCompostRetained, annualLandfill,
    effectiveLandfillFraction: dailyGenerated > 0 ? dailyLandfill / dailyGenerated : null,
    // Compare mutually exclusive destination streams, avoiding double counting.
    annualMassBalanceError: (annualGenerated - annualRecycled) - annualCompostRetained - annualLandfill
  };
}

/** Accept consecutive annual inputs, ordered from first to last design year. */
export function calculateLandfillSchedule(inputs: readonly LandfillYearInput[]) {
  if (!inputs.length || inputs.length > 9999) {
    throw new RangeError("Provide a non-empty annual schedule");
  }

  const totals = {
    generated: 0, recycled: 0, compostFeed: 0, directLandfill: 0,
    compostReject: 0, compostRetained: 0, landfill: 0
  };
  let totalDays = 0;
  let previousYear: number | undefined;

  const rows = inputs.map(input => {
    const r = calculateLandfillYear(input);
    if (previousYear !== undefined && r.year !== previousYear + 1) {
      throw new RangeError("Annual rows must be consecutive and in chronological order");
    }
    previousYear = r.year;
    totalDays += r.daysInYear;
    totals.generated = nonnegative(totals.generated + r.annualGenerated, "Cumulative generated mass");
    totals.recycled = nonnegative(totals.recycled + r.annualRecycled, "Cumulative recycled mass");
    totals.compostFeed = nonnegative(totals.compostFeed + r.annualCompostFeed, "Cumulative compost feed");
    totals.directLandfill = nonnegative(totals.directLandfill + r.annualDirectLandfill, "Cumulative direct landfill mass");
    totals.compostReject = nonnegative(totals.compostReject + r.annualCompostReject, "Cumulative compost rejects");
    totals.compostRetained = nonnegative(totals.compostRetained + r.annualCompostRetained, "Cumulative compost retained mass");
    totals.landfill = nonnegative(totals.landfill + r.annualLandfill, "Cumulative landfill mass");
    return { ...r, cumulativeLandfill: totals.landfill };
  });

  return {
    startYear: rows[0].year,
    endYear: rows[rows.length - 1].year,
    designYears: rows.length,
    totalDays,
    rows,
    totals,
    totalLandfillMass: totals.landfill,
    averageDailyLandfill: totals.landfill / totalDays,
    peakDailyLandfill: rows.reduce((max, row) => Math.max(max, row.dailyLandfill), 0),
    massBalanceError: (totals.generated - totals.recycled) - totals.compostRetained - totals.landfill
  };
}

/** Constant geometric growth for population and per-person waste rate. */
export function projectLandfillSchedule(input: LandfillProjectionInput) {
  const {
    baseYear, basePopulation, annualPopulationGrowth, startYear, endYear,
    baseWasteRate, annualWasteRateGrowth = 0,
    recyclingFraction, compostFractionOfResidual,
    compostRejectFraction = 0, daysInYear = 365
  } = input;
  [baseYear, startYear, endYear].forEach(checkYear);
  if (startYear < baseYear || endYear < startYear) {
    throw new RangeError("Require base year <= start year <= end year");
  }
  nonnegative(basePopulation, "Base population");
  nonnegative(baseWasteRate, "Base waste generation rate");
  for (const rate of [annualPopulationGrowth, annualWasteRateGrowth]) {
    if (!Number.isFinite(rate) || rate < -1) {
      throw new RangeError("Annual growth must be finite and at least -1");
    }
  }

  const inputs = Array.from({ length: endYear - startYear + 1 }, (_, index) => {
    const year = startYear + index;
    const elapsed = year - baseYear;
    const project = (base: number, growth: number) =>
      base === 0 ? 0 : nonnegative(base * Math.pow(1 + growth, elapsed), "Projected value");
    return {
      year,
      population: project(basePopulation, annualPopulationGrowth),
      wasteRate: project(baseWasteRate, annualWasteRateGrowth),
      recyclingFraction, compostFractionOfResidual, compostRejectFraction, daysInYear
    };
  });
  return calculateLandfillSchedule(inputs);
}
