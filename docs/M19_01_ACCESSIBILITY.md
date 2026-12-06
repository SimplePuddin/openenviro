# M19.01 — Accessibility foundation

This is an incremental accessibility change, not a WCAG conformance claim.

- A keyboard-visible, localized skip link bypasses introductory content and focuses the Engineering Labs heading. Its native hash link remains a fallback.
- The module link grid is a named navigation landmark. Existing module destinations and connected/independent workspace behavior are unchanged.
- The independent waste form exposes invalid input state and associates invalid fields with its existing live result. The numeric validity predicates are identical to the prior code.
- High-contrast focus outlines, forced-colors handling, reduced-motion scrolling and narrow-viewport padding are provided. No overflow is hidden on the page to conceal layout issues.
- No dependencies or engineering formulas change. Existing language preference storage and document language management remain in place.

Automated tests cover skip labels, focus order, missing targets, reduced motion and waste draft validation. The normal full test, lint and production build are required before committing.

Remaining work: full-app keyboard and screen-reader coverage, automated accessibility audit, table/chart alternatives, localization completeness, and real 320 px / 200% zoom testing. An isolated browser fixture is not evidence of application-wide conformance.
