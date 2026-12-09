# Model boundaries

The calculations reuse the existing TypeScript engines. Do not substitute a formula, a historical city example or guessed parameters.

| Tool | Required explicit basis | Interpretation |
|---|---|---|
| `project_population` | Two positive integer observations and their years; target year | Arithmetic and geometric projections, unrounded; decline can invalidate arithmetic projection |
| `calculate_waste` | Population and wet waste rate in kg/person/day | Metric tonnes/day; zero is allowed, missing is not zero |
| `design_landfill` | Occupied volume, height, side slope, aspect ratio, reserve and support fractions, rounding increment, site constraint or explicit null | Rectangular above-grade planning geometry; no liners, drainage, stability or permitting |
| `simulate_methane` | Consecutive annual wet masses, k, L0, methane fraction, end year and volume conditions | First-order generated landfill gas using the existing age grid; no implied recovery or emissions |

Population years must be 1–9999 and ordered. Methane requests are limited to 200 waste-acceptance rows and 500 total output years. Landfill fractions are decimal fractions, not percentages. Zero rounding increment is an explicit continuous-dimension assumption. `maxSiteArea:null` explicitly omits a site-area constraint.

The methane implementation first contributes in the year after waste acceptance, samples ten age increments, and uses 8,760 hours/year for equivalent hourly flows. Preserve the supplied L0 volume basis. Published-reference reconciliation remains `OPEN_REFERENCE_DISCREPANCY`; do not report it as resolved by a passing test.

Material characterization tracks wet mass, water, dry matter, six elements and biodegradable dry matter. Unspecified dry matter is not automatically ash. Material biodegradability is not methane yield, compost oxidation rate or process removal efficiency. No automatic gas/compost chemistry mapping is provided.

The software is for reproducible screening and education. Scientific source rights, independent model review, real pilots and external acceptance remain separately tracked. No tool supplies professional field approval, a guaranteed treatment efficiency, a publication acceptance or DOI.
