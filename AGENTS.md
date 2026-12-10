# Development guide

Start with [the roadmap](ROADMAP.md), [the current checkpoint](docs/development/checkpoint.json), [the handoff protocol](docs/development/handoff.md) and the [technical backlog](docs/development/technical-backlog.md). Check actual source and exact-commit evidence before choosing work. The repository is the source of truth, not prior chat messages.

## Continuation

1. Resolve `main` to an exact commit; inspect the current checkpoint. A committed checkpoint records the accepted **parent** and the intended current increment, not proof of its own acceptance.
2. Inspect the exact commit's push workflows: OpenEnviro CI/CD and OpenEnviro SDK Readiness. Check Python SDK when triggered. Inspect the `development-handoff` artifact and `validation:receipts/<commit>.json` when available. Validate identities and actual reports, not only the last line of a log. CI success alone is not a local Windows/Pages byte-match receipt. If evidence is unavailable, request the automatically generated private backup; do not invent acceptance.
3. Continue the largest coherent, reviewable slice from the accepted source. Never redo completed work or bypass an unresolved failed gate. Update the roadmap/checkpoint and documentation with source changes. Keep historical published tags immutable.
4. Make a single Windows CMD-friendly installation package with exact base/target Git trees, payload hashes, clean-worktree checks and safe rollback before commit. Run prior quality gates, new tests, lint/build, actual browser and offline checks, installed SDK checks and exact-commit CI/Pages checks automatically. Stop on failure; retain a committed candidate for retry. Never force-push, reset or delete user files. Keep private evidence outside the working tree; package it automatically to Downloads.

## Engineering contracts

- Preserve existing numerical solvers, public SDK exports, old archives and persisted data. Changes to a scientific model require explicit versioning, sources, independent reference calculations and compatibility tests. Use TypeScript/Python parity and independent conservation, not just duplicate implementations. No invented data, calibration, compliance or external validation.
- Separate measured, declared, synthetic, missing and derived inputs. Missing is not zero. Explicit units, period, boundaries and material destinations; no double counting. Core works offline independently of AI, UI and GIS.
- AI proposes and explains; deterministic tools compute. Approve changes explicitly, retain source/assumptions, handle invalid/missing data and stale results. No secrets in browser builds or logs.
- Maintain English/Turkish/German, accessibility, keyboard and responsive behavior. Existing production budgets: startup raw 800000, startup gzip 270000, largest JS 500000, offline total 1200000 bytes. Any future budget change requires explicit measured rationale and approval; no silent relaxation.
- Keep public presentation concise, use conventional descriptive commit messages, preserve authentic authorship and evidence. Do not rewrite history, fabricate contributions or publish private career plans. The maintainer's public role does not imply manual authorship of all generated code, external endorsement or completed peer review.
- Keep the current repository and package names until the approved final migration. A user account, package namespace, URL and file format are separate migration concerns. Do not publish registries, tags, DOI, rename accounts or request external endorsements without explicit authorization.
