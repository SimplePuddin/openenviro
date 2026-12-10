# E04.03: separate pyrolysis and gasification declared-yield screenings

Status: implementation and synthetic balance evidence only. No measured plant validation, equilibrium/kinetics solver, design or regulatory approval.

## Why these are separate from incineration

The [US Department of Energy thermochemical conversion overview](https://www.energy.gov/cmei/fuels/thermochemical-conversion-processes) distinguishes oxygen-free thermal decomposition from partial oxidation or reforming with a gasifying agent. The [DOE biomass gasification overview](https://www.energy.gov/cmei/fuels/hydrogen-production-biomass-gasification) describes synthesis gas as variable with feed and process conditions. These sources motivate the distinct boundaries, **not numerical performance assumptions**. Neither model calls the complete-oxidation WtE solver. No default conversion, temperature, residence time, heating value, species yield, heat requirement, or downstream use is inferred from these sources.

## Input contract and basis

Public TypeScript [thermalConversion.ts](../../packages/core/src/thermalConversion.ts), independent Python [thermal_conversion.py](../../packages/python/src/openenviro/thermal_conversion.py). `calculatePyrolysis` / `calculate_pyrolysis` and `calculateGasification` / `calculate_gasification` take separate, exact-field objects. See [seven synthetic reference vectors](thermal-reference-vectors.json) for complete example inputs. Explicit zero is valid where stated; omitted or extra fields and numeric strings are rejected. The examples are algebraic teaching cases, not suggested plant settings or representative MSW performance.

- Feed: requested wet kg/calendar day, wet-basis water mass fraction, dry fractions of C, H, O, N, S, Cl and inert ash (sum to one), declared dry LHV in MJ/kg dry matter, and source declaration.
- Operating scope: capacity in wet kg/hour, scheduled hours per calendar day and availability fraction; delivered thermal energy in MJ/kg processed wet waste; imported electricity in kWh/kg processed wet waste. Every source is explicit (`SYNTHETIC`, `ASSUMPTION`, `PUBLISHED`, `MEASURED`, with nonempty citation). A declaration is not verified provenance.
- Product masses are elemental kg **per kg of processed wet waste**, not fractions of dry feed or of a product. Product chemical energy is independently declared MJ **per kg of processed wet waste**, not MJ/kg of product. This deliberately avoids deriving an LHV from elemental composition or silently mixing reference bases. All declared product energies use the same LHV reference basis. Include steam heating and any other delivered thermal energy within the thermal declaration. Electrical demand is separately reported; no assumed conversion of electricity to delivered heat.
- Pyrolysis: four required product rows (`char`, `organicCondensate`, `noncondensableGas`, `aqueous`). Indirect process boundary, no added oxygen, steam, carrier or purge gas. Input moisture remains in the element inventory. Elemental data do not identify individual molecules, phase water or product quality.
- Gasification: explicit added oxygen, nitrogen and steam kg/kg processed wet waste with source; separate `solidResidue`, `tar`, `aqueous`, and `rawGas`. Raw gas requires all ten declared species CO, H2, CO2, CH4, N2, H2O, H2S, NH3, HCl, O2 in kg/kg processed wet waste, zero if absent. No unspecified gas species are folded into a default fraction. CO2-agent gasification, additional inert gases, other hydrocarbons, and other gas contaminants are outside this version; incompatible data must not be forced into the contract.

## Equations and constraints

Let requested wet daily mass be Q, capacity c, hours h, availability a, and wet moisture w. Processed P=min(Q,c*h*a), bypass Q-P. Dry mass P*(1-w), moisture P*w. There is no implicit annual scaling, and no startup/idle or standby agent use. All per-unit declarations must be valid even when P=0.

For each element e, input per kg processed wet waste is (1-w)*dry[e] plus the H or O contribution from moisture using H mass fraction 2.016/18.016, O fraction 16/18.016. For gasification, add declared molecular oxygen to O, nitrogen to N, and steam to H/O with the same water fractions. Molecular masses use the existing OpenEnviro rounded convention (C 12.01, H 1.008, O 16, N 14.01, S 32.06, Cl 35.45 kg/kmol). These are arithmetic conventions, not measured feed composition.

For each gas species j with mass g_j, molecular mass M_j and element atom count n_(j,e), calculate gas element mass as sum(g_j*n_(j,e)*A_e/M_j). Dry gas kmol/day is P*sum(g_j/M_j) excluding H2O; dry mole fractions divide by that dry mole total. CO+H2 dry mole fraction and raw gas carbon fraction are reported from declared species, not predicted yields. Gasification requires carbon feed, CO or H2 in declared gas, and explicit oxygen and/or steam; reference complete-oxidation oxygen per unit wet feed is (1-w)*32*(C/12.01+(H/1.008-Cl/35.45)/4+S/32.06-O/32). The expression assumes chlorine consumes hydrogen as HCl, C to CO2 and S to SO2, and is only a reference for substoichiometric classification. Reject insufficient reference hydrogen, nonpositive oxygen demand or added oxygen at/above this reference. This reference is not a computed gasifier setting or operating recommendation.

Every element must close across all declared products with relative tolerance 1e-10, including ash and chlorine (zero inventory must remain zero). No automatically balanced "loss" product. Total mass is checked separately. Signed residuals are reported as arithmetic differences, not inferred leakage. Python uses ordered addition matching TypeScript to avoid compensated-summation differences in tiny residuals at very large daily masses. All output masses scale by P; ratios with zero denominator or zero throughput are null. No negative rates, nonfinite values, unknown fields, unknown species or implicit sources. Input bounds are numerical safeguards, not equipment limits.

The feed chemical ledger in kWh/day is P*(1-w)*dryLhv/3.6, delivered heat P*declaredHeat/3.6, product chemical energy P*sum(declaredProductEnergy)/3.6. Product energy may not exceed feed chemical energy plus delivered heat beyond relative rounding tolerance. Difference is `unallocatedLhvLedgerKwhPerDay`, **not** a measured or calculated physical heat loss. Imported electricity P*declaredElectricity is reported separately; product-to-feed chemical ratio may exceed one if heat is imported. This LHV ledger is a screening consistency check, not a first-law enthalpy closure, equilibrium prediction, latent/sensible heat model, or net electrical generation calculation. The caller is responsible for comparable LHV declarations and physical plausibility of all supplied product masses/energies; passing conservation does not establish chemical feasibility or product quality. No emissions, credits, heat recovery, gas cleanup, safety design, capex, or regulatory compliance are inferred.

## Portable record and independent checks

The [TypeScript record](../../packages/core/src/thermalRecord.ts) and [Python record](../../packages/python/src/openenviro/thermal_record.py) provide detached `openenviro-thermal-record-v1` JSON, explicit technology and source fingerprint. `replayThermalRecord(text)` / `replay_thermal_record(text)` verify the strict bounded JSON and recalculate the entire result; authenticity is not established. Duplicate keys, nonfinite values, invalid UTF-8 at CLI boundary, excess size/depth and forged results are rejected. The previous AD bounded parser/replay numeric policy is reused unchanged. The record is not a V10 `.openenviro` archive and does not write live state or link a city stream.

From a source checkout with Node 24 and Python 3.11+:

```sh
node tools/thermal/thermal_cli.mjs make pyrolysis < input.json > thermal.json
python tools/thermal/thermal_cli.py replay < thermal.json
python tools/thermal/verify_thermal.py --out evidence/thermal-parity.json
```

The CLI reads bounded UTF-8 stdin and emits JSON stdout; the programs themselves never write files or publish. Shell redirection is the caller's choice. `verify_thermal.py` runs direct cross-language record generation/replay and independent mass/energy checks, plus real single-record CLI processes for both families. Installed SDK tests exercise all seven reference cases. No inference of real plant performance, downstream routes, annual diversion, sales, climate or energy credit is made. Main UI, Connect/MCP/Skill, project integration and externally reviewed yield data remain open.
