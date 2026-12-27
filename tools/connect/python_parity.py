#!/usr/bin/env python3
"""Compare bounded Connect model calls with the real source Python SDK.

No model is reimplemented here. This bridge only maps explicit tool fields to
existing SDK arguments and maps snake_case result keys back to camelCase.
"""
from __future__ import annotations

import argparse
from dataclasses import asdict, is_dataclass
import importlib
import json
import math
from pathlib import Path
import re
import sys
from typing import Any

ABSOLUTE_TOLERANCE = 1e-7
RELATIVE_TOLERANCE = 1e-10
WATER_TOOLS = ("calculate_water_balance", "calculate_leachate_loads", "screen_leachate_treatment")
MRF_TOOLS = ("calculate_mrf", "estimate_mrf_revenue")
AD_TOOLS = ("calculate_anaerobic_digestion",)
WTE_TOOLS = ("calculate_waste_to_energy",)
TOOLS = ("project_population", "calculate_waste", "design_landfill", "simulate_methane", *WATER_TOOLS, *MRF_TOOLS, *AD_TOOLS, *WTE_TOOLS)
GEOMETRY_UNITS = {
    "baseLength": "m", "baseWidth": "m", "height": "m", "sideSlope": "m/m",
    "supportAreaFraction": "fraction", "setback": "m", "topLength": "m", "topWidth": "m",
    "baseArea": "m2", "topArea": "m2", "midArea": "m2", "grossVolume": "m3",
    "supportArea": "m2", "totalSiteArea": "m2", "slantHeight": "m", "lateralArea": "m2",
    "exposedSurfaceArea": "m2", "slopeAngleDegrees": "degree",
}
GAS_ROW_UNITS = {
    "year": "calendar year", "acceptedMass": "wet metric tonne", "methaneVolume": "m3 CH4/year",
    "carbonDioxideVolume": "m3 CO2/year", "totalGasVolume": "m3 gas/year",
    "methaneVolumePerHour": "m3 CH4/hour", "carbonDioxideVolumePerHour": "m3 CO2/hour",
    "totalGasVolumePerHour": "m3 gas/hour", "cumulativeMethaneVolume": "m3 CH4",
}
UNITS = {
    "project_population": {"values.arithmetic": "person", "values.geometric": "person", "values.arithmeticGrowth": "person/year", "values.geometricGrowth": "fraction/year"},
    "calculate_waste": {"values.dailyWaste": "metric tonne/day"},
    "design_landfill": {
        "values.occupiedVolume": "m3", "values.height": "m", "values.sideSlope": "m/m",
        "values.aspectRatio": "m/m", "values.reserveFraction": "fraction", "values.supportAreaFraction": "fraction",
        "values.dimensionIncrement": "m", "values.reserveVolume": "m3", "values.targetAirspace": "m3",
        "values.maxSiteArea": "m2", "values.grossVolume": "m3", "values.totalSiteArea": "m2",
        "values.achievedAspectRatio": "m/m", "values.occupiedMargin": "m3", "values.targetMargin": "m3",
        "values.actualReserveFraction": "fraction",
        **{f"values.{branch}.{field}": unit for branch in ("geometry", "continuousGeometry") for field, unit in GEOMETRY_UNITS.items()},
    },
    "simulate_methane": {
        "values.startYear": "calendar year", "values.closureYear": "calendar year", "values.endYear": "calendar year",
        "values.decayRate": "1/year", "values.methanePotential": "m3 CH4/wet metric tonne",
        "values.methaneFraction": "fraction", "values.totalAcceptedMass": "wet metric tonne",
        "values.ultimateMethanePotential": "m3 CH4", "values.firstYearFactor": "1/year",
        "values.annualDecayFactor": "dimensionless", "values.cumulativeMethaneVolume": "m3 CH4",
        **{f"values.{branch}.{field}": unit for branch in ("peak", "rows[]") for field, unit in GAS_ROW_UNITS.items()},
        "conventions.ageSubsteps": "count", "conventions.hoursPerYear": "hour/year",
    },
}

