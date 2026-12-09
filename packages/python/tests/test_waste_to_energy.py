"""Independent formula checks for the public WtE calculation and replay SDK."""
import copy
import json
import math
from pathlib import Path
import unittest
from openenviro.waste_to_energy import calculate_waste_to_energy
from openenviro.wte_record import make_wte_record,replay_wte_record,parse_wte_json

# Self-contained source-distribution test vectors; check equality when the full repo exists.
VECTORS = json.loads(r'''{
  "schemaVersion": "openenviro-wte-reference-vectors-v1",
  "scope": "HAND_CALCULATED_SYNTHETIC",
  "vectors": [
    {
      "id": "one-kmol-carbon",
      "input": {
        "feeds": [
          {
            "id": "carbon",
            "wetKgPerDay": 12.01,
            "moistureFraction": 0,
            "dry": {
              "C": 1,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "fossilCarbonFraction": 1,
            "heatingValue": {
              "basis": "DRY_LHV",
              "mjPerKg": 30
            },
            "source": {
              "kind": "SYNTHETIC",
              "citation": "Synthetic analytical teaching case; not measured plant data"
            }
          }
        ],
        "auxiliaryFuel": null,
        "capacityKgPerHour": 1000,
        "scheduledHoursPerDay": 10,
        "availabilityFraction": 1,
        "minimumWasteLhvMjPerKg": 6,
        "excessAirRatio": 1,
        "boilerEfficiency": 0.8,
        "electricFractionOfRecovered": 0.25,
        "heatFractionOfRecovered": 0.5,
        "heatUtilizationFraction": 0.5,
        "auxElectricKwhPerDay": 10,
        "flyAshFraction": 0.2,
        "flyAshCaptureFraction": 0.75,
        "calciumHydroxideKgPerDay": 0,
        "hclCaptureFraction": 0,
        "so2CaptureFraction": 0,
        "source": {
          "kind": "SYNTHETIC",
          "citation": "Synthetic analytical teaching case; not measured plant data"
        }
      },
      "expected": {
        "throughput.processedWetKgPerDay": 12.01,
        "combustion.theoreticalOxygenKgPerDay": 32,
        "combustion.rawGas.co2KgPerDay": 44.01,
        "combustion.fossilCo2KgPerDay": 44.01,
        "combustion.biogenicCo2KgPerDay": 0,
        "combustion.rawGas.oxygenKgPerDay": 0,
        "combustion.rawGas.nitrogenKgPerDay": 105.40857142857142,
        "cleaning.stackDryNm3PerDay": 106.73333333333333,
        "energy.wasteKwhPerDay": 100.08333333333333,
        "energy.netElectricKwhPerDay": 10.016666666666666,
        "energy.usefulHeatKwhPerDay": 20.016666666666666
      }
    },
    {
      "id": "one-kmol-methane-hhv",
      "input": {
        "feeds": [
          {
            "id": "methane",
            "wetKgPerDay": 16.042,
            "moistureFraction": 0,
            "dry": {
              "C": 0.7486597681087145,
              "H": 0.25134023189128535,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "fossilCarbonFraction": 0,
            "heatingValue": {
              "basis": "DRY_HHV",
              "mjPerKg": 55.5
            },
            "source": {
              "kind": "SYNTHETIC",
              "citation": "Synthetic analytical teaching case; not measured plant data"
            }
          }
        ],
        "auxiliaryFuel": null,
        "capacityKgPerHour": 1000,
        "scheduledHoursPerDay": 10,
        "availabilityFraction": 1,
        "minimumWasteLhvMjPerKg": 6,
        "excessAirRatio": 1.5,
        "boilerEfficiency": 0.8,
        "electricFractionOfRecovered": 0.25,
        "heatFractionOfRecovered": 0.5,
        "heatUtilizationFraction": 0.5,
        "auxElectricKwhPerDay": 10,
        "flyAshFraction": 0.2,
        "flyAshCaptureFraction": 0.75,
        "calciumHydroxideKgPerDay": 0,
        "hclCaptureFraction": 0,
        "so2CaptureFraction": 0,
        "source": {
          "kind": "SYNTHETIC",
          "citation": "Synthetic analytical teaching case; not measured plant data"
        }
      },
      "expected": {
        "combustion.theoreticalOxygenKgPerDay": 64,
        "combustion.rawGas.waterVaporKgPerDay": 36.032,
        "combustion.rawGas.oxygenKgPerDay": 32,
        "combustion.rawGas.co2KgPerDay": 44.01,
        "combustion.biogenicCo2KgPerDay": 44.01,
        "energy.wasteKwhPerDay": 222.87246000000005,
        "cleaning.stackDryNm3PerDay": 297.78600000000006
      }
    },
    {
      "id": "wet-capacity-and-cleaning",
      "input": {
        "feeds": [
          {
            "id": "mixed",
            "wetKgPerDay": 120,
            "moistureFraction": 0.6,
            "dry": {
              "C": 0.5,
              "H": 0.06,
              "O": 0.33,
              "N": 0.02,
              "S": 0.01,
              "Cl": 0.01,
              "ash": 0.07
            },
            "fossilCarbonFraction": 0.5,
            "heatingValue": {
              "basis": "DRY_LHV",
              "mjPerKg": 18
            },
            "source": {
              "kind": "SYNTHETIC",
              "citation": "Synthetic analytical teaching case; not measured plant data"
            }
          }
        ],
        "auxiliaryFuel": null,
        "capacityKgPerHour": 12,
        "scheduledHoursPerDay": 10,
        "availabilityFraction": 0.5,
        "minimumWasteLhvMjPerKg": 6,
        "excessAirRatio": 1.4,
        "boilerEfficiency": 0.8,
        "electricFractionOfRecovered": 0.25,
        "heatFractionOfRecovered": 0.5,
        "heatUtilizationFraction": 0.5,
        "auxElectricKwhPerDay": 10,
        "flyAshFraction": 0.2,
        "flyAshCaptureFraction": 0.75,
        "calciumHydroxideKgPerDay": 1,
        "hclCaptureFraction": 0.8,
        "so2CaptureFraction": 0.5,
        "source": {
          "kind": "SYNTHETIC",
          "citation": "Synthetic analytical teaching case; not measured plant data"
        }
      },
      "expected": {
        "throughput.processedWetKgPerDay": 60,
        "throughput.unprocessedWetKgPerDay": 60,
        "feeds.0.dryKgPerDay": 24,
        "energy.wasteLhvMjPerKgAsReceived": 5.7348,
        "energy.thresholdStatus": "BELOW_DECLARED_MINIMUM",
        "energy.wasteKwhPerDay": 95.57999999999998,
        "combustion.fossilCo2KgPerDay": 21.986677768526228,
        "cleaning.bottomAshKgPerDay": 1.3440000000000003,
        "cleaning.capturedFlyAshKgPerDay": 0.25200000000000006,
        "cleaning.stackDustKgPerDay": 0.08400000000000002,
        "cleaning.calciumHydroxideUsedKgPerDay": 0.47798197969779854,
        "cleaning.calciumChlorideKgPerDay": 0.3005328067700987,
        "cleaning.calciumSulfiteKgPerDay": 0.44967436057392385,
        "cleaning.reactionWaterKgPerDay": 0.16500964105560184,
        "cleaning.dryCleaningResidueKgPerDay": 1.5242251876462238
      }
    },
    {
      "id": "water-negative-lhv",
      "input": {
        "feeds": [
          {
            "id": "water",
            "wetKgPerDay": 1000,
            "moistureFraction": 1,
            "dry": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 1
            },
            "fossilCarbonFraction": 0,
            "heatingValue": {
              "basis": "AS_RECEIVED_LHV",
              "mjPerKg": -2.442
            },
            "source": {
              "kind": "SYNTHETIC",
              "citation": "Synthetic analytical teaching case; not measured plant data"
            }
          }
        ],
        "auxiliaryFuel": null,
        "capacityKgPerHour": 1000,
        "scheduledHoursPerDay": 10,
        "availabilityFraction": 1,
        "minimumWasteLhvMjPerKg": 6,
        "excessAirRatio": 1,
        "boilerEfficiency": 0.8,
        "electricFractionOfRecovered": 0.25,
        "heatFractionOfRecovered": 0.5,
        "heatUtilizationFraction": 0.5,
        "auxElectricKwhPerDay": 10,
        "flyAshFraction": 0.2,
        "flyAshCaptureFraction": 0.75,
        "calciumHydroxideKgPerDay": 0,
        "hclCaptureFraction": 0,
        "so2CaptureFraction": 0,
        "source": {
          "kind": "SYNTHETIC",
          "citation": "Synthetic analytical teaching case; not measured plant data"
        }
      },
      "expected": {
        "energy.wasteLhvMjPerKgAsReceived": -2.442,
        "energy.thermalDeficitKwhPerDay": 678.3333333333334,
        "energy.netElectricKwhPerDay": -10,
        "energy.recoveredKwhPerDay": 0,
        "combustion.rawGas.waterVaporKgPerDay": 1000,
        "cleaning.stackDryNm3PerDay": 0,
        "cleaning.idealSo2MgPerDryNm3": null
      }
    },
    {
      "id": "outage",
      "input": {
        "feeds": [
          {
            "id": "mixed",
            "wetKgPerDay": 120,
            "moistureFraction": 0.6,
            "dry": {
              "C": 0.5,
              "H": 0.06,
              "O": 0.33,
              "N": 0.02,
              "S": 0.01,
              "Cl": 0.01,
              "ash": 0.07
            },
            "fossilCarbonFraction": 0.5,
            "heatingValue": {
              "basis": "DRY_LHV",
              "mjPerKg": 18
            },
            "source": {
              "kind": "SYNTHETIC",
              "citation": "Synthetic analytical teaching case; not measured plant data"
            }
          }
        ],
        "auxiliaryFuel": null,
        "capacityKgPerHour": 12,
        "scheduledHoursPerDay": 10,
        "availabilityFraction": 0,
        "minimumWasteLhvMjPerKg": 6,
        "excessAirRatio": 1.4,
        "boilerEfficiency": 0.8,
        "electricFractionOfRecovered": 0.25,
        "heatFractionOfRecovered": 0.5,
        "heatUtilizationFraction": 0.5,
        "auxElectricKwhPerDay": 10,
        "flyAshFraction": 0.2,
        "flyAshCaptureFraction": 0.75,
        "calciumHydroxideKgPerDay": 0,
        "hclCaptureFraction": 0.8,
        "so2CaptureFraction": 0.5,
        "source": {
          "kind": "SYNTHETIC",
          "citation": "Synthetic analytical teaching case; not measured plant data"
        }
      },
      "expected": {
        "throughput.capacityWetKgPerDay": 0,
        "throughput.processedWetKgPerDay": 0,
        "throughput.unprocessedWetKgPerDay": 120,
        "energy.wasteLhvMjPerKgAsReceived": null,
        "energy.thresholdStatus": "NO_THROUGHPUT",
        "throughput.capacityUtilization": null,
        "energy.netElectricKwhPerDay": -10,
        "cleaning.stackDryNm3PerDay": 0,
        "balances.totalKgPerDay": 0
      }
    },
    {
      "id": "explicit-auxiliary-fuel",
      "input": {
        "feeds": [
          {
            "id": "water",
            "wetKgPerDay": 1000,
            "moistureFraction": 1,
            "dry": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 1
            },
            "fossilCarbonFraction": 0,
            "heatingValue": {
              "basis": "AS_RECEIVED_LHV",
              "mjPerKg": -2.442
            },
            "source": {
              "kind": "SYNTHETIC",
              "citation": "Synthetic analytical teaching case; not measured plant data"
            }
          }
        ],
        "auxiliaryFuel": {
          "id": "aux",
          "wetKgPerDay": 100,
          "moistureFraction": 0,
          "dry": {
            "C": 0.7486597681087145,
            "H": 0.25134023189128535,
            "O": 0,
            "N": 0,
            "S": 0,
            "Cl": 0,
            "ash": 0
          },
          "fossilCarbonFraction": 1,
          "heatingValue": {
            "basis": "AS_RECEIVED_LHV",
            "mjPerKg": 50
          },
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Synthetic analytical teaching case; not measured plant data"
          }
        },
        "capacityKgPerHour": 1000,
        "scheduledHoursPerDay": 10,
        "availabilityFraction": 1,
        "minimumWasteLhvMjPerKg": 6,
        "excessAirRatio": 1,
        "boilerEfficiency": 0.8,
        "electricFractionOfRecovered": 0.25,
        "heatFractionOfRecovered": 0.5,
        "heatUtilizationFraction": 0.5,
        "auxElectricKwhPerDay": 10,
        "flyAshFraction": 0.2,
        "flyAshCaptureFraction": 0.75,
        "calciumHydroxideKgPerDay": 0,
        "hclCaptureFraction": 0,
        "so2CaptureFraction": 0,
        "source": {
          "kind": "SYNTHETIC",
          "citation": "Synthetic analytical teaching case; not measured plant data"
        }
      },
      "expected": {
        "energy.wasteKwhPerDay": -678.3333333333334,
        "energy.auxFuelKwhPerDay": 1388.888888888889,
        "energy.signedChemicalKwhPerDay": 710.5555555555555,
        "energy.thermalDeficitKwhPerDay": 0,
        "energy.netElectricKwhPerDay": 132.11111111111111,
        "throughput.auxiliaryFuelWetKgPerDay": 100,
        "combustion.fossilCo2KgPerDay": 274.3423513277646
      }
    }
  ]
}
''')['vectors']
_FIXTURE = Path(__file__).resolve().parents[3]/'docs/models/wte-reference-vectors.json'
if _FIXTURE.is_file() and VECTORS != json.loads(_FIXTURE.read_text(encoding='utf-8'))['vectors']:
    raise ValueError('WtE test vector drift')

