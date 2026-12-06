# M18.08 — Data & Reporting Studio release gate

Candidate web release: `v0.3.0-alpha.1` (pre-release). Earlier tags are immutable.

## Scope

- Population CSV and XLSX import, preview and confirmation; localized CSV templates.
- Static results JSON/CSV/XLSX, recalculable workbook, isolated HTML reports, and native browser Print / Save as PDF.
- Formula workbook covers population, annual waste, airspace and generated gas on the shared reference screening basis. Fixed years require regeneration. Fleet, compost facility sizing, energy recovery and climate are not recalculated in that workbook.
- Reports cover the applied/saved reference scenario, not all independent live lab settings. PDF output uses the browser print dialog; a standalone binary PDF download is not implemented.

## Regression gate

`dataStudioIntegration.test.ts` compares CSV formats with normalized XLSX row inputs across the three example datasets; it checks common static/formula tables and actual XLSX numeric cells across reference, reject/growth and full-recycling cases, and checks HTML/print body equality for all supported languages and report scopes.

Run from the repository root:

```text
node --test "packages/core/tests/*.test.ts"
npm --prefix apps/web run lint
npm --prefix apps/web run build
packages/python/.venv/Scripts/python.exe -m pytest packages/python/tests -q
```

The expected starting baseline is 1,184 Node tests and 261 Python tests; M18.08 adds 12 Node tests. Record observed counts, not a hardcoded claim. A published pre-release should have a successful main CI/CD run for the exact tagged commit, a validated production web ZIP and SHA-256 checksums. Use a parent-directory local HTTP server to serve the extracted `openenviro` directory. The ZIP is not a PWA installation.

## Limitations

Automated consistency checks are not independent scientific validation, Excel-native recalculation certification, or end-to-end browser acceptance. Print layout depends on the user's browser. Python SDK versioning and registry publication remain separate. This alpha is for education and preliminary screening, not professional engineering approval. Manual user acceptance was not included in this release gate.
