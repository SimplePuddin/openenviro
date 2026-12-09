# Independent anaerobic digestion screening (E03 / PR14)

**Model**: `explicit-chons-ad-screening-v1`, version 1.0.0. Conceptual steady daily-state mass/energy accounting. No field calibration, BMP assay, microbial kinetics, operating safety assessment, emissions permit, detailed digester construction or economic feasibility. This is not the LandGEM model. All examples are synthetic. Only source declarations are stored; the engine cannot attest that a citation is true.

## Inputs and method

Use kg/day for wet mass, structural solids, volatile solids (VS) and water. Fractions are 0–1. For each feed, TS = wet × total solids fraction; VS = TS × volatile fraction; eligible substrate = VS × degradable fraction; actually converted substrate = eligible × conversion fraction. Do not infer VS from wet mass or biodegradability. The CHONS composition is a mass fraction of eligible VS, not the whole wet feed. The five fractions must sum to one. It excludes other elements, biomass synthesis and ash reactions. The limiting assumptions and numeric bounds are in `anaerobicDigestion.ts` and `anaerobic_digestion.py`.

For C_a H_b O_c N_d S_e, the independently atom-balanced reaction uses coefficients

- CH4: a/2 + b/8 − c/4 − 3d/8 − e/4
- CO2: a/2 − b/8 + c/4 + 3d/8 + e/4
- H2O consumed: a − b/4 − c/2 + 3d/4 + e/2 (negative means water generated)
- NH3: d; H2S: e.

Here a–e are kmol atoms calculated from substrate mass and atomic weights (C 12.01, H 1.008, O 16, N 14.01, S 32.06 kg/kmol). Dry ideal CH4/CO2 volumes use 22.414 m³/kmol at 0 °C and 101.325 kPa. Theoretical volume uses eligible substrate; actual uses user-specified converted substrate. Negative gas coefficients and insufficient reaction-water inventory are rejected; near-zero floating cancellation is normalized. Nitrogen and sulfur products are **mass-equivalent bookkeeping**, not predicted dissolved speciation, pH, NH3 or H2S concentrations or occupational exposure. The user declares what portion remains in digestate. Gas methane fraction refers only to CH4+CO2.

Hydraulic flow = wet feed plus added water divided by declared slurry density. HRT minimum volume = flow × HRT; OLR minimum volume = VS / maximum OLR; working volume = larger of the two; gross volume = working volume / working-volume fraction. HRT and OLR bounds are screening constraints, not guarantees of performance or biological stability. Zero flow yields undefined ratios as null. Temperature band is explicitly mesophilic (30–40 °C) or thermophilic (50–65 °C); no temperature-derived conversion yield is supplied.

Methane management separately tracks uncaptured, CHP, flare and other captured gas; CHP and flare destruction efficiencies account for slip. Other captured gas has unassigned fate, not zero emissions. CHP energy = oxidized CHP methane × declared methane LHV. Electricity and useful heat fractions have sum ≤1. Net electricity subtracts auxiliary electricity. Heating demand = slurry mass × heat capacity × max(0,T_reactor−T_inlet)/3600 + declared heat loss. Net heat can be negative. Do not interpret deficits as guaranteed self-sufficiency. Digestate = unconverted structural solids + free water after reaction + declared retained NH3/H2S equivalents; cake and liquid partition structural solids, water and retained equivalents separately using explicit fractions. No pathogen, nutrient availability, dewatering performance or land application approval is predicted.

## Explicit MRF linkage

`calculateAdFromMrf`/`calculate_ad_from_mrf` recompute the real MRF process, then choose one terminal stream by stable key. Each ordered component declaration carries a route share, VS, degradability, conversion and CHONS. Wet and dry routed masses are taken from that stream; eligible mass may not exceed its biodegradable dry inventory and CHONS mass may not exceed each routed element inventory. Unassigned material is not silently routed. No inferred feed chemistry, city landfill replacement, compost diversion, lifetime projection, or general plant-graph execution is performed. The standalone record is not a V8 `.openenviro` project archive.

## Reproduction and validation

- `packages/core/src/anaerobicDigestion.ts`, `adMrfLink.ts`, `adRecord.ts` and corresponding Python modules are independent implementations.
- [Reference vectors](ad-reference-vectors.json) use independently balanced glucose, cysteine and selected MRF reject. The glucose fixture converts 5 kmol/day, so methane is 15 kmol/day = 336.21 Nm³/day; no measured yield is implied. Cysteine fixture converts 1 kmol/day, giving 1.25 kmol/day methane. The MRF example checks explicit material routing and mass inventory.
- `tools/ad/verify_ad.py` checks source fingerprint, cross-language output and replay, six independent balances per valid case and actual CLI processes. SHA-256 pins model source; a record can be independently edited/recomputed, not authenticated. The replay tolerance is abs 1e-7 + rel 1e-10. The strict input parser rejects duplicate keys, non-finite values, depth and size excess. JSON input cap is 512 KiB.
- `tools/ad/build_lab.py` compiles the actual TS sources into one self-contained local HTML file. It uses no server, account or persistent storage; the separate lab is not inserted into the main PWA. `verify_lab.mjs` exercises real browser/file/download/replay interactions, including network denial.

## Sources and boundaries

- EPA AgSTAR, [Project Development Handbook](https://www.epa.gov/agstar/agstar-project-development-handbook): process and project planning context, not a numeric source for the synthetic scenarios.
- EPA AgSTAR, [Anaerobic Digester/Biogas System Operator Guidebook](https://nepis.epa.gov/Exe/ZyPURL.cgi?Dockey=P1010C3D.TXT): operating context and limitations; no operational or safety setting is derived automatically.
- [Review on anaerobic digestion and biogas production](https://pmc.ncbi.nlm.nih.gov/articles/PMC6210450/): theoretical methane-potential concept. The extended CHONS equation here is independently derived by elemental balance, not copied from an ambiguously rendered equation. These references are not claims of official benchmark equivalence.

A real plant requires representative assays, independently reviewed assumptions, local regulatory/health and safety assessment, and calibration. External scientific acceptance and publication are not performed by this package.
