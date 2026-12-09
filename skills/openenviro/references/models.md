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
| `calculate_mrf` | Represented days; complete wet/water/dry/six-element/biodegradability component amounts; serial stages with capacity, scheduled hours, availability, product targets and complete allocation matrices | Tonnes per explicit period; capacity bypass is terminal, processed reject alone feeds the next stage; target purity and recovery are distinct |
| `estimate_mrf_revenue` | Complete process input, ordered product marketed fractions, signed wet-tonne prices, currency, real price date and source citation | Potential gross revenue only in declared currency per period; no costs, exchange rates, DCF, verified sales or profit |

Population years must be 1–9999 and ordered. Methane requests are limited to 200 waste-acceptance rows and 500 total output years. Landfill fractions are decimal fractions, not percentages. Zero rounding increment is an explicit continuous-dimension assumption. `maxSiteArea:null` explicitly omits a site-area constraint.

The methane implementation first contributes in the year after waste acceptance, samples ten age increments, and uses 8,760 hours/year for equivalent hourly flows. Preserve the supplied L0 volume basis. Published-reference reconciliation remains `OPEN_REFERENCE_DISCREPANCY`; do not report it as resolved by a passing test.

Material characterization tracks wet mass, water, dry matter, six elements and biodegradable dry matter. Unspecified dry matter is not automatically ash. Material biodegradability is not methane yield, compost oxidation rate or process removal efficiency. No automatic gas/compost chemistry mapping is provided.

Water requests allow 1–1200 consecutive periods, 1–32 stable surfaces or pollutants, and at most 12000 period/entity cells. Use Gregorian month day counts, including leap years. Set annual `month` explicitly to null. A monthly drainage fraction is not converted to an annual fraction. Preserve `completeYear:false`; never extrapolate partial annual aggregates. Require every coefficient even when inflow or area is zero. Surface state is a label and never supplies cover properties. Removal is a mass diversion; nonzero mass in a zero-volume aqueous outlet is invalid. Report `CONCEPTUAL_NOT_HELP` and the declared assumptions rather than a HELP benchmark, discharge permit or treatment approval.

The software is for reproducible screening and education. Scientific source rights, independent model review, real pilots and external acceptance remain separately tracked. No tool supplies professional field approval, a guaranteed treatment efficiency, a publication acceptance or DOI.

MRF requests allow 1–30 components, 1–8 serial stages and 1–8 products per stage. Require `0 < periodDays <= 366` and scheduled hours no greater than `24 * periodDays`. Keep literal component identifiers and matrix order; a renamed or reordered linked material must not silently inherit another row's fractions. Allocation applies proportionally to every physical ledger in a component; no material reaction or drying is inferred. Products plus explicit other outflow may not exceed the processed component amount. Zero target/input denominators remain null. Closed recirculation and downstream AD/WtE processes are unsupported. `external` destination is an accounting boundary, never proof of recycling. Direct model size limits do not guarantee that a full project result fits the separately bounded portable archive; an export rejection is not permission to omit values or loosen checks.

## Anaerobic digestion

The direct AD tool uses the accepted CHONS model at dry normal gas conditions (0 C, 101.325 kPa). Input is kg/day, with explicit eligible VS composition and realized conversion. Report HRT/OLR volumes, daily methane and energy, structural solids and water separately; net electric and heat can be negative. Null ratios are unavailable, not zero. NH3/H2S equivalent partitions are assumptions, not measured speciation. No kinetics, hygienization, process safety, annualization or field approval is implied.

`calculate_waste_to_energy`: explicit complete-oxidation screening, wet kg/calendar day, heating-value basis, dry CHONSCl plus inert ash, fossil carbon fraction, capacity, energy partition and ideal cleaning assumptions. No implicit values, equipment design, regulatory predictions or combined annual credits.
