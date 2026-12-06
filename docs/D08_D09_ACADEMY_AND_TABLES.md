# D08-D09: Academy Studio and engineering table readability

## Presentation-only scope

The six Academy missions, calculation functions, score policy, hints, validation,
progress schema, city scenario schema, and published SDKs are unchanged.

- Search canonical and translated mission titles, descriptions and difficulty.
- Filter using saved progress: not attempted, in progress, or completed. An
  unavailable progress snapshot is never treated as unattempted.
- Filtering does not change the active mission or discard its draft.
- Previous/next mission controls and direct section links keep the learning flow
  navigable. Decisions still use the original validation and scoring engine.
- Step controls move by exactly one catalog step; they stop at legal bounds.
  The native range input and keyboard operation remain available.
- History filters apply before the newest-ten display limit. Attempts are not
  changed or resaved. Backups and explicit restore/reset confirmations remain.
- Wide engineering tables scroll within their existing containers on narrow
  screens instead of breaking numbers into single digits. Print rules remove
  the new screen-only minimum widths.

## Quality gate

Run `tools/sdk/quality.py --mode all --out <new external directory>` with the
existing Node 24 and Python development environment. The browser audit uses a
new disposable Chromium profile, not real user progress. It exercises six
missions, bounded step controls, draft retention, a failed and a completed
attempt, actual JSON backup download/restore, stale write guards, 24 theme /
locale / viewport combinations, mobile table readability and offline progress.

D08-D09 adds 63 presentation-only unit tests and nine production browser checks.
It does not claim full WCAG certification, real-world engineering approval,
independent benchmark validation, or stable v1.0 readiness. No new npm/PyPI
publication or GitHub Release is performed by this installer.
