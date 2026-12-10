# Review roles and evidence

| Role | Trigger | Required evidence |
| --- | --- | --- |
| form-audit | Form, parameter or locale changes | Source sites, visible labels/units/help, invalid and recovery tasks, mobile/keyboard observations |
| data-provenance | Default data, imports or models | Source, period, geography, units, measured/declared/synthetic/derived classification; no silent historical preset |
| ux-review | Navigation, design, beginner workflow | Clean browser trace, exact screenshots, task output; no simulated satisfaction or human-time claims |
| scientific-review | Model, units, routing or archive changes | Independent equations/references, domain/limits, conservation, numerical parity; no fabricated certification |
| architecture-review | Project state, dependencies or integration | Dependency direction, data ownership, explicit mutations, migration and failure tests |
| performance-review | Build/test orchestration or large feature | Identical test coverage, measured wall time, resource budget, safe ordering and fail-closed behavior |
| security-review | Secrets, imports, AI, permissions, release | Trust boundaries, least privilege, input bounds, no secret publication, negative cases |
| release-review | Every release candidate | Exact source and mandatory tests, installed SDKs, CI/Pages identity, external limitations |

## Issue contract

Each issue identifies its evidence (`path:line` or an observation ID), expected behavior, observed fact, severity (`BLOCKER`, `HIGH`, `REVIEW`), and whether it is reproduced. Separate the source inventory's heuristic signals from confirmed product defects. Reject speculative claims and duplicate issues. Never authorize automatic code modifications or publishing based only on review prose. Limit automated review effort by risk and avoid endless feedback loops.

## Form and data design acceptance

Use shared engineering inputs with explicit labels, units, localized decimals, inline help, valid ranges and contextual cross-field checks. Make missing values distinct from zero. Distinguish source-supported data, user declarations, synthetic teaching assumptions and derived results. Prefer a neutral new project and optional, clearly labelled historical examples. A graphic must communicate quantities, geometry, time, uncertainty or a decision; avoid decorative simulations misrepresented as physical models. Preserve existing files, core formulas, old archive compatibility and offline usage.
