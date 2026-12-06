# M18.06 — Engineering Report Studio

The existing `DataExportPanel` now offers a script-free, downloadable HTML report and an isolated in-browser preview. It uses the selected applied or saved city scenario, the same `createEngineeringExport` result as CSV, JSON and static XLSX, and no independent numerical engine or external service. No new package dependency is introduced.

## Report options

- **Summary:** canonical Summary and Notes and warnings.
- **Full:** all six canonical tables, including assumptions and all annual waste, capacity, gas, energy and climate rows. Wide annual tables are split into groups of at most five columns with year repeated; repeated scenario context is moved to the report header.
- Report headings, general explanations, booleans and number formats follow English, Turkish or German. Technical field names, units and engine warnings remain in canonical English for traceability. Displayed numbers use up to twelve significant digits (scientific notation for very small or large nonzero values). Use results JSON for full numeric precision.
- The preview uses a sandboxed iframe without script permission. The standalone HTML has a restrictive Content Security Policy, no active code or network dependencies. All external/user-provided data are escaped as text. The report supports local opening and print styling, but a dedicated PDF workflow is deferred to M18.07.

## Scope

Fixed reference screening basis, not live individual lab settings; unapplied active inputs are excluded by the existing export source. Fleet counts and compost facility geometry are not included by the existing export engine. Net compost pathway is not finished compost. Missing or undefined results are marked with a dash rather than zero. Missing gas results are explicitly disclosed. Gas uses planned intake even when capacity is inadequate. The report is educational/preliminary, not engineering approval or a certified emissions inventory. No timestamps are added, so identical inputs produce deterministic HTML.

## Checks

Run `node --test packages/core/tests/engineeringReport.test.ts`, then the full core test suite, web lint and production build. The new tests exercise section selection, canonical data retention, formatting, escaping, offline policy, missing data, immutability and invalid context. Browser visual and printed page checks remain separate acceptance evidence.
