# Workspace launcher and permanent product acceptance (D17–D18)

The latest published alpha (v0.5.0-alpha.1) is the verified baseline. This update changes the web presentation and its acceptance tools, not the model equations, saved-scenario schema, Python SDK or npm SDK. The previous release and tags remain unchanged.

## Workspace help

- Use **Find a tool** in the header or **Ctrl+K / Cmd+K** from outside an editable field. The native modal has a named heading, keyboard selection, Escape, and focus restoration. Search uses the existing three-language engineering navigation catalog and chooses the destination for the current connected/independent mode. Selection does not apply model inputs or write to storage.
- The overview's Getting started section links to the city scenario, independent model settings, Academy, scenario library, source, releases and issue reporting. Local backup guidance distinguishes saved city/Academy records from ephemeral laboratory drafts.
- HTML includes a local icon for social previews, nonrestrictive viewport, canonical site URL and a readable three-language no-JavaScript message. The social metadata is not an external runtime dependency.

## Continuous acceptance

`node --test tools/product_audit.test.mjs tools/product_assets.test.mjs` covers the semantic audit and startup budget logic. The main production browser gate now always runs the D15 semantic audit (24 theme/language/viewport combinations), startup inventory and byte budgets, and launcher/guide tests including real offline navigation. The prior 56 acceptance checks remain mandatory. The full regression and packaging pipeline still runs before Git push; CI repeats acceptance before Pages deployment.

| Budget | Limit (bytes) |
|---|---:|
| Largest JS chunk | 500,000 |
| Initially referenced JS, raw | 800,000 |
| Initially referenced JS, local gzip estimate | 270,000 |
| Full offline shell including worker and manifest | 1,200,000 |

These budgets are file-size measures, not measured network transfer or page loading time. Targeted DOM and Chromium accessibility-tree checks are not WCAG conformance certification. Independent scientific validation, accessibility testing with real assistive technologies, and real user review remain necessary for a stable release. This change does not assert those external activities have occurred.
