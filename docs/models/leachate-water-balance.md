# E01 — explicit leachate water and pollutant balances

## Purpose and scientific status

OpenEnviro E01 is a **conceptual screening and accounting model**. It evaluates explicitly supplied water and constituent assumptions over consecutive monthly or annual calendar periods. It does not estimate climate, derive cover properties, predict liner leakage from construction details, simulate treatment kinetics, or certify discharge compliance. Its equations below are the OpenEnviro model definition. No field calibration, HELP equivalence, treatment guarantee, or external scientific acceptance is claimed.

The TypeScript entry points are `calculateWaterBalance`, `calculateLeachateLoads`, and `screenLeachateTreatment` in `packages/core/src/leachate.ts`. Python exports the corresponding `calculate_water_balance`, `calculate_leachate_loads`, and `screen_leachate_treatment` from `openenviro`. Python dictionaries use snake_case; TypeScript objects use camelCase. The two implementations use binary64 arithmetic and are compared using real engine outputs.

## Primary references and their limited role

| Primary source | Why it is relevant | What OpenEnviro does with it |
| --- | --- | --- |
| Schroeder et al., *HELP Model: User's Guide for Version 3*, EPA/600/R-94/168a, September 1994, abstract and §§2–3 ([EPA/USACE PDF](https://dots.el.erdc.dren.mil/elmodels/pdf/help3use.pdf)) | HELP describes a water balance involving climate, cover, storage, runoff, ET, drainage and leakage, including open and closed landfill configurations. | Establishes the processes that must be distinguished. E01 does **not** implement HELP's weather, soil-layer, snow, vegetation, unsaturated-flow or liner-leakage algorithms. |
| US EPA, *Hierarchy of Loading Calculations*, monitoring-period calculations ([ECHO](https://echo.epa.gov/trends/loading-tool/resources/loading-calculations)) | Pollutant load calculations distinguish mass quantities, concentration, flow and monitoring duration; use of concentration and flow introduces additional uncertainty. | E01 requires an explicit concentration representative of the supplied volume and period. Its SI conversion follows dimensional analysis, not EPA's data-selection or permit-compliance algorithms. |
| US EPA, *Development Document for Final Effluent Limitations Guidelines and Standards for the Landfills Point Source Category*, EPA-821-R-99-019, January 2000, §8 treatment descriptions ([PDF](https://www.epa.gov/sites/default/files/2015-11/documents/landfills-eg_dd_2000.pdf)) | The treatment discussion distinguishes recovered water/permeate and concentrated streams needing further handling. | E01 accounts explicitly for product, concentrate, bypass and separately transferred residual load. It imports no removal or recovery efficiencies and makes no regulatory determination. |

The HELP reference supports the distinction between hydrological processes, not a claim that this period bucket reproduces HELP. The treatment reference supports separate stream accounting, not a performance claim for a named technology. There are no reference-derived numerical defaults.

## Time, dimensions and required data

Every period contains `year` and `month`. Monthly input uses months 1–12; annual input requires `month: null`. Years are integers 1–9999. Periods must be consecutive, chronological and unique. Gregorian leap years are used, including the century rule. An annual period represents the entire calendar year. A monthly schedule may begin or end midyear; such annual summaries are marked `completeYear: false` and are **not** extrapolated to a full year.

| Quantity | Unit / interpretation |
| --- | --- |
| `areaM2` | Horizontal contributing area, m² |
| `precipitationMm`, `evapotranspirationDemandMm` | Supplied depth over that complete model period, mm/period |
| Water amounts, capacities and storage ending in `M3` | m³; flow amounts are totals for the represented period, not m³/day |
| `capacityM3PerDay` | User-specified treatment throughput, m³/day |
| `operatingDays` | Explicit equivalent operating duration within the calendar period, days; fractional 24-hour equivalents allowed |
| Concentrations ending in `MgL` | mg/L of the separately identified constituent or analytical metric |
| Loads ending in `Kg` | kg of that constituent/metric over the represented period |
| All fractions | Dimensionless values in [0, 1], not percentages |
| `drainageFraction` | Fraction of retained bucket water released **once per supplied period** |

All scientific fields are required. A missing value, `null`, string, boolean, negative amount, nonfinite quantity or out-of-range fraction is rejected. Explicit zero is valid when physically consistent with the rest of the supplied bookkeeping. Unknown fields and duplicate identifiers are rejected. There are no automatic climate, chemistry or technology defaults.

Computational bounds are 1,200 periods, 32 surfaces, 32 pollutant identifiers, and at most 12,000 period–surface or period–pollutant cells per call. These are computational limits, not recommended design horizons. Existing project, archive and Connect byte/depth limits still apply independently.

## Surface water balance

Each surface has a permanent `id` and an explicit `initialStorageM3`. Every period contains every declared id, including a surface with area zero. Input ordering may change; ids determine storage continuity. Surface state is `active` or `closed` and is descriptive: changing it never substitutes rainfall, ET, runoff, storage or collection assumptions.

For one surface and one period, define beginning storage (S_0), area (A), precipitation depth (p), runoff fraction (r), ET-demand depth (e), external water (X), storage capacity (K), drainage fraction (d), and collection fraction (c). The calculation order is explicit:

\[
P = pA/1000,\qquad R=rP,\qquad I=P-R
\]

\[
W=S_0+I+X,\qquad E_d=eA/1000,\qquad E=\min(E_d,W)
\]

\[
B=W-E,\qquad H=\min(B,K),\qquad O=B-H
\]

\[
D_c=dH,\qquad S_1=H-D_c,\qquad D=O+D_c
\]

\[
C=cD,\qquad L=D-C,\qquad \Delta S=S_1-S_0
\]

`capacityOverflowM3` is (O), `controlledDrainageM3` is (D_c), `collectedM3` is (C), and `leakageM3` is (L). The unused ET demand is (E_d-E). The conserved account is

\[
S_0+P+X=R+E+C+L+S_1.
\]

External water enters after rainfall runoff. It may represent a separately justified supply such as recirculation or washwater; the model does not infer its source, automatically close an external recirculation loop, or calculate its pollutant composition. ET can use all water in this conceptual bucket; no root-zone or inaccessible-water partition is modeled.

The capacity is an explicit bucket parameter, not a derived field capacity or liner hydraulic head. If capacity shrinks below stored water, the excess is reported as drainage. If area becomes zero, stored m³ remain. If capacity is unchanged and the supplied drainage fraction is positive, a dry period can continue to drain. An omitted or renamed surface is rejected instead of silently deleting its stored water. No water is automatically transferred between different surface ids.

Monthly and annual runs are different time discretizations. For example, with no new inflow, constant capacity and `drainageFraction: 0.5`, three monthly steps leave (S_0/8), while one annual step with that same fraction leaves (S_0/2). E01 never converts a supplied fraction between these bases. Rainfall/ET sequencing within a period and seasonal peaks are not resolved. Annual input cannot reproduce monthly water limitation simply by summing monthly rainfall and ET demand.

`leakageM3` is the uncollected share of the explicitly modeled drainage. It is not a hydraulic prediction for defects, geomembranes or soil liners. `balanceErrorM3` exposes the binary64 residual of the conserved account; it is not an independent measurement.

### Hand-calculated surface example

For February 2024, use 1,000 m², 100 mm rain, runoff fraction 0.2, 20 m³ initial storage, 10 m³ external water, 30 mm ET demand, 40 m³ capacity, drainage fraction 0.25 and collection fraction 0.8. Rain is 100 m³, runoff 20 m³, available water 110 m³ and actual ET 30 m³. Capacity overflow is 40 m³; controlled drainage is 10 m³. The model ends with 30 m³ storage, 40 m³ collected water and 10 m³ leakage. Both sides of the full account equal 130 m³.

If the same surface's area becomes zero in March, with capacity 10 m³, no external inflow, drainage fraction 0.5 and the same collection fraction, its beginning storage remains 30 m³. It releases 25 m³ and retains 5 m³; closure does not erase inventory.

## Pollutant loads

For period volume (V) in m³ and supplied representative concentration (q) in mg/L:

\[
M=qV\frac{1000\ \mathrm{L}}{\mathrm{m^3}}\frac{1\ \mathrm{kg}}{10^6\ \mathrm{mg}}=qV/1000.
\]

Thus 1 mg/L in 1 m³ is 0.001 kg. Volume already represents the period total, so calendar days are **not** multiplied into this formula again. The required concentration should represent the selected water stream over the same period; a time-averaged concentration need not be its flow-weighted average. E01 cannot resolve that measurement uncertainty.

Each pollutant id is calculated independently. Annual and total concentrations are computed from summed mass and summed volume, (1000\sum M/\sum V). An arithmetic mean of the period concentrations is not used. With zero total volume, the weighted concentration is `null`. An explicit concentration in a zero-volume input yields zero period mass; an unknown concentration still cannot be omitted.

The model does not sum loads across pollutant identifiers. COD, organic carbon, ammonium reported as N, and other analytical metrics can overlap or use different reporting bases. The id and provenance must preserve the chosen analytical basis; E01 performs no speciation, stoichiometric conversion or inferred mapping from solid-waste elemental composition.

## Generic treatment accounting

Each period explicitly supplies influent volume (V), throughput (k), operating days (n), water-recovery fraction (w), constituent concentration (q), constituent mass-removal fraction (f), and residual-transfer fraction (s). No technology is selected by this engine.

\[
V_t=\min(V,kn),\quad V_b=V-V_t,\quad V_r=wV_t,\quad V_c=V_t-V_r.
\]

The subscripts mean treated, bypass, recovered product and concentrate. Bypass remains untreated. For each constituent:

\[
M_t=qV_t/1000,\quad M_b=M_{in}-M_t,\quad M_{removed}=fM_t
\]

\[
M_r=M_t-M_{removed},\quad M_s=sM_{removed},\quad M_c=M_{removed}-M_s.
\]

Therefore (V=V_b+V_r+V_c) and (M_{in}=M_b+M_r+M_c+M_s). The residual is a separately accounted constituent load, **not a computed sludge mass**. No residual water volume, reaction destruction, biological conversion, chemical addition, evaporation, residence time or treatment energy is modeled. Processes that transform constituents require an additional reaction model; an apparent concentration-removal percentage cannot automatically be entered as this mass-diversion fraction.

The `combinedEffluent` fields are an explicit arithmetic scenario combining recovered product and bypass. Concentrate and residual remain separate. These fields are not a claim that mixing or discharge is permissible. All aqueous concentrations use their actual stream volume. A nonzero load assigned to a zero-water stream is rejected; a zero-load/zero-water stream has `null` concentration. Consequently, full water recovery with removal requires an explicit residual fate for the removed load. Zero recovery requires zero product load.

For the synthetic reference case of 1,000 m³ feed at 1,000 mg/L, capacity 25 m³/day for 20 days treats 500 m³ and bypasses 500 m³. Recovery 0.8 yields 400 m³ product and 100 m³ concentrate. Mass removal 0.9 and residual transfer 0.5 give 50 kg product, 225 kg concentrate, 225 kg residual and 500 kg bypass. Product concentration is 125 mg/L, not 100 mg/L: water recovery changes concentration independently of the mass-removal fraction.

## Verification and source identity

`leachate-reference-vectors.json` contains nine synthetic hand-calculated examples with selected independent expected values. They are not field data or fitted validation targets. The TS and Python unit suites also test conservation, calendar transitions, changing surface area/state, source-identity continuity, missing values versus zero, finite bounds, explicit residual fate and numerical overflow.

`tools/science/leachate_parity.py` calls the actual TS engine through `leachate_vectors.mjs` and the actual Python module, adapts only key names, and compares the complete result trees. It accepts `--core-entry` and `--python-root` to exercise installed candidates. Its generated report distinguishes 39 valid vectors, 32 rejected vectors and the actual numeric scalar count. These comparisons establish implementation consistency, not HELP equivalence or external engineering acceptance.

`leachateIdentity.ts` records the LF-normalized TS numerical source hash. The model fingerprint is SHA-256 of the compact JSON source map with path keys sorted; the identity file itself is excluded to avoid a circular hash. The Python implementation and reference-vector hashes are recorded separately in the parity report. Identity detects source changes; it is neither a signature nor scientific certification.