# Independently declared SDK units; never copied from the TypeScript response.
WATER_AMOUNTS = ('precipitationM3', 'runoffM3', 'infiltrationM3', 'externalWaterM3', 'evapotranspirationDemandM3', 'actualEvapotranspirationM3', 'unmetEvapotranspirationM3', 'capacityOverflowM3', 'controlledDrainageM3', 'drainageM3', 'collectedM3', 'leakageM3', 'initialStorageM3', 'finalStorageM3', 'storageChangeM3', 'balanceErrorM3')
TREATMENT_WATER = ('influentVolumeM3', 'capacityVolumeM3', 'treatedVolumeM3', 'bypassVolumeM3', 'recoveredVolumeM3', 'concentrateVolumeM3', 'combinedEffluentVolumeM3', 'waterBalanceErrorM3')
TREATMENT_LOADS = ('influentLoadKg', 'treatedLoadKg', 'bypassLoadKg', 'recoveredLoadKg', 'concentrateLoadKg', 'residualLoadKg', 'combinedEffluentLoadKg', 'loadBalanceErrorKg')
TREATMENT_CONCENTRATIONS = ('recoveredConcentrationMgL', 'concentrateConcentrationMgL', 'bypassConcentrationMgL', 'combinedEffluentConcentrationMgL')
WATER_CALENDAR_UNITS = {
    'values.rows[].year': 'calendar year', 'values.rows[].month': 'calendar month', 'values.rows[].days': 'day',
    'values.annual[].year': 'calendar year', 'values.annual[].days': 'day', 'values.annual[].periodCount': 'count',
    'values.totals.days': 'day', 'values.totals.periodCount': 'count',
}
UNITS.update({
    'calculate_water_balance': {
        **WATER_CALENDAR_UNITS,
        **{f'values.{branch}.{field}': 'm3' for branch in ('rows[]', 'rows[].surfaces[]', 'annual[]', 'totals') for field in WATER_AMOUNTS},
        'values.rows[].surfaces[].areaM2': 'm2', 'values.finalStorage[].storageM3': 'm3',
    },
    'calculate_leachate_loads': {
        **WATER_CALENDAR_UNITS,
        **{f'values.{branch}.volumeM3': 'm3' for branch in ('rows[]', 'annual[]', 'totals')},
        'values.rows[].pollutants[].concentrationMgL': 'mg/L', 'values.rows[].pollutants[].loadKg': 'kg',
        **{f'values.{branch}.{field}': unit for branch in ('annual[].pollutants[]', 'totals.pollutants[]') for field, unit in (('loadKg', 'kg'), ('flowWeightedConcentrationMgL', 'mg/L'))},
    },
    'screen_leachate_treatment': {
        **WATER_CALENDAR_UNITS,
        **{f'values.{branch}.{field}': 'm3' for branch in ('rows[]', 'annual[]', 'totals') for field in TREATMENT_WATER},
        **{f'values.{branch}.operatingDays': 'day' for branch in ('rows[]', 'annual[]', 'totals')},
        **{f'values.{branch}.{field}': 'kg' for branch in ('rows[].pollutants[]', 'annual[].pollutants[]', 'totals.pollutants[]') for field in TREATMENT_LOADS},
        **{f'values.{branch}.{field}': 'mg/L' for branch in ('rows[].pollutants[]', 'annual[].pollutants[]', 'totals.pollutants[]') for field in TREATMENT_CONCENTRATIONS},
    },
})

# Independent dimensional contract for the Python MRF SDK, not response-derived.
MRF_MASSES = ('wetMass', 'waterMass', 'dryMass', 'uncharacterizedDryMass', 'biodegradableDryMass', 'remainingDryMass')
MRF_ELEMENTS = ('C', 'H', 'O', 'N', 'S', 'P')


def mrf_amount_units(prefix):
    return {**{prefix + '.' + field: 'tonnes/period' for field in MRF_MASSES},
            **{prefix + '.elementMasses.' + field: 'tonnes/period' for field in MRF_ELEMENTS}}


MRF_PROCESS_UNITS = {
    'values.periodDays': 'day', 'values.productYieldFraction': 'fraction',
    **{'values.stages[].' + field: unit for field, unit in {
        'capacityTonnesPerHour': 'tonnes/hour', 'operatingHours': 'hour', 'availabilityFraction': 'fraction',
        'availableHours': 'hour', 'capacityWetMass': 'tonnes/period', 'unusedCapacityWetMass': 'tonnes/period',
        'processedFraction': 'fraction', 'capacityUtilizationFraction': 'fraction',
    }.items()},
}
for branch in ('feedTotals', 'processedTotals', 'rejectTotals', 'balanceErrors', 'feedComponents[]', 'processedComponents[]', 'rejectComponents[]', 'componentBalanceErrors[]'):
    MRF_PROCESS_UNITS.update(mrf_amount_units('values.stages[].' + branch))
