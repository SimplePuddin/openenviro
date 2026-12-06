# M18.03 — Population CSV templates and localization

Builds on M18.02. All examples are local, with no new dependencies or network requests.

## Data contract

- Required columns: `year` and `population`, in English for all UI languages.
- Years and populations are positive integers, observations must have unique years.
- UTF-8 with BOM, CRLF records; explicit delimiter and number format.
- Standard: comma and digits only. EN: comma and quoted grouped values. TR/DE: semicolon and dot grouping.
- 5 MiB and 10,000 rows remain the import limits.

## Examples and provenance

| Example | Observations | Provenance |
| --- | --- | --- |
| Sakarya | 2008: 851292; 2025: 1123693 | Existing OpenEnviro reference inputs; not independently verified official statistics |
| Growth | 2010: 500000; 2015: 550000; 2020: 600000 | Synthetic educational example |
| Decline | 2010: 600000; 2015: 550000; 2020: 500000 | Synthetic educational example |

The standard Sakarya template is also at `apps/web/public/templates/population.csv`.
The generated templates use the same existing parser. Excel import behavior depends on regional settings; use Excel's text/CSV import and choose the delimiter and locale explicitly when necessary.

## UI behavior

Download generates a local Blob and does not change the preview or scenario. Loading an example replaces the CSV preview and its format settings, cancels any pending file read, and leaves city identity and applied scenario unchanged. Copy endpoints and Apply scenario remain explicit steps. Intermediate observations are retained in preview only. The panel's controls use the existing dark theme and visible keyboard focus. Browser-native file-picker labels follow the operating system/browser language.

## Acceptance

Run `node --test packages/core/tests/populationTemplates.test.ts`, full regression, lint and build. Check all three languages and formats in a browser: download, re-import with matching settings, load preview, switch examples, verify scenario unchanged, then copy/apply a synthetic case. Check keyboard and narrow viewport. Unit tests do not establish browser or Excel compatibility.
