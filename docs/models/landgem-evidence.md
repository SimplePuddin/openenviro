# LandGEM methane generation — workbook evidence

**SDK default for new direct calls** — `projectLandfillGas` and `project_landfill_gas` now use FOD-L10/1. The TS SDK subpath `./landfillGas` exposes `landfillGasV2.ts`. The internal V1 file retains its original bytes because six archive identities bind it. A deposit in year y contributes first in y+1 at ages 0.0 through 0.9 years. Set `legacy_R10: true` (TS) or `legacy_R10=True` (Python) to replay ages 0.1 through 1.0. Existing versioned project, Connect and reference-audit adapters explicitly retain their historical convention. The original R10 findings below describe that baseline.

Run `python -B tools/science/golden.py` after installing jsonschema. Under the inferred parameters the new combined Example 2 result is 27,518,550.991 m³ CH₄/year. The [EPA-hosted Rose Hill report](https://semspub.epa.gov/work/01/100010793.pdf#page=89) gives a second check against printed model outputs. Assuming 13,179 wet Mg/year in 1967–1982, k = 0.04/year and L₀ = 100 m³/Mg, L10 matches all 140 positive annual values within their displayed rounding intervals. The acceptance year is also checked for zero. Full precision of the original inputs, version 3.02 formula cells and site measurements remain unverified.

**Decision, 2026-12-19 · OPEN_REFERENCE_DISCREPANCY.** OpenEnviro uses ages 0.1 through 1.0 years in the first year after intake. The inspected EPA 3.03 and 3.1 NSPS worksheet formulas use 0.0 through 0.9 years. This difference affects the amount of methane attributed to every contributing intake. Keep historical results and the current method intact pending a versioned compatibility decision.

## Source records

Files retrieved from EPA on 2026-12-19. Hashes identify the inspected bytes. Only spreadsheet XML was read. No macros, Excel recalculation or external links ran. The source files remain with EPA. Redistribution rights have not been assessed.

| Source | Evidence and SHA-256 |
| --- | --- |
| [3.02 guide](https://nepis.epa.gov/Exe/ZyPURL.cgi?Dockey=P1009C8L.TXT), EPA-600/R-05/047, May 2005 | §1.2, §2.6 Example 2 p. 14 and Tables 2–3. The [archived download listing](https://19january2017snapshot.epa.gov/catc/clean-air-technology-center-products_.html) points to an XLS file that returned HTTP 403. Its formulas remain unverified. |
| [3.03 workbook](https://www.epa.gov/sites/default/files/2020-06/landgem-v303.xlsm) | `INTRO!A3` identifies 3.03. XLSM `ab2978cff2663e4245abd405ca2b94cffffaf30dbd64d4ff03a5cc4429d3b4d6` |
| [3.1 download](https://cfpub.epa.gov/si/si_public_file_download.cfm?Lab=CESER&p_download_id=552025) via the [EPA tool page](https://www.epa.gov/land-research/landfill-gas-emissions-model-landgem) | ZIP `d38ba7efd0a10b68d41c407778282a0adf5f65ec5fd6e201c19c10b381ec2891`. Inner `LandGEM-v3.1.xlsm` `3561ef685fa7c3324a0e2d772f4bd1ea99489b1ed44b66fc04d3f358bdfb6103`. Both INTRO tabs show July 2025 in A2. The [manual](https://cfpub.epa.gov/si/si_public_file_download.cfm?Lab=CESER&p_download_id=551140) is dated December 2024. |

## Repeat the static audit

Save the two EPA downloads outside the checkout as `landgem-v303.xlsm` and `landgem-v31.zip`. From the repository root run the [local checker](../../tools/science/landgem_workbook_audit.py) with Python 3.11 or newer.

```sh
python -B tools/science/landgem_workbook_audit.py --v303 ../landgem-v303.xlsm --v31-zip ../landgem-v31.zip
```

The checker verifies both downloads and the inner XLSM against the sizes and hashes for this review before parsing spreadsheet XML. It prints a JSON summary and rejects different files. If EPA revises a file, inspect the revised version separately and preserve this record.

## How to trace the cells

For 3.03 use `METHANE`. For 3.1 NSPS Applicability use `A5-METHANE`. On both sheets:

- G10 and G11 supply k (year⁻¹) and L₀ (m³ CH₄/Mg). Cached values are 0.05 and 170. E23 and M24 both cache zero in the blank template. The numerical examples below were calculated separately.
- B23 is the opening year. I24 references B24, the next year. K24 is zero and L24 refers to E23, the first accepted mass in Mg. M24 sums ten terms with ages K24 + 0.0 through K24 + 0.9, then divides by ten. J24 sums the contributions in m³ CH₄/year.
- In the next row K25 is 1 for the original intake. N25 is 0 for the second intake, O25 links to E24 and P25 uses the same ten offsets. The last intake starts at IN103, IO103 and IP103.
- To repeat the XML check, resolve the sheet through `xl/workbook.xml` and its relationships. For intake index i = 0…79, read triplets starting at column 11 + 3i, rows 24 + i through 163. Resolve shared formulas against their master ranges, translating relative row references. Check saved ages against row − 24 − i and mass references against column E, row 23 + i. Both sheets matched across 8,040 contribution cells each and all 140 row sums in J24:J163.

**3.1 Emission Inventory uses a different calculation.** On `B5-METHANE`, H24 uses wet waste and degradable carbon fractions, J24 stores accumulated decomposable carbon, I25 applies the annual decay fraction and J25 updates the stock. K25 rounds methane mass to whole Mg after applying methane fraction, correction factor and the 16/12 mass ratio. L25 converts mass to volume. Comparing that value directly with the NSPS volume equation would conflate method, rounding and gas reference conditions.

## Independent numerical check

Let b = calculation year − intake year − 1. Exclude b < 0. For a one-year interval, using k numerically in year⁻¹ and M in wet Mg, let h = k/10 and C = M L₀ exp(−kb) [1 − exp(−k)]. The ten-term geometric series gives the right-end annual rate C h / [exp(h) − 1] and the left-end rate C h exp(h) / [exp(h) − 1], in m³ CH₄/year. For k = 0 both vanish and their ratio is undefined. This calculation used 80-digit decimal arithmetic. Values below are rounded for inspection.

| Year | Wet intake (Mg) | OpenEnviro right end | EPA worksheet left end, independently calculated |
| --- | ---: | ---: | ---: |
| 2020 | 200,000 | 0 | 0 |
| 2021 | 0 | 1,654,057.523 | 1,662,348.520 |
| 2022 | 0 | 1,573,388.185 | 1,581,274.826 |

At k = 0.05 and L₀ = 170 the second production year scales both results by exp(−0.05). The left-end rate exceeds the right-end rate by 0.501252% in both years. At fixed k this is indistinguishable from a constant scaling of L₀ using output alone. Varying k from 0.02 to 0.30 changes the relative shift from 0.200200% to 3.045453%. No input was fitted. The [published Example 2 comparison](landgem-reference.md) still assumes conventional defaults and annual volume units. Only the left-end calculation falls inside all three printed rounding intervals.

A second check uses the [Robeson Phase 1 report archived by North Carolina DEQ](https://edocs.deq.nc.gov/WasteManagement/ElectronicFile.aspx?dbid=0&docid=80228#page=50), 19 July 2006, LandGEM 3.02 Input Review and Results. It gives k = 0.040, L₀ = 100 and 72,727 Mg in each of 1985 and 1986. The printed 1986 and 1987 methane rates are 285,700 and 560,300 m³/year. Assuming nearest-Mg inputs (±0.5 Mg), the left-end ranges round to those values at the printed precision (±50 m³/year). The right-end ranges (about 284,595–284,599 and 558,030–558,038) fall outside. This is corroboration from a published model run. The report provides no direct evidence of field performance.

Use the [age audit](landgem-age-audit.md) to reproduce the existing reference check. The strict test remains open. Before claiming equivalence, obtain the exact 3.02 workbook, verify the inferred inputs, independently recalculate complete annual schedules at multiple k values and document any effect on saved projects. Generation alone cannot establish gas capture, atmospheric emissions or electricity delivered.

## Reproducible comparison in the local scientific workspace

For an intake in year *a* contributing in year *y > a*, both models split the mass into ten equal shares. FOD-R10/1 uses ages *y − a − 1 + j/10* for *j* from 1 through 10. The comparison FOD-L10/1 uses 0 through 9. The second annual total equals the first multiplied by exp(*k*/10) for common constant *k* and *L₀*. The implementation evaluates the two sums separately. There is no fitted multiplier.

For the EPA guide's split Example 2, the combined 2021 figure is 27,520,000. Under the documented assumptions of *k* = 0.05 per year, *L₀* = 170 m³/Mg and annual generated CH₄ in m³, the end-of-step result is 27,381,301.65 (−0.50399%). The start-of-step result is 27,518,550.99 (−0.00527%). It falls within ±5,000 of the combined figure. Check each run against its own printed precision before checking the sum. Never sum rounded inputs as a substitute for the exact run outputs.

An independent series comes from [Maryland MDE, Alpha Ridge EU-01, Tables 2-1 and 2-2](https://mde.maryland.gov/programs/Permits/AirManagementPermits/Documents/Public-Review/new%20Title%20V%20public%20review/Alpha%20Ridge%20Docket%2027-0364%202021.pdf), PDF pages 174–175. These are LandGEM 3.02 model outputs, including projected years. Opening year 1980 contributes a shared zero. With nominal printed masses, 43 of 43 subsequent annual values in 1981–2023 fall within the assumed four-significant-digit rounding interval for the start-of-step equation, versus zero for the current equation. The independent 80-digit recurrence also propagates input rounding. Allowing ±0.5 Mg independently for each annual mass leaves 40 results unambiguous. The bounds for 2010, 2014 and 2022 cross a printing boundary. All 43 remain in bounds if the cumulative masses are also constrained to their half-unit rounding intervals.

See the [local comparison and reproduction commands](../development/PR43J_COMPARISON.md). The original 3.02 workbook, field validation and independent approval remain outstanding. Keep OPEN_REFERENCE_DISCREPANCY, the strict reference test, the existing gas model and saved replay semantics.