for branch in ('values.stages[].products[]', 'values.stages[].otherOutflow', 'values.stages[].capacityBypass', 'values.terminalStreams[]'):
    for child in ('totals', 'components[]'):
        MRF_PROCESS_UNITS.update(mrf_amount_units(branch + '.' + child))
for branch in ('values.stages[].products[]', 'values.terminalStreams[]'):
    MRF_PROCESS_UNITS.update({branch + '.' + field: 'tonnes/period' for field in ('targetWetMass', 'nonTargetWetMass', 'originalTargetWetMass', 'processedTargetWetMass')})
    MRF_PROCESS_UNITS.update({branch + '.' + field: 'fraction' for field in ('purityFraction', 'targetRecoveryFraction', 'processedRecoveryFraction')})
MRF_PROCESS_UNITS.update(mrf_amount_units('values.componentBalanceErrors[]'))
for branch in ('input', 'products', 'otherOutflows', 'capacityBypass', 'finalReject', 'output', 'balanceErrors'):
    MRF_PROCESS_UNITS.update(mrf_amount_units('values.totals.' + branch))
UNITS['calculate_mrf'] = MRF_PROCESS_UNITS
UNITS['estimate_mrf_revenue'] = {
    'values.periodDays': 'day', 'values.products[].marketedFraction': 'fraction', 'values.products[].pricePerTonne': 'currency/tonne',
    **{'values.' + branch + '.' + field: 'tonnes/period' for branch in ('products[]', 'totals') for field in ('producedWetMass', 'marketedWetMass', 'unmarketedWetMass')},
    **{'values.' + branch + '.potentialRevenue': 'currency/period' for branch in ('products[]', 'totals')},
}


