# M18.02 — Population CSV import UI

The M18.01 parser is reused without modification. A file is decoded as strict UTF-8, limited to 5 MiB before reading, and parsed with explicit delimiter and numeric format. The most recent file selection wins. Changing options recomputes the preview. The current result is never used when parsing fails.

The preview contains the first ten sorted rows; the user can expand all rows. Only an explicit copy action transfers the first and last endpoints to the existing Population Lab draft. City name is unchanged. A valid 1–100 year existing projection horizon is retained; otherwise a 35-year horizon is suggested in the draft. The existing Apply scenario validation remains the only way to commit the draft. Use population remains the existing downstream action. Resetting to Sakarya clears the import panel; clearing the preview does not undo fields already copied. No historical data is written to browser storage or transmitted. All intermediate observations are retained in the preview, not fitted by the current endpoint models. This is not annual-series fitting or CSV export.

## Manual acceptance

- Import a UTF-8 CSV with headers `year,population` and rows `2008,851292`, `2015,950000`, `2025,1123693`. Verify sorted preview and unchanged projection before Apply scenario.
- Import a semicolon CSV with Turkish grouping (`2008;851.292`, `2025;1.123.693`) using the explicit controls. English grouping with comma delimiter requires quoted population fields.
- Reject a duplicate year, invalid UTF-8 and files over 5 MiB. Verify no copy button exists for an invalid preview. Select a valid file, then an invalid file: old valid rows must not remain. Select two files rapidly: only the latest may appear.
- Copy endpoints to form; verify city and valid end year stay intact. Edit city/end year as needed, apply; verify the same results as manually entered endpoints. Confirm Waste Lab is not updated unless Use population is selected.
- Switch all three interface languages and reset to Sakarya. Verify CSV preview is cleared by reset; existing scenario controls remain functional.
- Run core regression, web lint and production build. Browser testing is separate from unit tests.
