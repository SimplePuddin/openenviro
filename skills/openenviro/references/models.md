# Model boundaries

The calculations reuse the existing TypeScript engines. Do not substitute a formula, a historical city example or guessed parameters.

| Tool | Required explicit basis | Interpretation |
|---|---|---|
| `project_population` | Two positive integer observations and their years; target year | Arithmetic and geometric projections, unrounded; decline can invalidate arithmetic projection |
| `calculate_waste` | Population and wet waste rate in kg/person/day | Metric tonnes/day; zero is allowed, missing is not zero |
| `design_landfill` | Occupied volume, height, side slope, aspect ratio, reserve and support fractions, rounding increment, site constraint or explicit null | Rectangular above-grade planning geometry; no liners, drainage, stability or permitting |
| `simulate_methane` | Consecutive annual wet masses, k, L0, methane fraction, end year and volume conditions | First-order generated landfill gas using the existing age grid; no implied recovery or emissions |
| `calculate_water_balance` | Monthly/annual calendar; every surface ID, initial stored m3, explicit period area, state, rainfall, runoff, ET demand, extra water, storage capacity and drainage/collection fractions | Conceptual water balance in m3 per supplied period; persistent storage stays with its surface ID; not EPA HELP |
| `calculate_leachate_loads` | Period liquid volume in m3 and every pollutant's concentration in mg/L | Independent constituent mass in kg; no inferred chemistry; zero-volume weighted concentrations remain null |
| `screen_leachate_treatment` | Period inflow and concentrations, hydraulic m3/day capacity, operating days, water recovery, removal and residual transfer fractions | Explicit capacity/bypass and mass allocation to product, concentrate and residual; no destruction, assumed fate or validated process efficiency |

Population years must be 1–9999 and ordered. Methane requests are limited to 200 waste-acceptance rows and 500 total output years. Landfill fractions are decimal fractions, not percentages. Zero rounding increment is an explicit continuous-dimension assumption. `maxSiteArea:null` explicitly omits a site-area constraint.

The methane implementation first contributes in the year after waste acceptance, samples ten age increments, and uses 8,760 hours/year for equivalent hourly flows. Preserve the supplied L0 volume basis. Published-reference reconciliation remains `OPEN_REFERENCE_DISCREPANCY`; do not report it as resolved by a passing test.

Material characterization tracks wet mass, water, dry matter, six elements and biodegradable dry matter. Unspecified dry matter is not automatically ash. Material biodegradability is not methane yield, compost oxidation rate or process removal efficiency. No automatic gas/compost chemistry mapping is provided.

Water requests allow 1–1200 consecutive periods, 1–32 stable surfaces or pollutants, and at most 12000 period/entity cells. Use Gregorian month day counts, including leap years. Set annual `month` explicitly to null. A monthly drainage fraction is not converted to an annual fraction. Preserve `completeYear:false`; never extrapolate partial annual aggregates. Require every coefficient even when inflow or area is zero. Surface state is a label and never supplies cover properties. Removal is a mass diversion; nonzero mass in a zero-volume aqueous outlet is invalid. Report `CONCEPTUAL_NOT_HELP` and the declared assumptions rather than a HELP benchmark, discharge permit or treatment approval.

The software is for reproducible screening and education. Scientific source rights, independent model review, real pilots and external acceptance remain separately tracked. No tool supplies professional field approval, a guaranteed treatment efficiency, a publication acceptance or DOI.