# Explicit unit contract for the accepted camelCase AD SDK.
UNITS["calculate_anaerobic_digestion"] = {'values.feeds[].wetKgPerDay': 'kg/day', 'values.feeds[].solidsKgPerDay': 'kg/day', 'values.feeds[].waterKgPerDay': 'kg/day', 'values.feeds[].vsKgPerDay': 'kg/day', 'values.feeds[].eligibleVsKgPerDay': 'kg/day', 'values.feeds[].convertedVsKgPerDay': 'kg/day', 'values.feeds[].theoreticalMethaneNm3PerKgVs': 'Nm3 CH4/kg VS', 'values.feeds[].actualMethaneNm3PerKgVs': 'Nm3 CH4/kg VS', 'values.feeds[].theoretical.methaneNm3PerDay': 'Nm3 CH4/day', 'values.feeds[].theoretical.carbonDioxideNm3PerDay': 'Nm3 CO2/day', 'values.feeds[].theoretical.methaneKgPerDay': 'kg/day', 'values.feeds[].theoretical.carbonDioxideKgPerDay': 'kg/day', 'values.feeds[].theoretical.ammoniaEquivalentKgPerDay': 'kg/day', 'values.feeds[].theoretical.sulfideEquivalentKgPerDay': 'kg/day', 'values.feeds[].theoretical.reactionWaterKgPerDay': 'kg/day', 'values.feeds[].theoretical.reactionErrorKgPerDay': 'kg/day', 'values.feeds[].actual.methaneNm3PerDay': 'Nm3 CH4/day', 'values.feeds[].actual.carbonDioxideNm3PerDay': 'Nm3 CO2/day', 'values.feeds[].actual.methaneKgPerDay': 'kg/day', 'values.feeds[].actual.carbonDioxideKgPerDay': 'kg/day', 'values.feeds[].actual.ammoniaEquivalentKgPerDay': 'kg/day', 'values.feeds[].actual.sulfideEquivalentKgPerDay': 'kg/day', 'values.feeds[].actual.reactionWaterKgPerDay': 'kg/day', 'values.feeds[].actual.reactionErrorKgPerDay': 'kg/day', 'values.feeds[].theoretical.atomErrorsKmolPerDay.C': 'kmol atoms/day', 'values.feeds[].theoretical.atomErrorsKmolPerDay.H': 'kmol atoms/day', 'values.feeds[].theoretical.atomErrorsKmolPerDay.O': 'kmol atoms/day', 'values.feeds[].theoretical.atomErrorsKmolPerDay.N': 'kmol atoms/day', 'values.feeds[].theoretical.atomErrorsKmolPerDay.S': 'kmol atoms/day', 'values.feeds[].actual.atomErrorsKmolPerDay.C': 'kmol atoms/day', 'values.feeds[].actual.atomErrorsKmolPerDay.H': 'kmol atoms/day', 'values.feeds[].actual.atomErrorsKmolPerDay.O': 'kmol atoms/day', 'values.feeds[].actual.atomErrorsKmolPerDay.N': 'kmol atoms/day', 'values.feeds[].actual.atomErrorsKmolPerDay.S': 'kmol atoms/day', 'values.feedTotals.wetKgPerDay': 'kg/day', 'values.feedTotals.addedWaterKgPerDay': 'kg/day', 'values.feedTotals.slurryKgPerDay': 'kg/day', 'values.feedTotals.structuralSolidsKgPerDay': 'kg/day', 'values.feedTotals.freeWaterKgPerDay': 'kg/day', 'values.feedTotals.vsKgPerDay': 'kg/day', 'values.feedTotals.eligibleVsKgPerDay': 'kg/day', 'values.feedTotals.convertedVsKgPerDay': 'kg/day', 'values.feedTotals.slurrySolidsFraction': 'fraction', 'values.reactor.flowM3PerDay': 'm3/day', 'values.reactor.hrtVolumeM3': 'm3', 'values.reactor.olrVolumeM3': 'm3', 'values.reactor.workingVolumeM3': 'm3', 'values.reactor.grossVolumeM3': 'm3', 'values.reactor.achievedHrtDays': 'day', 'values.reactor.achievedOlrKgVsPerM3Day': 'kg VS/m3/day', 'values.gas.theoreticalMethaneNm3PerDay': 'Nm3 CH4/day', 'values.gas.methaneNm3PerDay': 'Nm3 CH4/day', 'values.gas.carbonDioxideNm3PerDay': 'Nm3 CO2/day', 'values.gas.totalDryCh4Co2Nm3PerDay': 'Nm3 dry CH4+CO2/day', 'values.gas.methaneFraction': 'fraction', 'values.gas.theoreticalMethaneNm3PerKgVs': 'Nm3 CH4/kg VS', 'values.gas.actualMethaneNm3PerKgVs': 'Nm3 CH4/kg VS', 'values.gas.methaneKgPerDay': 'kg/day', 'values.gas.carbonDioxideKgPerDay': 'kg/day', 'values.gas.ammoniaEquivalentKgPerDay': 'kg/day', 'values.gas.sulfideEquivalentKgPerDay': 'kg/day', 'values.gas.reactionWaterKgPerDay': 'kg/day', 'values.digestate.wetKgPerDay': 'kg/day', 'values.digestate.structuralSolidsKgPerDay': 'kg/day', 'values.digestate.residualVsKgPerDay': 'kg/day', 'values.digestate.freeWaterKgPerDay': 'kg/day', 'values.digestate.retainedAmmoniaEquivalentKgPerDay': 'kg/day', 'values.digestate.retainedSulfideEquivalentKgPerDay': 'kg/day', 'values.digestate.separateAmmoniaEquivalentKgPerDay': 'kg/day', 'values.digestate.separateSulfideEquivalentKgPerDay': 'kg/day', 'values.digestate.cake.structuralSolidsKgPerDay': 'kg/day', 'values.digestate.cake.residualVsKgPerDay': 'kg/day', 'values.digestate.cake.freeWaterKgPerDay': 'kg/day', 'values.digestate.cake.ammoniaEquivalentKgPerDay': 'kg/day', 'values.digestate.cake.sulfideEquivalentKgPerDay': 'kg/day', 'values.digestate.cake.wetKgPerDay': 'kg/day', 'values.digestate.liquid.structuralSolidsKgPerDay': 'kg/day', 'values.digestate.liquid.residualVsKgPerDay': 'kg/day', 'values.digestate.liquid.freeWaterKgPerDay': 'kg/day', 'values.digestate.liquid.ammoniaEquivalentKgPerDay': 'kg/day', 'values.digestate.liquid.sulfideEquivalentKgPerDay': 'kg/day', 'values.digestate.liquid.wetKgPerDay': 'kg/day', 'values.methaneManagement.capturedNm3PerDay': 'Nm3 CH4/day', 'values.methaneManagement.fugitiveNm3PerDay': 'Nm3 CH4/day', 'values.methaneManagement.chpFeedNm3PerDay': 'Nm3 CH4/day', 'values.methaneManagement.flareFeedNm3PerDay': 'Nm3 CH4/day', 'values.methaneManagement.otherCapturedNm3PerDay': 'Nm3 CH4/day', 'values.methaneManagement.chpOxidizedNm3PerDay': 'Nm3 CH4/day', 'values.methaneManagement.flareOxidizedNm3PerDay': 'Nm3 CH4/day', 'values.methaneManagement.slipNm3PerDay': 'Nm3 CH4/day', 'values.methaneManagement.emittedNm3PerDay': 'Nm3 CH4/day', 'values.methaneManagement.emittedKgPerDay': 'kg CH4/day', 'values.energy.chpFuelKwhPerDay': 'kWh/day', 'values.energy.grossElectricKwhPerDay': 'kWh/day', 'values.energy.grossHeatKwhPerDay': 'kWh/day', 'values.energy.unrecoveredChpKwhPerDay': 'kWh/day', 'values.energy.auxElectricKwhPerDay': 'kWh/day', 'values.energy.sensibleHeatKwhPerDay': 'kWh/day', 'values.energy.heatLossKwhPerDay': 'kWh/day', 'values.energy.totalHeatDemandKwhPerDay': 'kWh/day', 'values.energy.netElectricKwhPerDay': 'kWh/day', 'values.energy.netHeatKwhPerDay': 'kWh/day', 'values.balances.massErrorKgPerDay': 'kg/day', 'values.balances.waterErrorKgPerDay': 'kg/day', 'values.balances.digestateErrorKgPerDay': 'kg/day', 'values.balances.methaneErrorNm3PerDay': 'Nm3 CH4/day'}

