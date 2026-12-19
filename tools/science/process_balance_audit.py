"""Three separate synthetic screening fixtures for the source SDKs (Python 3.11+, Node 24).

The fixtures have different boundaries. Never add their gas, feed or energy together.
Molar masses use the project's rounded kg/kmol and 22.414 dry Nm3/kmol convention.
"""
import argparse
import json
import math
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
ABS, REL = 1e-10, 1e-13


def fixtures():
    # 4 C5H9O2N + 10 H2O -> 11 CH4 + 9 CO2 + 4 NH3.
    # 4 C5H11O2NS gives the same products plus 4 H2S, with the same water input.
    # These are algebraic test compositions, not estimates of waste properties.
    sample = dict(name="C5H9O2N", wet_mass=4, moisture_fraction=.5,
                  carbon_fraction=60.05/115.132, hydrogen_fraction=9.072/115.132,
                  oxygen_fraction=32/115.132, nitrogen_fraction=14.01/115.132,
                  biodegradation_fraction=460.528/2000)
    source = dict(kind="SYNTHETIC", citation="Four kmol/day atom balance, process_balance_audit.py")
    feed = dict(id="C5H11O2NS", wetKgPerDay=8000, totalSolidsFraction=.25, volatileFractionOfSolids=.8,
                degradableFractionOfVs=1193.664/1600, conversionFraction=.5, source=source,
                substrate=dict(C=60.05/149.208, H=11.088/149.208, O=32/149.208, N=14.01/149.208, S=32.06/149.208))
    ad = dict(feeds=[feed], source=source, addedWaterKgPerDay=1000, slurryDensityKgPerM3=1000,
              minHrtDays=20, maxOlrKgVsPerM3Day=5, workingVolumeFraction=.8, regime="MESOPHILIC",
              inletTempC=15, reactorTempC=35, slurryHeatCapacityKjPerKgK=4,
              heatLossKwhPerDay=10, auxElectricKwhPerDay=15, gasCaptureFraction=.8,
              chpFractionOfCaptured=.5, flareFractionOfCaptured=.25, chpDestructionFraction=.9,
              flareDestructionFraction=.8, methaneLhvKwhPerNm3=10, chpElectricEfficiency=.35,
              chpHeatEfficiency=.4, ammoniaRetainedFraction=.75, sulfideRetainedFraction=.25,
              cakeSolidsFraction=.8, cakeWaterFraction=.1, cakeSolutesFraction=.4)
    management = dict(collection_fraction=.8, cover_oxidation_fraction=.1, energy_fraction_of_collected=.75,
                      flare_destruction_fraction=.95, energy_destruction_fraction=.99)
    energy = dict(methane_lhv_mj_per_m3=36, electrical_efficiency=.4, thermal_recovery_efficiency=.35,
                  useful_heat_fraction=.5, parasitic_fraction=.1, availability_fraction=.5,
                  methane_destruction_fraction=.9, installed_capacity_kw=20)
    return dict(sample=sample, ad=ad, generated=100000, management=management, energy=energy)


PYTHON = """
import json, sys
sys.path.insert(0, 'packages/python/src')
from openenviro.anaerobic_digestion import calculate_anaerobic_digestion
from openenviro.landfill_gas import BuswellMaterial, calculate_buswell
from openenviro.methane import calculate_integrated_energy_recovery, MethaneManagementAssumptions, EnergyRecoveryAssumptions
f = json.load(sys.stdin)
landfill = calculate_integrated_energy_recovery(f['generated'], MethaneManagementAssumptions(**f['management']),
                                             EnergyRecoveryAssumptions(**f['energy']))
print(json.dumps(dict(buswell=calculate_buswell([BuswellMaterial(**f['sample'])]),
                      ad=calculate_anaerobic_digestion(f['ad']), landfill=landfill), allow_nan=False))
"""
NODE = """
import {readFileSync} from 'node:fs'
import {calculateAnaerobicDigestion} from './packages/core/src/anaerobicDigestion.ts'
import {calculateBuswell} from './packages/core/src/buswell.ts'
import {calculateIntegratedEnergyRecovery} from './packages/core/src/energyRecovery.ts'
const f = JSON.parse(readFileSync(0, 'utf8'))
console.log(JSON.stringify({buswell: calculateBuswell([f.sample]), ad: calculateAnaerobicDigestion(f.ad),
  landfill: calculateIntegratedEnergyRecovery(f.generated, f.management, f.energy)}))
"""


