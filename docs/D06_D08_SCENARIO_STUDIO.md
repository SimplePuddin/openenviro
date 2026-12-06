# D06-D08 — Scenario Studio and production interaction checks

The existing scenario library schema (`openenviro.city-scenarios.v1`) is unchanged. The browser stores only explicitly saved applied city inputs; the presentation does not change engineering calculations, library formats, SDKs or package registries.

## Library workflow

- Search labels, city, country, scenario name and reference years. Search is case/diacritic insensitive (including Turkish dotless I and German sharp S). Every whitespace-separated search token must occur in the searchable fields; matching is substring-based.
- Sort by most recently or oldest updated, label (locale-aware numeric order), or design year. Only the display array changes. New records remain selected after save/import; the search is cleared so the new record is visible.
- Select a visible record explicitly. Filtering or deleting a record cannot silently move destructive actions to another record.
- Rename the library label independently of the applied city scenario. This uses the existing transactional replace operation with the record's own saved scenario, preserving the ID, creation time and engineering inputs.
- A storage-change notification locks writes and loading until explicit refresh. The existing best-effort stale-tab guard in the core remains in force; localStorage does not provide fully atomic compare-and-swap across tabs.
- Library backups include all saved records, not just filtered results. Import produces new copies. Existing records are not overwritten.
- As before, independent lab settings and unapplied city drafts are not included. After reload the default city scenario starts; explicitly load a saved record to restore it.

## Comparison and report outputs

The comparison uses the existing common reference engineering assumptions and retains all warnings. The numeric table can show every indicator, only comparable nonzero absolute changes, or unavailable absolute changes. Status rows are always shown. No indication of improvement or deterioration is inferred from a delta. A zero baseline is not the same as an unavailable absolute delta.

Comparison CSV is UTF-8 with BOM, comma-separated and CRLF; numerical cells use full JavaScript number precision, decimal point, and an empty cell for unavailable values. The CSV includes all numeric rows regardless of the filter, metric key, unit, delta unit, basis, comparability, baseline/alternative IDs and labels. Percentage-point deltas use `pp`; relative percentages for percentage indicators and unavailable deltas remain empty. Text cells with leading formula syntax are escaped. The CSV is a comparison dataset, not a restore file or a complete report; status rows and warnings remain in the comparison view.

The report studio identifies the selected report source, explains the scope, and keeps the existing sandboxed no-referrer HTML preview and print workflow. A real downloaded HTML report must match the preview bytes. Technical report headings follow the selected language; canonical technical labels and some engine warnings remain English as before.

## Automated acceptance

The production Chromium gate covers applied-only saves, independent label rename, explicit selection, search/sort, distinct engineering snapshots, comparison CSV download, load/duplicate, real backup download and file input import, simulated storage-change notification, report preview and download, 24 populated theme/language/viewport combinations, and scenario persistence after offline reload. A duplicate city-name HTML ID was fixed. All actions run in a disposable browser profile, not the user's saved scenarios.

Previous core, parity, package, lint/build, PWA and chunk-size gates remain mandatory. Full WCAG compliance, browser print dialog behavior, cross-tab atomicity and independent field validation are not certified by this suite.