# Fixed units for the complete conceptual WtE return contract.
_wte_fields = {
    'throughput': {'kg/day':'requestedWetKgPerDay capacityWetKgPerDay processedWetKgPerDay unprocessedWetKgPerDay auxiliaryFuelWetKgPerDay','h/day':'effectiveOperatingHoursPerDay','fraction':'capacityUtilization'},
    'energy': {'MJ/kg wet':'wasteLhvMjPerKgAsReceived','kWh/day':'wasteKwhPerDay auxFuelKwhPerDay signedChemicalKwhPerDay thermalDeficitKwhPerDay recoveredKwhPerDay grossElectricKwhPerDay auxElectricKwhPerDay netElectricKwhPerDay grossHeatKwhPerDay usefulHeatKwhPerDay unrecoveredOrUnusedKwhPerDay'},
    'combustion': {'kg/day':'theoreticalOxygenKgPerDay dryAirKgPerDay fossilCo2KgPerDay biogenicCo2KgPerDay rawGasKgPerDay'},
    'cleaning': {'kg/day':'bottomAshKgPerDay flyAshKgPerDay capturedFlyAshKgPerDay stackDustKgPerDay calciumHydroxideUsedKgPerDay calciumHydroxideUnusedKgPerDay calciumChlorideKgPerDay calciumSulfiteKgPerDay reactionWaterKgPerDay dryCleaningResidueKgPerDay stackGasKgPerDay','Nm3 dry/day':'stackDryNm3PerDay','mg/Nm3 dry ideal; not regulatory':'idealSo2MgPerDryNm3 idealHclMgPerDryNm3 idealDustMgPerDryNm3'},
    'balances': {'kg/day':'combustionKgPerDay cleaningKgPerDay totalKgPerDay carbonDioxideKgPerDay','kWh/day':'energyKwhPerDay'},
}
for branch in ('feeds[]','auxiliaryFuel'):
    _wte_fields[branch] = {'kg/day':'requestedWetKgPerDay processedWetKgPerDay unprocessedWetKgPerDay dryKgPerDay waterKgPerDay co2KgPerDay fossilCo2KgPerDay biogenicCo2KgPerDay combustionWaterKgPerDay ashKgPerDay','MJ/kg wet':'lhvMjPerKgAsReceived','kWh/day':'energyKwhPerDay','kmol/day':'oxygenKmolPerDay fuelNitrogenKmolPerDay so2KmolPerDay hclKmolPerDay'}
for branch in ('combustion.rawGas','cleaning.stackGas'):
    _wte_fields[branch] = {'kg/day':'co2KgPerDay waterVaporKgPerDay nitrogenKgPerDay oxygenKgPerDay so2KgPerDay hclKgPerDay'}