def camel(data):
    """Change SDK property spelling only. AD already uses the shared spelling."""
    def key(name):
        first, *rest = name.split("_")
        units = {"kw": "KW", "mj": "MJ", "mwh": "MWh", "chon": "CHON"}
        return first + "".join(units.get(word, word.title()) for word in rest)
    if isinstance(data, dict):
        return {key(k): camel(v) for k, v in data.items()}
    if isinstance(data, list):
        return [camel(x) for x in data]
    return data


def run_engines(inputs):
    def run(command, data):
        raw = subprocess.check_output(command, cwd=ROOT, input=json.dumps(data, allow_nan=False),
                                      encoding="utf-8", timeout=60)
        return json.loads(raw)
    return {"python": camel(run([sys.executable, "-I", "-B", "-c", PYTHON], inputs)),
            "typescript": run(["node", "--input-type=module", "-e", NODE], camel(inputs))}


def assess(results):
    """Use hand-calculated values and independent conservation, never solver error fields."""
    rows = []

    def group(path, unit, **expected):
        for name, target in expected.items():
            row = dict(field=path+"."+name, unit=unit, expected=target)
            for language in ("python", "typescript"):
                value = results[language]
                for part in row["field"].split("."):
                    value = value[part]
                if type(value) not in (int, float) or not math.isclose(value, target, rel_tol=REL, abs_tol=ABS):
                    raise ValueError(f"{language} {row['field']} expected {target} {unit}, got {value!r}")
                row[language] = value
            rows.append(row)

    group("buswell", "t/batch", totalWetMass=4, totalDryMass=2, biodegradableCHONMass=.460528,
          netWaterDemand=.18016, methaneMass=.176462, carbonDioxideMass=.39609, ammoniaMass=.068136)
    group("buswell", "Nm3/batch", methaneVolume=246.554, carbonDioxideVolume=201.726)
    group("buswell", "Nm3 CH4/Mg wet", methanePotential=61.6385)
    group("ad.feedTotals", "kg/day", wetKgPerDay=8000, slurryKgPerDay=9000, structuralSolidsKgPerDay=2000,
          freeWaterKgPerDay=7000, vsKgPerDay=1600, eligibleVsKgPerDay=1193.664, convertedVsKgPerDay=596.832)
    group("ad.gas", "kg/day", reactionWaterKgPerDay=180.16, methaneKgPerDay=176.462,
          carbonDioxideKgPerDay=396.09, ammoniaEquivalentKgPerDay=68.136, sulfideEquivalentKgPerDay=136.304)
    group("ad.gas", "Nm3/day", theoreticalMethaneNm3PerDay=493.108, methaneNm3PerDay=246.554,
          carbonDioxideNm3PerDay=201.726, totalDryCh4Co2Nm3PerDay=448.28)
    group("ad.digestate", "kg/day", structuralSolidsKgPerDay=1403.168, freeWaterKgPerDay=6819.84,
          retainedAmmoniaEquivalentKgPerDay=51.102, retainedSulfideEquivalentKgPerDay=34.076,
          separateAmmoniaEquivalentKgPerDay=17.034, separateSulfideEquivalentKgPerDay=102.228, wetKgPerDay=8308.186)
    group("ad.digestate.cake", "kg/day", wetKgPerDay=1838.5896)
    group("ad.digestate.liquid", "kg/day", wetKgPerDay=6469.5964)
    group("ad.methaneManagement", "Nm3 CH4/day", capturedNm3PerDay=197.2432, chpOxidizedNm3PerDay=88.75944,
          flareOxidizedNm3PerDay=39.44864, otherCapturedNm3PerDay=49.3108, slipNm3PerDay=19.72432, emittedNm3PerDay=69.03512)
    # Digester fuel basis is oxidized CHP methane. 9000 kg/day heated by 20 K requires 200 kWh/day.
    group("ad.energy", "kWh/day", chpFuelKwhPerDay=887.5944, grossElectricKwhPerDay=310.65804,
          grossHeatKwhPerDay=355.03776, unrecoveredChpKwhPerDay=221.8986, netElectricKwhPerDay=295.65804,
          totalHeatDemandKwhPerDay=210, netHeatKwhPerDay=145.03776)
    # Landfill efficiencies use delivered methane. 20 kW * 4380 h / (4 kWh/m3) = 21900 m3.
    group("landfill.energy", "m3 CH4/year", energyFeedMethane=60000, offlineMethane=30000,
          capacityLimitedMethane=8100, processedMethane=21900)
    group("landfill", "m3 CH4/year", methaneReroutedToFlare=38100)
    group("landfill.adjustedManagement.volumes", "m3 CH4/year", generatedMethane=100000, collectedMethane=80000,
          oxidizedMethane=2000, energyFeedMethane=21900, flareFeedMethane=58100, energyDestroyedMethane=19710,
          flareDestroyedMethane=55195, collectedSlipMethane=5095, emittedMethane=23095)
    group("landfill.energy", "MWh/year", fuelEnergyMWh=219, grossElectricityMWh=87.6,
          parasiticElectricityMWh=8.76, netElectricityMWh=78.84, usefulHeatMWh=38.325,
          unutilizedHeatMWh=38.325, unconvertedFuelEnergyMWh=54.75)
    return rows


