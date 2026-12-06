# M19.02 — Engineering localization

The existing English, Turkish and German language preference is reused. The
engineering engine remains the canonical source of results and English diagnostics.
A presentation-only catalog translates 42 exact authored messages, including
city and gas warnings, scenario comparison boundaries, gas validation errors,
methane-flow labels, annual gas table headings and climate sensitivity labels.

`localizeEngineeringMessage` accepts resolved `en`, `tr`, `de` values. Unknown
languages and unknown diagnostics are preserved. Two bounded, ordered wrappers
(`Baseline: ` or `Alternative: `, then optionally `Gas results unavailable: `)
are translated without dropping the original unknown diagnostic payload. Do not
pass user-defined labels, IDs, city names or arbitrary user content into this
function. Translations are plain React text, not markup.

## Integration

- Gas Lab: warnings, known validation errors, methane-flow labels, no-generation
  label, climate sensitivity names and annual table column headers.
- Scenario comparison: diagnostic and warning text, including baseline and
  alternative prefixes.
- City Dashboard: city-schedule and gas warnings.
- Language store: a separate engineering message function using the current
  language. Existing `oeText` behavior and locale selection stay unchanged.

## Verification

Run `node --test "packages/core/tests/*.test.ts"`, the frontend lint and
production build. The added tests cover every catalog entry, exact matching,
English and unknown-language fallback, bounded prefix processing, preservation of
unknown details and chemical units, and independent language calls.

## Boundaries

This is a targeted localization increment, not a complete translation audit.
Unmapped engine diagnostics and some other lab copy remain English. Machine-readable
exports and canonical HTML/PDF technical data and diagnostics are intentionally
unchanged. No numerical model, saved scenario schema, CSV/XLSX schema, dependency
or Python API is changed. Review the translations with domain/native-language
experts before claiming production-grade multilingual coverage.
