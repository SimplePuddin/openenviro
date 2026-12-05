import type { compareFleetNetwork } from "./fleetComparison.ts";

export type FleetNetworkResult = ReturnType<typeof compareFleetNetwork>;
export type VehicleEconomics = {
  fuelLitresPer100Km: number;
  extraFuelLitresPerTrip: number;
  crewCostPerVehicleDay: number;
  maintenanceCostPerKm: number;
  purchaseCostPerVehicle: number;
  usefulLifeYears: number;
};
export type FleetEconomicsInput = {
  operatingDays: number;
  fuelPricePerLitre: number;
  co2KgPerLitre: number;
  hcs: VehicleEconomics;
  scs: VehicleEconomics;
  transfer: VehicleEconomics;
};

// US EPA, Emission Factors for GHG Inventories, 2025, table 2.
// Diesel combustion: 10.21 kg CO2 per US gallon (3.785411784 L).
export const DIESEL_CO2_KG_PER_LITRE = 10.21 / 3.785411784;

// Illustrative, editable assumptions; monetary values are arbitrary currency units.
export const EXAMPLE_FLEET_ECONOMICS: FleetEconomicsInput = {
  operatingDays: 365,
  fuelPricePerLitre: 1.5,
  co2KgPerLitre: DIESEL_CO2_KG_PER_LITRE,
  hcs: { fuelLitresPer100Km: 35, extraFuelLitresPerTrip: 1,
    crewCostPerVehicleDay: 120, maintenanceCostPerKm: 0.2,
    purchaseCostPerVehicle: 90000, usefulLifeYears: 10 },
  scs: { fuelLitresPer100Km: 50, extraFuelLitresPerTrip: 3,
    crewCostPerVehicleDay: 180, maintenanceCostPerKm: 0.3,
    purchaseCostPerVehicle: 160000, usefulLifeYears: 10 },
  transfer: { fuelLitresPer100Km: 32, extraFuelLitresPerTrip: 0.5,
    crewCostPerVehicleDay: 120, maintenanceCostPerKm: 0.25,
    purchaseCostPerVehicle: 140000, usefulLifeYears: 10 }
};

function nonnegative(value: number, name: string) {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`Invalid ${name}`);
  return value;
}

function validate(input: FleetEconomicsInput) {
  if (!Number.isInteger(input.operatingDays) || input.operatingDays < 1 || input.operatingDays > 366) {
    throw new RangeError("Operating days must be an integer from 1 to 366");
  }
  nonnegative(input.fuelPricePerLitre, "fuel price");
  nonnegative(input.co2KgPerLitre, "CO2 factor");
  for (const vehicle of [input.hcs, input.scs, input.transfer]) {
    for (const [key, value] of Object.entries(vehicle)) nonnegative(value, key);
    if (vehicle.usefulLifeYears <= 0) throw new RangeError("Useful life must be positive");
  }
}

type Leg = FleetNetworkResult["hcs"]["collection"];

function legEconomics(leg: Leg, vehicle: VehicleEconomics, input: FleetEconomicsInput) {
  if (leg.vehicles === null || leg.routeKm === null || leg.trips === null) {
    throw new RangeError("Missing feasible fleet data");
  }
  const vehicles = nonnegative(leg.vehicles, "vehicle count");
  const km = nonnegative(leg.routeKm, "route distance");
  const trips = nonnegative(leg.trips, "trip count");
  const days = input.operatingDays;
  const dailyFuel = km * (vehicle.fuelLitresPer100Km / 100) + trips * vehicle.extraFuelLitresPerTrip;
  const annualFuel = dailyFuel * days;
  const annualCO2Kg = annualFuel * input.co2KgPerLitre;
  const annualFuelCost = annualFuel * input.fuelPricePerLitre;
  const annualCrewCost = vehicles * vehicle.crewCostPerVehicleDay * days;
  const annualMaintenanceCost = km * vehicle.maintenanceCostPerKm * days;
  const investmentCost = vehicles * vehicle.purchaseCostPerVehicle;
  const annualCapitalCost = investmentCost / vehicle.usefulLifeYears;
  return { dailyFuel, annualFuel, annualCO2Kg, annualFuelCost, annualCrewCost,
    annualMaintenanceCost, investmentCost, annualCapitalCost };
}

/** Compare operating fleets using one unique service mass, not collection + transfer mass.
 * No financing, discounting or residual value; no full life-cycle emissions. */
export function compareFleetEconomics(network: FleetNetworkResult, input: FleetEconomicsInput) {
  validate(input);
  const dailyWaste = nonnegative(network.dailyWaste, "daily service load");
  const annualWaste = dailyWaste * input.operatingDays;
  if (!Number.isFinite(annualWaste)) throw new RangeError("Annual mass exceeds model limits");

  function calculate(side: "hcs" | "scs") {
    const system = network[side];
    if (!system.feasible) return null;
    const collection = legEconomics(system.collection, input[side], input);
    const transfer = legEconomics(system.transfer, input.transfer, input);
    const total = {
      dailyFuel: collection.dailyFuel + transfer.dailyFuel,
      annualFuel: collection.annualFuel + transfer.annualFuel,
      annualCO2Kg: collection.annualCO2Kg + transfer.annualCO2Kg,
      annualFuelCost: collection.annualFuelCost + transfer.annualFuelCost,
      annualCrewCost: collection.annualCrewCost + transfer.annualCrewCost,
      annualMaintenanceCost: collection.annualMaintenanceCost + transfer.annualMaintenanceCost,
      investmentCost: collection.investmentCost + transfer.investmentCost,
      annualCapitalCost: collection.annualCapitalCost + transfer.annualCapitalCost
    };
    const annualOperatingCost = total.annualFuelCost + total.annualCrewCost + total.annualMaintenanceCost;
    const annualCost = annualOperatingCost + total.annualCapitalCost;
    const dailyCO2Kg = total.annualCO2Kg / input.operatingDays;
    const dailyCost = annualCost / input.operatingDays;
    const costPerTonne = annualWaste > 0 ? annualCost / annualWaste : null;
    const fuelPerTonne = annualWaste > 0 ? total.annualFuel / annualWaste : null;
    const co2KgPerTonne = annualWaste > 0 ? total.annualCO2Kg / annualWaste : null;
    if (![...Object.values(collection), ...Object.values(transfer), ...Object.values(total), annualOperatingCost,
      annualCost, dailyCO2Kg, dailyCost, costPerTonne ?? 0, fuelPerTonne ?? 0, co2KgPerTonne ?? 0].every(Number.isFinite)) {
      throw new RangeError("Economics result exceeds model limits");
    }
    return { collection, transfer, ...total, annualOperatingCost, annualCost, dailyCO2Kg,
      dailyCost, costPerTonne, fuelPerTonne, co2KgPerTonne };
  }
  const hcs = calculate("hcs");
  const scs = calculate("scs");
  return { annualWaste, hcs, scs,
    annualCostDifference: hcs && scs ? scs.annualCost - hcs.annualCost : null,
    annualCO2DifferenceKg: hcs && scs ? scs.annualCO2Kg - hcs.annualCO2Kg : null };
}