def residuals(output):
    """Reconstruct terminal balances without adding intermediate flows twice."""
    b, d, l = output["buswell"], output["ad"], output["landfill"]
    t, g, p, m, e = (d[k] for k in ("feedTotals", "gas", "digestate", "methaneManagement", "energy"))
    v, power = l["adjustedManagement"]["volumes"], l["energy"]
    if (d["modelId"], d["modelVersion"]) != ("explicit-chons-ad-screening-v1", "1.0.0"):
        raise ValueError("Review the new digestion method against the fixed fixture")
    if "CAPTURED_OTHER_METHANE_FATE_UNASSIGNED" not in d["warnings"]:
        raise ValueError("Captured methane has an unassigned destination")
    ch4, co2 = g["methaneNm3PerDay"]/22.414, g["carbonDioxideNm3PerDay"]/22.414
    water = g["reactionWaterKgPerDay"]/18.016
    nh3 = (p["retainedAmmoniaEquivalentKgPerDay"]+p["separateAmmoniaEquivalentKgPerDay"])/17.034
    h2s = (p["retainedSulfideEquivalentKgPerDay"]+p["separateSulfideEquivalentKgPerDay"])/34.076
    b_ch4, b_co2 = b["methaneVolume"]/22.414, b["carbonDioxideVolume"]/22.414
    b_water, b_nh3 = b["netWaterDemand"]*1000/18.016, b["ammoniaMass"]*1000/17.034
    errors = {
        "buswell_t_batch": b["biodegradableCHONMass"]+b["netWaterDemand"]-b["methaneMass"]
                            -b["carbonDioxideMass"]-b["ammoniaMass"],
        "buswell_C_kmol_batch": 20-b_ch4-b_co2,
        "buswell_H_kmol_batch": 36+2*b_water-4*b_ch4-3*b_nh3,
        "buswell_O_kmol_batch": 8+b_water-2*b_co2,
        "buswell_N_kmol_batch": 4-b_nh3,
        "ad_C_kmol_day": 20-ch4-co2,
        "ad_H_kmol_day": 44+2*water-4*ch4-3*nh3-2*h2s,
        "ad_O_kmol_day": 8+water-2*co2,
        "ad_N_kmol_day": 4-nh3,
        "ad_S_kmol_day": 4-h2s,
        "ad_wet_kg_day": t["slurryKgPerDay"]-p["wetKgPerDay"]-g["methaneKgPerDay"]-g["carbonDioxideKgPerDay"]
                         -p["separateAmmoniaEquivalentKgPerDay"]-p["separateSulfideEquivalentKgPerDay"],
        "ad_water_kg_day": t["freeWaterKgPerDay"]-g["reactionWaterKgPerDay"]-p["freeWaterKgPerDay"],
        "ad_dry_kg_day": t["structuralSolidsKgPerDay"]-t["convertedVsKgPerDay"]-p["structuralSolidsKgPerDay"],
        "ad_split_kg_day": p["wetKgPerDay"]-p["cake"]["wetKgPerDay"]-p["liquid"]["wetKgPerDay"],
        "ad_CH4_Nm3_day": g["methaneNm3PerDay"]-m["chpOxidizedNm3PerDay"]-m["flareOxidizedNm3PerDay"]
                          -m["emittedNm3PerDay"]-m["otherCapturedNm3PerDay"],
        "ad_CHP_kWh_day": e["chpFuelKwhPerDay"]-e["grossElectricKwhPerDay"]-e["grossHeatKwhPerDay"]
                          -e["unrecoveredChpKwhPerDay"],
        "landfill_CH4_m3_year": v["generatedMethane"]-v["oxidizedMethane"]-v["energyDestroyedMethane"]
                                -v["flareDestroyedMethane"]-v["emittedMethane"],
        "landfill_CHP_MWh_year": power["fuelEnergyMWh"]-power["netElectricityMWh"]-power["parasiticElectricityMWh"]
                                 -power["usefulHeatMWh"]-power["unutilizedHeatMWh"]-power["unconvertedFuelEnergyMWh"],
    }
    for key, total in (("structuralSolids", "structuralSolids"), ("freeWater", "freeWater"),
                       ("ammoniaEquivalent", "retainedAmmoniaEquivalent"), ("sulfideEquivalent", "retainedSulfideEquivalent")):
        errors[f"ad_split_{key}_kg_day"] = p[total+"KgPerDay"]-p["cake"][key+"KgPerDay"]-p["liquid"][key+"KgPerDay"]
    for name, error in errors.items():
        if not math.isfinite(error) or abs(error) > ABS:
            raise ValueError(f"{name} residual {error!r} exceeds {ABS}")
    return errors


