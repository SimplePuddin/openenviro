# D04-D05: Annual chart exploration and appearance

This presentation-only update extends the verified v0.4 alpha workspace without altering any engineering model, SDK version, saved scenario schema, or previous release.

## Features

- Persistent dark (default), light and system appearance; the setting uses a dedicated localStorage key, synchronizes between tabs, and degrades safely when storage is blocked. The light palette maps the reviewed legacy presentation colors while preserving the dark values as CSS fallbacks. EN/TR/DE controls and labels are included.
- Read-only annual chart inspectors in the city dashboard, population chart, and three gas/energy/climate charts. Choose any existing year, step forward/backward, return to the design year, compare the absolute change from the preceding row, or download the complete annual data as UTF-8 CSV. The inspector does not edit the engineering design year. No extra scientific interpolation, unit conversion, or recalculation is performed.
- Missing/nonfinite data is not turned into zero. CSV numerical values are serialized without display rounding; text headings are escaped and formula-like headings protected. The existing accessible tables and SVG line patterns remain intact. Display rounding is unchanged; CSV has full numerical precision.
- Separate React framework and locale-data chunks using Vite 8/Rolldown groups. The production browser gate requires separate framework and locale-data chunks and no emitted JavaScript asset greater than 500,000 bytes. This is a maximum per-file budget, not a claim of reduced total transfer or measured faster startup.
- Production tests cover five chart inspectors, exact table values, actual CSV download, local preference, system color scheme changes, selected computed color contrasts, 12 new light-theme locale/viewport combinations and offline persistence. Eight screenshots are written outside the repository by the installer.

## Limitations

These tests do not certify every WCAG 2.2 AA criterion, all browsers, or every possible design workflow. The theme covers the pinned current application palette; the standalone engineering HTML report retains its existing print presentation. An observed browser or size-budget failure blocks deployment. Chart CSV uses decimal points and comma separators, independent of display language. Native spreadsheet import may require selecting UTF-8 and comma as the separator. Numerical values are screening estimates, not regulatory approval or independent field validation.

## Verification

The automatic installer checks the exact source commit, individual source blob identities, complete payload integrity, Git staging and source tree identity before and after all SDK quality checks. The previous 1,434 TypeScript and 261 Python test baselines and scientific parity must continue to pass. No npm/PyPI publication or new release is performed by the design installer.
