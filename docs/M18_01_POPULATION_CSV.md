# M18.01 - Population CSV import engine

## Scope

A dependency-free, browser-compatible TypeScript parser for historical
population observations. This is a new core module, not a UI or a new
population forecasting algorithm. The original two-observation projection
engine remains unchanged. Every valid observation is retained, sorted by year,
and the first and last observations are returned separately for later UI use.

## Input contract

- UTF-8 CSV text (the caller will handle file decoding). A leading BOM is accepted.
- Explicit delimiter: comma or semicolon.
- Explicit numeric format: `plain`, `en`, `tr`, or `de`. Plain integers are
  valid in every mode. English grouping uses commas; Turkish and German
  grouping uses periods. Grouping must use exactly three digits per group.
- Exactly two headers, `year` and `population`, in either order, with
  case-insensitive matching and surrounding whitespace ignored.
- Years: integers 1 through 9999; unique; at least two observations.
- Population: positive safe integer in persons. No decimal fractions,
  exponents, formula text, or implicit conversion of invalid values.
- Quoted fields, doubled quotes and CRLF/LF/CR line breaks are recognized.
  Unquoted blank lines are ignored; missing data cells are rejected.
- Maximum 5 MiB of UTF-8 text and 10,000 nonblank data records. The year range
  independently limits valid distinct observations to at most 9,999.

Example (plain, comma):

```csv
year,population
2008,851292
2025,1123693
```

Example (tr, semicolon):

```csv
year;population
2008;851.292
2025;1.123.693
```

These are two case-study endpoint observations, not an independently verified
full historical series. There is no interpolation or missing-year invention.

## API

```ts
import { parsePopulationCsv } from './populationCsv.ts';
const result = parsePopulationCsv(text, {
  delimiter: ';', numberFormat: 'tr',
});
// result.rows: sorted observations
// result.first and result.last: independent copies of endpoints
```

Invalid input throws `PopulationCsvError` with a stable `code` and a physical
source `line` where applicable. The parser fails at the first detected error;
there is no partial import, no execution of formulas and no persistent state.
The later UI must require confirmation before changing drafts, validate the
projection horizon separately and enforce a file byte limit before decoding.

## Verification

From the repository root:

```sh
node --test packages/core/tests/populationCsv.test.ts
node --test "packages/core/tests/*.test.ts"
npm --prefix apps/web run lint
npm --prefix apps/web run build
```

The new suite exercises delimiter/locale combinations, malformed input,
quoting, resource limits, endpoint isolation and the existing Sakarya
projection regression. All population numbers are counts of persons.

## Deferred work

File selection, preview, localization of errors and explicit draft application
are M18.02. General-purpose CSV, Excel import, formula workbooks, and printable
reports are separate work. This module is intentionally narrower than a general
CSV library. It introduces no runtime dependency, changes no existing public
calculation API, and does not implement a full-history fitting algorithm.