def audit():
    inputs = fixtures()
    results = run_engines(inputs)
    rows = assess(results)
    return dict(schemaVersion=1, status="PASS", scope="SYNTHETIC_SOURCE_BALANCES",
                externalValidation="NOT_PERFORMED", inputs=inputs,
                digestionModel={"id": results["python"]["ad"]["modelId"], "version": results["python"]["ad"]["modelVersion"]},
                residuals={lang: residuals(value) for lang, value in results.items()},
                boundaries=["Buswell batch potential", "Steady daily digestion with unassigned captured methane",
                            "Annual landfill CHP with unlimited flare capacity"],
                volumeBasis="Dry 0 C, 101.325 kPa. Landfill generation and LHV share one assumed basis.",
                tolerance=dict(absolute=ABS, relative=REL, rationale="Binary64 roundoff for fixed inputs up to 100000. "
                               "Allow several hundred machine epsilons relatively, and seven ulps at 100000 "
                               "for cancellation near zero. Residuals use the absolute limit only."),
                checksPerEngine=len(rows), checks=rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    report = audit()
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open("x", encoding="utf-8") as f:
        json.dump(report, f, indent=2, allow_nan=False)
        f.write("\n")
    print("PROCESS BALANCE PASS", report["checksPerEngine"], "fields per source engine, synthetic inputs")


if __name__ == "__main__":
    main()
