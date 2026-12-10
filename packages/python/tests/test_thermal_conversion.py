"""Independent synthetic references; also run against the installed wheel."""
import copy
import json
import math
from pathlib import Path
import unittest
from openenviro import calculate_pyrolysis, calculate_gasification, make_thermal_record, replay_thermal_record, parse_thermal_json, ValidationError
from openenviro.thermal_conversion import ELEMENTS

VECTORS = json.loads(r'''{
  "schemaVersion": "openenviro-thermal-reference-vectors-v1",
  "scope": "HAND_CALCULATED_SYNTHETIC",
  "vectors": [
    {
      "id": "pyrolysis-wet-capacity",
      "operation": "pyrolysis",
      "input": {
        "feed": {
          "requestedWetKgPerDay": 1000,
          "moistureFraction": 0.2,
          "dry": {
            "C": 0.5,
            "H": 0.05,
            "O": 0.35,
            "N": 0.02,
            "S": 0.01,
            "Cl": 0.01,
            "ash": 0.06
          },
          "dryLhvMjPerKg": 18,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "operation": {
          "capacityWetKgPerHour": 50,
          "scheduledHoursPerDay": 10,
          "availabilityFraction": 0.8,
          "deliveredHeatMjPerKgWetFeed": 2,
          "auxElectricKwhPerKgWetFeed": 0.1,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "yieldSource": {
          "kind": "SYNTHETIC",
          "citation": "Independent synthetic algebra example; not observed plant data"
        },
        "products": {
          "char": {
            "elementsKgPerKgWetFeed": {
              "C": 0.2,
              "H": 0.008,
              "O": 0.02,
              "N": 0.006,
              "S": 0.003,
              "Cl": 0.001,
              "ash": 0.048
            },
            "chemicalEnergyMjPerKgWetFeed": 6
          },
          "organicCondensate": {
            "elementsKgPerKgWetFeed": {
              "C": 0.15,
              "H": 0.02,
              "O": 0.1,
              "N": 0.002,
              "S": 0.002,
              "Cl": 0.002,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 5
          },
          "noncondensableGas": {
            "elementsKgPerKgWetFeed": {
              "C": 0.05,
              "H": 0.012,
              "O": 0.16,
              "N": 0.008,
              "S": 0.003,
              "Cl": 0.005,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 2
          },
          "aqueous": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0.022380106571936058,
              "O": 0.17761989342806397,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          }
        }
      },
      "expected": {
        "throughput.processedWetKgPerDay": 400,
        "throughput.bypassWetKgPerDay": 600,
        "throughput.dryFeedKgPerDay": 320,
        "throughput.feedWaterKgPerDay": 80,
        "throughput.agentKgPerDay": 0,
        "mass.inputKgPerDay": 400,
        "mass.productKgPerDay": 400,
        "products.char.massKgPerDay": 114.4,
        "products.organicCondensate.massKgPerDay": 110.4,
        "products.noncondensableGas.massKgPerDay": 95.2,
        "products.aqueous.massKgPerDay": 80,
        "products.char.elementsKgPerDay.ash": 19.2,
        "energy.feedChemicalKwhPerDay": 1600,
        "energy.deliveredHeatKwhPerDay": 222.22222222222223,
        "energy.productChemicalKwhPerDay": 1444.4444444444443,
        "energy.unallocatedLhvLedgerKwhPerDay": 377.77777777777777,
        "energy.importedElectricKwhPerDay": 40,
        "carbonToProductsFraction.char": 0.5
      }
    },
    {
      "id": "pyrolysis-idle",
      "operation": "pyrolysis",
      "input": {
        "feed": {
          "requestedWetKgPerDay": 1000,
          "moistureFraction": 0.2,
          "dry": {
            "C": 0.5,
            "H": 0.05,
            "O": 0.35,
            "N": 0.02,
            "S": 0.01,
            "Cl": 0.01,
            "ash": 0.06
          },
          "dryLhvMjPerKg": 18,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "operation": {
          "capacityWetKgPerHour": 50,
          "scheduledHoursPerDay": 10,
          "availabilityFraction": 0,
          "deliveredHeatMjPerKgWetFeed": 2,
          "auxElectricKwhPerKgWetFeed": 0.1,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "yieldSource": {
          "kind": "SYNTHETIC",
          "citation": "Independent synthetic algebra example; not observed plant data"
        },
        "products": {
          "char": {
            "elementsKgPerKgWetFeed": {
              "C": 0.2,
              "H": 0.008,
              "O": 0.02,
              "N": 0.006,
              "S": 0.003,
              "Cl": 0.001,
              "ash": 0.048
            },
            "chemicalEnergyMjPerKgWetFeed": 6
          },
          "organicCondensate": {
            "elementsKgPerKgWetFeed": {
              "C": 0.15,
              "H": 0.02,
              "O": 0.1,
              "N": 0.002,
              "S": 0.002,
              "Cl": 0.002,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 5
          },
          "noncondensableGas": {
            "elementsKgPerKgWetFeed": {
              "C": 0.05,
              "H": 0.012,
              "O": 0.16,
              "N": 0.008,
              "S": 0.003,
              "Cl": 0.005,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 2
          },
          "aqueous": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0.022380106571936058,
              "O": 0.17761989342806397,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          }
        }
      },
      "expected": {
        "throughput.processedWetKgPerDay": 0,
        "throughput.bypassWetKgPerDay": 1000,
        "mass.inputKgPerDay": 0,
        "energy.productChemicalKwhPerDay": 0,
        "energy.productToFeedChemicalRatio": null,
        "carbonToProductsFraction": null
      }
    },
    {
      "id": "pyrolysis-water-only",
      "operation": "pyrolysis",
      "input": {
        "feed": {
          "requestedWetKgPerDay": 100,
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
          "dryLhvMjPerKg": 0,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "operation": {
          "capacityWetKgPerHour": 1000,
          "scheduledHoursPerDay": 24,
          "availabilityFraction": 1,
          "deliveredHeatMjPerKgWetFeed": 0,
          "auxElectricKwhPerKgWetFeed": 0.1,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "yieldSource": {
          "kind": "SYNTHETIC",
          "citation": "Independent synthetic algebra example; not observed plant data"
        },
        "products": {
          "char": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          },
          "organicCondensate": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          },
          "noncondensableGas": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          },
          "aqueous": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0.1119005328596803,
              "O": 0.8880994671403198,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          }
        }
      },
      "expected": {
        "throughput.dryFeedKgPerDay": 0,
        "throughput.feedWaterKgPerDay": 100,
        "products.aqueous.massKgPerDay": 100,
        "energy.productToFeedChemicalRatio": null,
        "carbonToProductsFraction": null
      }
    },
    {
      "id": "gasification-one-kmol-steam",
      "operation": "gasification",
      "input": {
        "feed": {
          "requestedWetKgPerDay": 12.01,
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
          "dryLhvMjPerKg": 30,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "operation": {
          "capacityWetKgPerHour": 1000,
          "scheduledHoursPerDay": 24,
          "availabilityFraction": 1,
          "deliveredHeatMjPerKgWetFeed": 8,
          "auxElectricKwhPerKgWetFeed": 0.1,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "yieldSource": {
          "kind": "SYNTHETIC",
          "citation": "Independent synthetic algebra example; not observed plant data"
        },
        "agent": {
          "oxygenKgPerKgWetFeed": 0,
          "nitrogenKgPerKgWetFeed": 0,
          "steamKgPerKgWetFeed": 1.500083263946711,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "products": {
          "solidResidue": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          },
          "tar": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          },
          "aqueous": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          },
          "rawGas": {
            "speciesKgPerKgWetFeed": {
              "CO": 2.332223147377186,
              "H2": 0.1678601165695254,
              "CO2": 0,
              "CH4": 0,
              "N2": 0,
              "H2O": 0,
              "H2S": 0,
              "NH3": 0,
              "HCl": 0,
              "O2": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 35
          }
        }
      },
      "expected": {
        "throughput.processedWetKgPerDay": 12.01,
        "throughput.agentKgPerDay": 18.016,
        "mass.inputKgPerDay": 30.026,
        "products.rawGas.massKgPerDay": 30.026,
        "gasification.rawGasSpeciesKgPerDay.CO": 28.01,
        "gasification.rawGasSpeciesKgPerDay.H2": 2.016,
        "gasification.referenceCompleteOxidationOxygenKgPerDay": 32,
        "gasification.oxygenEquivalenceRatio": 0,
        "gasification.dryGasKmolPerDay": 2,
        "gasification.dryGasMoleFractions.CO": 0.5,
        "gasification.dryGasMoleFractions.H2": 0.5,
        "gasification.coPlusH2DryMoleFraction": 1,
        "gasification.rawGasCarbonFraction": 1,
        "energy.productChemicalKwhPerDay": 116.76388888888887,
        "energy.unallocatedLhvLedgerKwhPerDay": 10.008333333333333
      }
    },
    {
      "id": "gasification-oxygen-nitrogen",
      "operation": "gasification",
      "input": {
        "feed": {
          "requestedWetKgPerDay": 24.02,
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
          "dryLhvMjPerKg": 30,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "operation": {
          "capacityWetKgPerHour": 1000,
          "scheduledHoursPerDay": 24,
          "availabilityFraction": 1,
          "deliveredHeatMjPerKgWetFeed": 0,
          "auxElectricKwhPerKgWetFeed": 0.1,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "yieldSource": {
          "kind": "SYNTHETIC",
          "citation": "Independent synthetic algebra example; not observed plant data"
        },
        "agent": {
          "oxygenKgPerKgWetFeed": 1.3322231473771857,
          "nitrogenKgPerKgWetFeed": 1.1665278934221481,
          "steamKgPerKgWetFeed": 0,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "products": {
          "solidResidue": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          },
          "tar": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          },
          "aqueous": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          },
          "rawGas": {
            "speciesKgPerKgWetFeed": {
              "CO": 2.332223147377186,
              "H2": 0,
              "CO2": 0,
              "CH4": 0,
              "N2": 1.1665278934221481,
              "H2O": 0,
              "H2S": 0,
              "NH3": 0,
              "HCl": 0,
              "O2": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 20
          }
        }
      },
      "expected": {
        "gasification.oxygenKgPerDay": 32,
        "gasification.nitrogenKgPerDay": 28.02,
        "gasification.steamKgPerDay": 0,
        "gasification.oxygenEquivalenceRatio": 0.5,
        "gasification.dryGasKmolPerDay": 3,
        "gasification.dryGasMoleFractions.CO": 0.6666666666666666,
        "gasification.dryGasMoleFractions.N2": 0.3333333333333333,
        "gasification.coPlusH2DryMoleFraction": 0.6666666666666666,
        "mass.inputKgPerDay": 84.04,
        "mass.productKgPerDay": 84.04,
        "energy.unallocatedLhvLedgerKwhPerDay": 66.72222222222221
      }
    },
    {
      "id": "gasification-idle",
      "operation": "gasification",
      "input": {
        "feed": {
          "requestedWetKgPerDay": 0,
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
          "dryLhvMjPerKg": 30,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "operation": {
          "capacityWetKgPerHour": 1000,
          "scheduledHoursPerDay": 24,
          "availabilityFraction": 1,
          "deliveredHeatMjPerKgWetFeed": 0,
          "auxElectricKwhPerKgWetFeed": 0.1,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "yieldSource": {
          "kind": "SYNTHETIC",
          "citation": "Independent synthetic algebra example; not observed plant data"
        },
        "agent": {
          "oxygenKgPerKgWetFeed": 1.3322231473771857,
          "nitrogenKgPerKgWetFeed": 1.1665278934221481,
          "steamKgPerKgWetFeed": 0,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "products": {
          "solidResidue": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          },
          "tar": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          },
          "aqueous": {
            "elementsKgPerKgWetFeed": {
              "C": 0,
              "H": 0,
              "O": 0,
              "N": 0,
              "S": 0,
              "Cl": 0,
              "ash": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          },
          "rawGas": {
            "speciesKgPerKgWetFeed": {
              "CO": 2.332223147377186,
              "H2": 0,
              "CO2": 0,
              "CH4": 0,
              "N2": 1.1665278934221481,
              "H2O": 0,
              "H2S": 0,
              "NH3": 0,
              "HCl": 0,
              "O2": 0
            },
            "chemicalEnergyMjPerKgWetFeed": 20
          }
        }
      },
      "expected": {
        "throughput.processedWetKgPerDay": 0,
        "gasification.oxygenEquivalenceRatio": null,
        "gasification.dryGasMoleFractions": null,
        "gasification.coPlusH2DryMoleFraction": null,
        "gasification.rawGasCarbonFraction": null,
        "energy.productChemicalKwhPerDay": 0
      }
    },
    {
      "id": "gasification-mixed-species",
      "operation": "gasification",
      "input": {
        "feed": {
          "requestedWetKgPerDay": 746.4245999999998,
          "moistureFraction": 0,
          "dry": {
            "C": 0.5092945757682692,
            "H": 0.046955319169004896,
            "O": 0.3256604815428152,
            "N": 0.020129293702270804,
            "S": 0.02147571234924466,
            "Cl": 0.009498615131387687,
            "ash": 0.06698600233700766
          },
          "dryLhvMjPerKg": 20,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "operation": {
          "capacityWetKgPerHour": 1000,
          "scheduledHoursPerDay": 24,
          "availabilityFraction": 1,
          "deliveredHeatMjPerKgWetFeed": 4,
          "auxElectricKwhPerKgWetFeed": 0.1,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "yieldSource": {
          "kind": "SYNTHETIC",
          "citation": "Independent synthetic algebra example; not observed plant data"
        },
        "agent": {
          "oxygenKgPerKgWetFeed": 0.05358880186960613,
          "nitrogenKgPerKgWetFeed": 0.026794400934803064,
          "steamKgPerKgWetFeed": 0.013397200467401532,
          "source": {
            "kind": "SYNTHETIC",
            "citation": "Independent synthetic algebra example; not observed plant data"
          }
        },
        "products": {
          "solidResidue": {
            "elementsKgPerKgWetFeed": {
              "C": 0.24114960841322758,
              "H": 0.0,
              "O": 0.0,
              "N": 0.0,
              "S": 0.0,
              "Cl": 0.0,
              "ash": 0.06698600233700766
            },
            "chemicalEnergyMjPerKgWetFeed": 4
          },
          "tar": {
            "elementsKgPerKgWetFeed": {
              "C": 0.026794400934803064,
              "H": 0.006698600233700766,
              "O": 0.020095800701102298,
              "N": 0.0,
              "S": 0.0,
              "Cl": 0.0,
              "ash": 0.0
            },
            "chemicalEnergyMjPerKgWetFeed": 1
          },
          "aqueous": {
            "elementsKgPerKgWetFeed": {
              "C": 0.0,
              "H": 0.0029983077422603786,
              "O": 0.023796093192542687,
              "N": 0.0,
              "S": 0.0,
              "Cl": 0.0,
              "ash": 0.0
            },
            "chemicalEnergyMjPerKgWetFeed": 0
          },
          "rawGas": {
            "speciesKgPerKgWetFeed": {
              "CO": 0.3752555850919169,
              "H2": 0.013504378071140745,
              "CO2": 0.11792215851406829,
              "CH4": 0.06447536696941662,
              "N2": 0.037538955709659094,
              "H2O": 0.04827279272414119,
              "H2S": 0.02282615015635873,
              "NH3": 0.011410395638085885,
              "HCl": 0.0097687026928105,
              "O2": 0.00428710414956849
            },
            "chemicalEnergyMjPerKgWetFeed": 8
          }
        }
      },
      "expected": {
        "mass.inputKgPerDay": 816.4245999999999,
        "mass.productKgPerDay": 816.4245999999999,
        "products.solidResidue.massKgPerDay": 230,
        "products.tar.massKgPerDay": 40,
        "products.aqueous.massKgPerDay": 20,
        "gasification.rawGasSpeciesKgPerDay.CO": 280.1,
        "gasification.rawGasSpeciesKgPerDay.HCl": 7.2916,
        "gasification.dryGasKmolPerDay": 22.3,
        "gasification.coPlusH2DryMoleFraction": 0.6726457399103138,
        "gasification.rawGasCarbonFraction": 0.47389188478232275,
        "energy.unallocatedLhvLedgerKwhPerDay": 2280.7418333333326
      }
    }
  ]
}''')