UNITS['calculate_waste_to_energy'] = {f'values.{branch}.{field}':unit for branch,groups in _wte_fields.items() for unit,fields in groups.items() for field in fields.split()}

def fail(message: str) -> None:
    raise ValueError(message)


def camel_case(key: str) -> str:
    return re.sub(r"_([a-z])", lambda match: match[1].upper(), key)


def normalized(value: Any) -> Any:
    if is_dataclass(value):
        value = asdict(value)
    if isinstance(value, dict):
        return {camel_case(key): normalized(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [normalized(item) for item in value]
    if isinstance(value, float) and not math.isfinite(value):
        fail("Python solver returned a nonfinite number")
    return value


def compare(actual: Any, expected: Any, path: str = "$") -> int:
    if isinstance(actual, bool) or isinstance(expected, bool):
        if type(actual) is not type(expected) or actual != expected:
            fail(f"Boolean mismatch at {path}")
        return 0
    if isinstance(actual, (int, float)) and isinstance(expected, (int, float)):
        if not math.isfinite(actual) or not math.isfinite(expected):
            fail(f"Nonfinite value at {path}")
        if abs(actual - expected) > ABSOLUTE_TOLERANCE + RELATIVE_TOLERANCE * max(abs(actual), abs(expected)):
            fail(f"Numerical mismatch at {path}: TypeScript {actual!r}; Python {expected!r}")
        return 1
    if isinstance(actual, dict) and isinstance(expected, dict):
        if actual.keys() != expected.keys():
            fail(f"Result field mismatch at {path}: {sorted(actual.keys() ^ expected.keys())}")
        return sum(compare(actual[key], expected[key], f"{path}.{key}") for key in actual)
    if isinstance(actual, list) and isinstance(expected, list):
        if len(actual) != len(expected):
            fail(f"Array length mismatch at {path}")
        return sum(compare(a, b, f"{path}[{index}]") for index, (a, b) in enumerate(zip(actual, expected)))
    if type(actual) is not type(expected) or actual != expected:
        fail(f"Value mismatch at {path}")
    return 0


def invoke(tool: str, args: dict[str, Any], sdk: Any) -> Any:
    if tool in WTE_TOOLS:
        return sdk.calculate_waste_to_energy({key: value for key, value in args.items() if key not in ("locale", "sourceDeclarations")})
    if tool in AD_TOOLS:
        return sdk.calculate_anaerobic_digestion({key: value for key, value in args.items() if key not in ("locale", "sourceDeclarations")})
    if tool in (*WATER_TOOLS, *MRF_TOOLS):
        def snake_keys(value):
            if isinstance(value, dict):
                return {(key if key in MRF_ELEMENTS else re.sub(r'([A-Z])', lambda m: '_' + m[1].lower(), key)): snake_keys(item) for key, item in value.items() if key not in ('locale', 'sourceDeclarations')}
            if isinstance(value, list):
                return [snake_keys(item) for item in value]
            return value
        return getattr(sdk, tool)(snake_keys(args))
    if tool == "project_population":
        return sdk.project_population(args["firstYear"], args["firstPopulation"], args["baseYear"], args["basePopulation"], args["targetYear"])
    if tool == "calculate_waste":
        return {"daily_waste": importlib.import_module(sdk.__name__ + ".checked_waste").checked_daily_waste(args["population"], args["wasteRate"])}
    if tool == "design_landfill":
        explicit = {
            "occupied_volume": args["occupiedVolume"], "height": args["height"],
            "side_slope": args["sideSlope"], "aspect_ratio": args["aspectRatio"],
            "reserve_fraction": args["reserveFraction"], "support_area_fraction": args["supportAreaFraction"],
            "dimension_increment": args["dimensionIncrement"], "max_site_area": args["maxSiteArea"],
        }
        return sdk.calculate_landfill_sizing(sdk.LandfillSizingInput(**explicit))
    if tool == "simulate_methane":
        # Every scientific option is explicit; no SDK default is selected here.
        waste = [sdk.LandfillGasWasteYear(year=row["year"], annual_landfill=row["annualLandfill"]) for row in args["waste"]]
        return sdk.project_landfill_gas(waste, decay_rate=args["decayRate"], methane_potential=args["methanePotential"], methane_fraction=args["methaneFraction"], end_year=args["endYear"], legacy_R10=True)
    fail(f"Unsupported parity tool {tool}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--typescript-json", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    options = parser.parse_args()
    root = options.root.resolve(strict=True)
    sdk_root = (root / "packages/python/src").resolve(strict=True)
    def deny_network(event: str, _args: tuple[Any, ...]) -> None:
        if event.startswith("socket.") or event in {"http.client.connect", "urllib.Request"}:
            raise PermissionError("OpenEnviro parity runtime network is disabled")

    sys.addaudithook(deny_network)
    # The caller sets PYTHONPATH explicitly; refuse an unrelated installed SDK.
    sdk = importlib.import_module("openenviro")
    origin = Path(sdk.__file__).resolve(strict=True)
    if not origin.is_relative_to(sdk_root):
        fail("Parity requires the explicitly selected source Python SDK")
    input_path = options.typescript_json.resolve(strict=True)
    if input_path.stat().st_size > 8 * 1024 * 1024:
        fail("Parity fixture output exceeds 8 MiB")
    bundle = json.loads(input_path.read_text(encoding="utf-8"), parse_constant=lambda value: fail(f"Invalid JSON numeric constant {value}"))
    cases = bundle.get("cases")
    if bundle.get("schemaVersion") != "openenviro-connect-parity-input-v1" or not isinstance(cases, list) or not 19 <= len(cases) <= 64:
        fail("Expected 19..64 explicit direct-model parity cases")
    if set(item["tool"] for item in cases) != set(TOOLS):
        fail("All eleven direct models must be exercised")
    ids: set[str] = set()
    rows = []
    scalars = 0
    unit_checks = 0
    for case in cases:
        case_id, tool, args, result = case["id"], case["tool"], case["args"], case["typescript"]
        if not isinstance(case_id, str) or case_id in ids:
            fail("Parity case IDs must be unique strings")
        ids.add(case_id)
        if result.get("status") != "READY" or result.get("tool") != tool:
            fail(f"TypeScript case {case_id} did not freshly execute the requested tool")
        expected = normalized(invoke(tool, args, sdk))
        compared = compare(result["data"]["values"], expected, case_id)
        if result["data"].get("units") != UNITS[tool]:
            fail(f"Tool units do not match the Python SDK contract in {case_id}")
        unit_checks += len(UNITS[tool])
        if tool == "simulate_methane":
            if result["data"].get("volumeBasis") != args["volumeBasis"]:
                fail(f"Gas volume reference was not preserved in {case_id}")
            if result["data"].get("scientificStatus") != "OPEN_REFERENCE_DISCREPANCY":
                fail(f"Scientific reference status was lost in {case_id}")
        if tool in WATER_TOOLS and result["data"].get("scientificStatus") != "CONCEPTUAL_NOT_HELP":
            fail(f"Conceptual water-model limitation was lost in {case_id}")
        if tool in MRF_TOOLS and result["data"].get("scientificStatus") != "CONCEPTUAL_MRF":
            fail(f"Conceptual MRF-model limitation was lost in {case_id}")
        if tool in AD_TOOLS and result["data"].get("scientificStatus") != "CONCEPTUAL_STEADY_DAILY_AD":
            fail(f"Conceptual AD limitation was lost in {case_id}")
        if tool in WTE_TOOLS and result["data"].get("scientificStatus") != "CONCEPTUAL_COMPLETE_OXIDATION":
            fail(f"Conceptual WtE limitation was lost in {case_id}")
        scalars += compared
        rows.append({"id": case_id, "tool": tool, "status": "PASS", "scalars": compared})
    report = {
        "schemaVersion": "openenviro-connect-python-parity-v1", "status": "PASS",
        "cases": len(rows), "passed": len(rows), "scalars": scalars,
        "unitChecks": unit_checks, "tools": sorted(TOOLS),
        "absoluteTolerance": ABSOLUTE_TOLERANCE, "relativeTolerance": RELATIVE_TOLERANCE,
        "sdkOrigin": str(origin), "networkDuringRuntime": False,
        "results": rows,
    }
    with options.output.open("x", encoding="utf-8", newline="\n") as stream:
        json.dump(report, stream, ensure_ascii=False, indent=2, allow_nan=False)
        stream.write("\n")
    print(json.dumps({key: report[key] for key in ("status", "cases", "passed", "scalars", "unitChecks")}))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (ValueError, KeyError, TypeError, ImportError, OSError) as error:
        print(json.dumps({"status": "FAIL", "error": str(error)}, ensure_ascii=False), file=sys.stderr)
        raise SystemExit(1)
