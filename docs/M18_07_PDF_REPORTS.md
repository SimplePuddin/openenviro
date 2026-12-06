# M18.07 - Print / Save as PDF

Engineering Report Studio now includes a native **Print / Save as PDF** action, available for both summary and full reports in English, Turkish and German. It uses the same `createEngineeringExport` and `encodeEngineeringReport` functions as M18.06. Only trusted print CSS is added; all report content, units, notes, warnings, missing values and calculation assumptions remain identical.

## Use

1. Select the applied or saved scenario and summary/full detail in the Data Export panel.
2. Click Print / Save as PDF. The standalone report opens in a new report tab/window and requests the browser's print dialog.
3. Choose Save as PDF (or a physical printer), A4, 100% scale. Disable the browser's own headers/footers if duplicate; compatible engines print the OpenEnviro footer and page counters from CSS. Background graphics can be enabled if necessary.
4. Save the file using the browser dialog. Cancellation leaves the report tab open; Ctrl+P can retry. A blocked popup is explicitly reported; allow the popup or use the existing HTML download and print it locally.

This is browser-native PDF output, not a direct binary PDF encoder or silent file download. No server, external font, external API or new npm package is required. Browser settings and pagination support vary. Page margin counters are progressive enhancement. The native dialog and user's final save destination are not controlled by the app. The app reports a print request, not successful PDF saving.

## Data integrity and safety

The printable report keeps the M18.06 restrictive CSP, escaped data, no scripts and no network resources. The new tab is opened synchronously from the click and its opener is cleared before writing the generated report. The original sandboxed preview is unchanged. Failure to open or prepare the report is surfaced; only the failed report tab is closed. Missing gas results and unavailable values remain distinct from zero. Canonical technical names and diagnostics are English. No live individual lab settings, fleet sizing or full site design are added by this feature.

## Validation

Run `node --test packages/core/tests/engineeringReportPrint.test.ts` and the full core suite, lint and production build. Tests check report body parity, immutability, print styling, rejected inputs, popup failures, call order, cleanup and literal hostile labels. In an isolated fixture, Chromium generated six A4 PDFs (summary/full x EN/TR/DE); searchable text, page numbering, page dimensions and text bounds were checked. The report tab was tested with a print spy, not a real OS printer dialog. Real browser behavior can vary; no claim of cross-browser printer/PDF equivalence or full project browser acceptance is made.