def fixture(): return copy.deepcopy(VECTORS[2]['input'])

def close(test,a,b):
    test.assertTrue(math.isfinite(a) and abs(a-b)<=1e-7+1e-10*max(abs(a),abs(b)),f'{a} != {b}')

class WteTests(unittest.TestCase):
    def test_reference_vectors(self):
        for v in VECTORS:
            with self.subTest(v=v['id']):
                r=calculate_waste_to_energy(v['input'])
                for key,expected in v['expected'].items():
                    actual=r
                    for k in key.split('.'): actual=actual[int(k)] if isinstance(actual,list) else actual[k]
                    if type(expected) in (int,float):close(self,actual,expected)
                    else:self.assertEqual(actual,expected)
    def test_explicit_lhv_bases(self):
        x=fixture(); f=x['feeds'][0];d=f['dry'];v=calculate_waste_to_energy(x)['energy']['wasteKwhPerDay']
        f['heatingValue']={'basis':'DRY_HHV','mjPerKg':18+2.442*(d['H']/1.008-d['Cl']/35.45)/2*18.016}
        close(self,calculate_waste_to_energy(x)['energy']['wasteKwhPerDay'],v)
        f['heatingValue']={'basis':'AS_RECEIVED_LHV','mjPerKg':18*(1-f['moistureFraction'])-2.442*f['moistureFraction']}
        close(self,calculate_waste_to_energy(x)['energy']['wasteKwhPerDay'],v)
    def test_mass_and_carbon(self):
        x=fixture();r=calculate_waste_to_energy(x);t=r['throughput'];c=r['combustion'];g=r['cleaning']
        close(self,t['requestedWetKgPerDay']+t['auxiliaryFuelWetKgPerDay']+c['dryAirKgPerDay']+x['calciumHydroxideKgPerDay'],t['unprocessedWetKgPerDay']+g['bottomAshKgPerDay']+g['dryCleaningResidueKgPerDay']+g['stackGasKgPerDay']+g['stackDustKgPerDay'])
        close(self,c['fossilCo2KgPerDay']+c['biogenicCo2KgPerDay'],c['rawGas']['co2KgPerDay'])
    def test_detached_replay(self):
        x=fixture();record=make_wte_record(x);x['feeds'][0]['wetKgPerDay']=0
        self.assertEqual(record['input']['feeds'][0]['wetKgPerDay'],120);self.assertEqual(replay_wte_record(record)['status'],'REPLAY_VERIFIED');self.assertEqual(replay_wte_record(record)['authenticity'],'NOT_ESTABLISHED')
    def test_forged_record(self):
        r=make_wte_record(fixture());r['result']['cleaning']['dryCleaningResidueKgPerDay']+=1
        with self.assertRaises(ValueError): replay_wte_record(r)
    def test_wrong_identity(self):
        r=make_wte_record(fixture());r['modelFingerprint']='other'
        with self.assertRaises(ValueError):replay_wte_record(r)
    def test_input_unchanged(self):
        x=fixture();before=copy.deepcopy(x);calculate_waste_to_energy(x);self.assertEqual(before,x)
    def test_bounded_parser(self):
        for v in ['{"x":1,"x":2}','1e999','NaN','[1,]','null false','['*41+'0'+']'*41,' '*524289]:
            with self.subTest(v=v[:30]),self.assertRaises(ValueError):parse_wte_json(v)
    def test_water_only_is_not_heat_source(self):
        x=copy.deepcopy(VECTORS[3]['input']);x['feeds'][0]['heatingValue']['mjPerKg']=1
        with self.assertRaises(ValueError):calculate_waste_to_energy(x)
    def test_insufficient_reagent(self):
        x=fixture();x['calciumHydroxideKgPerDay']=0
        with self.assertRaises(ValueError):calculate_waste_to_energy(x)
    def test_no_implicit_air(self):
        x=fixture();del x['excessAirRatio']
        with self.assertRaises(ValueError):calculate_waste_to_energy(x)
    def test_bad_energy_split(self):
        x=fixture();x['electricFractionOfRecovered']=.9;x['heatFractionOfRecovered']=.2
        with self.assertRaises(ValueError):calculate_waste_to_energy(x)
    def test_bad_chemistry(self):
        for dry in ({'C':0,'H':0,'O':1,'N':0,'S':0,'Cl':0,'ash':0},{'C':.5,'H':0,'O':0,'N':0,'S':0,'Cl':.5,'ash':0}):
            x=fixture();x['feeds'][0]['dry']=dry
            with self.assertRaises(ValueError):calculate_waste_to_energy(x)
    def test_bad_scalar(self):
        for value in (True,'20',float('nan'),float('inf'),-1,1e100,1e-16):
            x=fixture();x['capacityKgPerHour']=value
            with self.assertRaises(ValueError):calculate_waste_to_energy(x)
    def test_duplicate_id(self):
        x=fixture();x['feeds'].append(copy.deepcopy(x['feeds'][0]))
        with self.assertRaises(ValueError):calculate_waste_to_energy(x)
    def test_no_reagent_during_outage(self):
        x=fixture();x['availabilityFraction']=0
        with self.assertRaises(ValueError):calculate_waste_to_energy(x)

if __name__=='__main__': unittest.main()
