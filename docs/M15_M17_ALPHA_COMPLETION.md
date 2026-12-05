# OpenEnviro: localization and alpha release preparation

This package extends M15.01 without changing scientific engines, scenario schemas, academy scoring, or the Python SDK. It is a release-preparation increment, not a claim that all translations or release requirements are finished.

## M15: presentation layer

- English remains the default; Turkish and German are available in the language selector.
- The preference uses its own localStorage key `openenviro.presentation.language.v1`. A failed write does not prevent the current session from changing language.
- 67 keyed foundation messages have matching English, Turkish, and German catalogs. The additional display dictionary is an exact-match catalog of 907 authored UI phrases. A phrase may not occur in the current source. The catalog is not a translation coverage percentage.
- The migration changes selected JSX copy and explicitly recognized display labels. Unrecognized messages remain English; user-defined scenario names, IDs, numeric inputs, and exports retain their existing semantics.
- Some display number/date calls follow the chosen locale. Scientific decimal values, formulas, CSV/JSON serialization, and numeric controls are not redefined. Not every `toFixed` value, technical description, dynamic warning or date is yet localized.
- Inspect `.git/openenviro-m15-backups/localization-coverage.json` after applying. Its unresolved list is an initial backlog, not an exhaustive audit. Review each untranslated message in context and use explicit keyed translations for dynamic sentences with placeholders; do not bulk translate stored strings or use DOM text replacement.

## Manual acceptance

1. Run all TypeScript tests, production build and ESLint. Expected baseline after this patch: 1003 TypeScript tests (980 existing + 23 new); Python remains 261.
2. Open the app in the browser. Select English, Turkish, German and English again. Check the document language, long German labels and keyboard access.
3. Reload after selecting Turkish. Verify the preference persists. Existing browser storage must remain untouched apart from the language preference.
4. Check each lab, connected city mode, scenario library, comparison and data export. Record missing or awkward translations. Compare the same scenario's numerical values before and after language changes; display separators may differ. JSON keys and numeric values must not change.
5. Submit an academy solution, reveal hints, reload, and verify progress is preserved across language changes. Check named scenarios containing non-English characters.
6. Check mobile layouts at 360, 390 and 768 CSS pixels; check desktop at 1280 and 1920. Test Tab navigation, focus indicator, reduced motion, contrast, overflowing content and console errors.
7. Re-run `packages/python/tools/verify_m1407_all.py` in the installed Python environment. If it enforces an older test count, review that constraint instead of suppressing a failure. The scientific parity baseline is 856 cases, 1069052 compared scalar fields, 22 matching rejections and 4296 independent mass checks.

## M16: first performance increment

After committing the localization changes, run the installer separately with `--performance` (dry run) and then `--performance --apply`. This moves EngineeringAcademy into a dynamic React import with a Suspense fallback. It is code splitting, not guaranteed off-screen deferred loading. Record Vite's actual new per-chunk and gzip sizes against the previous 536.61 kB / 154.60 kB JS chunk. Do not raise the warning limit to hide large chunks. Check direct Academy hash navigation and reloads on GitHub Pages, as well as the other labs. If this change fails, keep the localization commit and revert only the performance commit. The CSS additions focus on the language control, not a redesign of all existing pages.

Remaining M16 work: full responsive and accessibility audit, chart and layout refinement, browser automation (including scenario storage and exports), performance profiling and any further splitting. A genuine interactive 3D landfill visualization is not implemented; if retained in the release scope, add and verify it separately (including geometric accuracy, fallback view and mobile rendering).

## M17: alpha release gate

- Complete the translation audit for the promised language scope, or explicitly label the languages as partial preview support.
- Check the scientific validation docs, engineering assumptions and limitations. Numerical parity is software validation, not calibration or engineering certification.
- Update the root README with actual features, installation instructions, screenshots, test results, supported Python versions and known limitations; link this document, M12/M13 validation and M14 release docs.
- Build and verify the Python wheel and sdist using M14.08 instructions; do not confuse local installation with PyPI publication.
- Check both GitHub Actions workflows for the final commit, smoke-test the live GitHub Pages site, and test the clean installation path. Check the staged diff for credentials, virtual environments, build output, checkpoint files and local reports.
- Only after these gates pass, choose an alpha tag such as `v0.1.0-alpha.1` (if unused), create GitHub release notes and optionally attach verified Python distribution archives. PyPI publication is a separate decision requiring name availability and publishing credentials. No publication or tagging is done by this installer.
