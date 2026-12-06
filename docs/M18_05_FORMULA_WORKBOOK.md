# M18.05 — Recalculable engineering formula workbook (v1)

Open Export Engineering Results and choose **Download formula workbook**. The original results snapshot remains unchanged. Both exports use the applied or selected saved city scenario and the fixed reference comparison basis, not live settings in individual labs.

## Workbook contract

- Summary: formula-linked design-day and operating-period quantities, airspace and generated gas totals.
- Inputs: editable numeric values in column B (base population, annual growth, waste rate and growth, diversion and rejects, represented days, density, cover, reserve, gross capacity, and available gas model parameters). Edit only rows marked Editable. Fractions are 0–1, not percentages. Invalid inputs set the respective validity flag to 0 and cause dependent formulas to return `#N/A`. Years are fixed to the exported horizon; regenerate the workbook to change dates or row count. Cells are not password-protected.
- Population: geometric growth of population and per-person waste rate, including the zero growth-factor/base-year boundary.
- Waste: sequential recycling, residual compost allocation, rejects, direct and final landfill, daily/annual flows, cumulative disposal and mass balance.
- Airspace: annual waste and cover volume, separate cumulative volumes, occupied and target airspace, capacity and reserve margins. Reserve is an allowance, not consumed material.
- Gas (only if the canonical gas calculation is available): next-year first-order generation with ten age increments (0.1–1.0 year), methane, CO2, total gas and cumulative generated methane. Gas generation is based on planned intake even if capacity is inadequate. Nominal 8760 hours/year.
- Sources: identity, provenance, model basis, edit guidance, and limitations.

Population, waste, airspace and generated gas formulas use values cached by the canonical comparison engine; formula cells store numeric cached results and request automatic full recalculation on load. No external links, macros, user-defined formula text, runtime dependencies or data upload. The original string-only export path is unchanged. The formula encoder is an internal boundary for application-generated arithmetic, not a general spreadsheet formula API. User labels are literal text.

Gas collection, methane destruction, recovery, electricity, heat and climate are **not dynamically modeled by this workbook**. Fleet and compost facility design are also out of scope; net compost pathway is allocated incoming feed minus rejects, not the final product. Use the existing results snapshot for the reference metrics it supports. Excel has different numeric limits and rounding from JavaScript; invalid/overflowing computations may display spreadsheet errors. Not a certified engineering design or an editable scenario import. No general-purpose XLSX import of formula workbooks is implied.

## Verification

`node --test packages/core/tests/formulaWorkbook.test.ts`

Tests cover reference-engine values, all derived cells, guard formulas, gas recurrence, zero waste, recycling, short and unavailable gas horizons, snapshot isolation, cached OOXML and literal user text. Run all core tests, ESLint and the web production build before committing. Independently recalculating workbook formulas in a spreadsheet program is recommended for release acceptance; the export generator itself is not an Excel calculation engine.

## Sources

- OpenEnviro `cityScenario.ts`, `scenarioComparison.ts`, `landfillWaste.ts`, `landfillCapacity.ts`, `landfillGas.ts`, and `xlsxExport.ts`.
- US EPA, LandGEM Version 3.02 User's Guide, EPA-600/R-05/047 (2005), section 1.2. Implementation follows the existing OpenEnviro recurrence and volume conventions.
