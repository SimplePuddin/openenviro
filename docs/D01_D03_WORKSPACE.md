# D01–D03 — Workspace foundation

The verified v0.4.0-alpha.1 engineering engines, scenario storage keys, JSON schemas and release artifacts are unchanged. This presentation-only update introduces an accessible responsive workspace, multilingual quick navigation and a shared dark design foundation. All existing labs stay mounted; navigation is fragment-based and does not recreate their draft state. The city population and waste links follow the actual workspace mode.

## Design decisions

- A graphite/forest palette with restrained green accents, high-contrast text, visible focus, a consistent scale and tabular numerical results. System fonts avoid external network dependencies.
- Desktop sidebar with eleven real destinations; a compact, keyboard-operable disclosure menu at smaller widths. Search indexes all three supported language labels and common engineering terms; Enter activates a unique match. Escape closes an expanded mobile menu and restores focus.
- The hero is a workspace entry, not a fabricated engineering dashboard. Existing city data, engineering plots, CSV/XLSX tools and Academy are retained.
- Shared form, table, status and card styles improve hierarchy without introducing unit conversion, new defaults or altered precision. Native controls remain native. Existing inline styles and complex lab-specific chart details are intentionally retained for the next design pass.
- No third-party runtime dependency, analytics, external font fetch or storage migration is introduced.

## Acceptance

Existing scientific tests, lint, production build, PWA checks and Python parity gates remain mandatory. New navigation tests cover language/mode routes, multilingual search, unknown queries and copy parity. The existing Chromium gate also checks real routes, keyboard focus, search, preservation of independent drafts, connected targets, mobile disclosure and horizontal reflow at 320/360/768/1280/1440 px in English, Turkish and German. Local install captures actual production screenshots into an external evidence directory. Screenshots are evidence, not a claim of visual regression or WCAG certification.

The redesign remains alpha. A complete light theme, deeper lab-level grouping/validation, chart refinements, visual snapshot baselines, additional browser engines and independent accessibility audit remain later work. Public registry authorization is separate from this UI update.