def close(a,b):
    return math.isfinite(a) and abs(a-b)<=1e-7+1e-10*max(abs(a),abs(b))


def compute(row):
    return (calculate_pyrolysis if row['operation']=='pyrolysis' else calculate_gasification)(row['input'])


class ThermalTests(unittest.TestCase):
    def test_fixture_identity(self):
        for parent in Path(__file__).resolve().parents:
            p=parent/'docs/models/thermal-reference-vectors.json'
            if p.is_file():
                self.assertEqual(json.loads(p.read_text(encoding='utf-8')),VECTORS)
                break
        self.assertEqual(len(VECTORS['vectors']),7)

    def test_hand_vectors(self):
        for row in VECTORS['vectors']:
            with self.subTest(row=row['id']):
                r=compute(row)
                for path,expected in row['expected'].items():
                    actual=r
                    for key in path.split('.'):actual=actual[key]
                    if type(expected) in (int,float):self.assertTrue(close(actual,expected),f'{path}: {actual} != {expected}')
                    else:self.assertEqual(actual,expected)

    def test_scaled_inventories(self):
        for row in VECTORS['vectors']:
            for requested,capacity,avail in [(0,1,1),(.125,5,.25),(10000,10,.65),(1e9,1e9,1)]:
                with self.subTest(row=row['id'],requested=requested):
                    x=copy.deepcopy(row);i=x['input'];i['feed']['requestedWetKgPerDay']=requested;i['operation']['capacityWetKgPerHour']=capacity;i['operation']['availabilityFraction']=avail
                    r=compute(x);t=r['throughput'];m=r['mass'];e=r['energy']
                    self.assertTrue(close(t['processedWetKgPerDay'],min(requested,capacity*i['operation']['scheduledHoursPerDay']*avail)))
                    for a,b in [(t['processedWetKgPerDay']+t['bypassWetKgPerDay'],requested),(m['inputKgPerDay'],t['processedWetKgPerDay']+t['agentKgPerDay']),(m['inputKgPerDay'],m['productKgPerDay']),(e['feedChemicalKwhPerDay']+e['deliveredHeatKwhPerDay'],e['productChemicalKwhPerDay']+e['unallocatedLhvLedgerKwhPerDay']),(e['importedElectricKwhPerDay'],t['processedWetKgPerDay']*i['operation']['auxElectricKwhPerKgWetFeed'])]:self.assertTrue(close(a,b))
                    for k in ELEMENTS:self.assertTrue(close(m['inputElementsKgPerDay'][k],m['productElementsKgPerDay'][k]))
                    if r['carbonToProductsFraction'] is not None:self.assertTrue(close(sum(r['carbonToProductsFraction'].values()),1))
                    if 'gasification' in r:
                        g=r['gasification'];self.assertTrue(close(sum(g['rawGasSpeciesKgPerDay'].values()),r['products']['rawGas']['massKgPerDay']))
                        if g['dryGasMoleFractions'] is not None:self.assertTrue(close(sum(g['dryGasMoleFractions'].values()),1));self.assertNotIn('H2O',g['dryGasMoleFractions'])

    def test_no_implicit_fields(self):
        for row in VECTORS['vectors']:
            for k in row['input']:
                x=copy.deepcopy(row);del x['input'][k]
                with self.subTest(row=row['id'],key=k),self.assertRaises(ValidationError):compute(x)

    def test_invalid_pyrolysis(self):
        for path,value in [('agent',{}),('feed.requestedWetKgPerDay',-1),('feed.requestedWetKgPerDay','1'),('feed.requestedWetKgPerDay',True),('feed.moistureFraction',1.1),('feed.dry.C',.7),('operation.scheduledHoursPerDay',25),('operation.availabilityFraction',float('nan')),('yieldSource.citation',''),('yieldSource.kind','FAKE'),('products.char.elementsKgPerKgWetFeed.Cl',0),('products.char.elementsKgPerKgWetFeed.ash',.1),('products.char.chemicalEnergyMjPerKgWetFeed',100)]:
            row=copy.deepcopy(VECTORS['vectors'][0]);self.mutate(row,path,value)
            with self.subTest(path=path,value=value),self.assertRaises(ValidationError):compute(row)

    def test_invalid_gasification(self):
        for path,value in [('agent.steamKgPerKgWetFeed',0),('agent.oxygenKgPerKgWetFeed',32/12.01),('agent.oxygenKgPerKgWetFeed','0'),('products.rawGas.speciesKgPerKgWetFeed.CO',1),('products.rawGas.speciesKgPerKgWetFeed.C2H6',1),('products.solidResidue.elementsKgPerKgWetFeed.Cl',1e-12),('agent.source.citation','\n'),('products.rawGas.chemicalEnergyMjPerKgWetFeed',300)]:
            row=copy.deepcopy(VECTORS['vectors'][3]);self.mutate(row,path,value)
            with self.subTest(path=path,value=value),self.assertRaises(ValidationError):compute(row)

    @staticmethod
    def mutate(row,path,value):
        keys=path.split('.');t=row['input']
        for key in keys[:-1]:t=t[key]
        t[keys[-1]]=value

    def test_detached_record(self):
        for row in VECTORS['vectors']:
            x=copy.deepcopy(row['input']);r=make_thermal_record(row['operation'],x);x['feed']['requestedWetKgPerDay']+=1
            self.assertNotEqual(r['input']['feed']['requestedWetKgPerDay'],x['feed']['requestedWetKgPerDay'])
            self.assertEqual(replay_thermal_record(json.dumps(r))['status'],'REPLAY_VERIFIED')
            self.assertEqual(replay_thermal_record(json.dumps(r))['authenticity'],'NOT_ESTABLISHED')

    def test_tampered_record(self):
        row=VECTORS['vectors'][0]
        for key in ('schemaVersion','modelFingerprint','operation','result','input','extra'):
            r=make_thermal_record(row['operation'],row['input'])
            if key=='result':r['result']['mass']['inputKgPerDay']+=1
            elif key=='input':r['input']['feed']['requestedWetKgPerDay']=0
            else:r[key]='other'
            with self.subTest(key=key),self.assertRaises(ValidationError):replay_thermal_record(json.dumps(r))

    def test_strict_json(self):
        for raw in ('{"a":1,"a":2}','{"x":1e999}','[1,]',' '*524289,'['*42+'0'+']'*42):
            with self.assertRaises(ValidationError):parse_thermal_json(raw)

    def test_no_mutation(self):
        for row in VECTORS['vectors']:
            original=copy.deepcopy(row);compute(row);self.assertEqual(row,original)

    def test_invalid_dispatch(self):
        with self.assertRaises(ValidationError):make_thermal_record('other',VECTORS['vectors'][0]['input'])


if __name__=='__main__':unittest.main()
