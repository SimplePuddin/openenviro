/**
 * Initial compost feedstock mixing (no reactions or evaporation).
 * Wet mass: tonnes/day. Moisture: wet-basis fraction (0-1).
 * Carbon and nitrogen: dry-basis mass fractions (0-1).
 * The nominal C/N ratio is not a bioavailable-carbon measurement.
 */
export type CompostMaterial = {
  name: string;
  wetMass: number;
  moistureFraction: number;
  carbonFraction: number;
  nitrogenFraction: number;
};

export function calculateCompostMix(materials: CompostMaterial[]) {
  if (materials.length === 0) {
    throw new RangeError("At least one material is required");
  }

  const names = new Set<string>();
  const components = materials.map(material => {
    const name = material.name.trim();
    const key = name.toLowerCase();
    if (!name || names.has(key)) {
      throw new RangeError("Material names must be unique and non-empty");
    }
    names.add(key);

    const { wetMass, moistureFraction, carbonFraction, nitrogenFraction } = material;
    if (!Number.isFinite(wetMass) || wetMass < 0) {
      throw new RangeError("Wet mass must be finite and non-negative");
    }
    if ([moistureFraction, carbonFraction, nitrogenFraction].some(
      value => !Number.isFinite(value) || value < 0 || value > 1
    )) {
      throw new RangeError("Fractions must be between 0 and 1");
    }
    if (carbonFraction + nitrogenFraction > 1 + 1e-12) {
      throw new RangeError("Carbon and nitrogen cannot exceed dry mass");
    }

    const waterMass = wetMass * moistureFraction;
    const dryMass = wetMass - waterMass;
    const carbonMass = dryMass * carbonFraction;
    const nitrogenMass = dryMass * nitrogenFraction;

    return {
      ...material, name, waterMass, dryMass, carbonMass, nitrogenMass
    };
  });

  const sum = (key: "wetMass" | "waterMass" | "dryMass" | "carbonMass" | "nitrogenMass") =>
    components.reduce((total, row) => total + row[key], 0);

  const totalWetMass = sum("wetMass");
  const totalWaterMass = sum("waterMass");
  const totalDryMass = sum("dryMass");
  const totalCarbonMass = sum("carbonMass");
  const totalNitrogenMass = sum("nitrogenMass");

  if (![totalWetMass, totalWaterMass, totalDryMass, totalCarbonMass,
    totalNitrogenMass].every(Number.isFinite)) {
    throw new RangeError("Result exceeds model limits");
  }

  const carbonNitrogenRatio = totalNitrogenMass > 0
    ? totalCarbonMass / totalNitrogenMass
    : null;

  if (carbonNitrogenRatio !== null && !Number.isFinite(carbonNitrogenRatio)) {
    throw new RangeError("C/N ratio exceeds model limits");
  }

  return {
    components,
    totalWetMass,
    totalWaterMass,
    totalDryMass,
    totalCarbonMass,
    totalNitrogenMass,
    moistureFraction: totalWetMass > 0 ? totalWaterMass / totalWetMass : null,
    carbonNitrogenRatio,
    massBalanceError: totalWetMass - totalWaterMass - totalDryMass
  };
}

/**
 * ENVE307 Sakarya illustrative residual-stream preset, Sections 5.2-5.3.
 * Assumes removal of all metals, glass and plastic and 10.5 percentage
 * points of paper from raw waste. The 70% residual is represented by
 * 52 parts food, 4 parts paper and 14 parts ash/others (wet basis).
 * The incoming compost stream is assumed to share this composition.
 * Not measured feedstock chemistry or an endorsement of composting ash.
 * No rejects are subtracted here; external amendments are separate.
 */
export function sakaryaCompostFeed(wetMass: number): CompostMaterial[] {
  if (!Number.isFinite(wetMass) || wetMass < 0) {
    throw new RangeError("Feed mass must be finite and non-negative");
  }
  return [
    { name: "Food", wetMass: wetMass * (52 / 70),
      moistureFraction: 38 / 52, carbonFraction: 0.48, nitrogenFraction: 0.026 },
    { name: "Residual paper", wetMass: wetMass * (4 / 70),
      moistureFraction: 1.5 / 14.5, carbonFraction: 0.435, nitrogenFraction: 0.003 },
    { name: "Ash and others", wetMass: wetMass * (14 / 70),
      moistureFraction: 0.25, carbonFraction: 0.5, nitrogenFraction: 0.02 }
  ];
}

/** Illustrative wood-chip properties, not measured material data. */
export function sakaryaWoodChips(wetMass: number): CompostMaterial {
  if (!Number.isFinite(wetMass) || wetMass < 0) {
    throw new RangeError("Wood-chip mass must be finite and non-negative");
  }
  return { name: "Wood chips", wetMass, moistureFraction: 0.2,
    carbonFraction: 0.495, nitrogenFraction: 0.002 };
}
