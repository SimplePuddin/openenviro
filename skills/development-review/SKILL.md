---
name: development-review
description: Review OpenEnviro development changes, source provenance, usability, scientific assumptions, performance, and release evidence. Use when continuing this repository from GitHub, modifying forms or defaults, reviewing an increment, or interpreting synthetic browser and automated audit reports. Require reproducible observations rather than fictional user feedback; select only relevant review roles and preserve the mandatory quality gates.
---
# Development review

1. Resolve the accepted base and candidate tree using `AGENTS.md`, `ROADMAP.md`, `docs/development/checkpoint.json`, exact-commit GitHub Actions and the `validation` receipt. A committed plan is not acceptance of itself.
2. Read `references/review-roles.md`. Select relevant roles by changed paths; do not call a simulated role a human reviewer or independent agent execution. If a separate model/runtime is unavailable, use deterministic observations and label the scope accurately.
3. Execute the repository review tools from an isolated clean/staged source and approved local production build, with evidence outside the checkout. Follow `docs/development/quality-review.md` for commands. Do not run a live external API without explicit authorization, and never put secrets or local personal logs into GitHub artifacts.
4. Verify each finding against a source path and line, a specific browser observation, or an independent expected result. Separate proven failures, heuristic leads and untested hypotheses. A model's vote is not evidence. Inspect screenshots in context; do not infer a human's satisfaction from synthetic activity.
5. Prioritize correctness/data-loss/security blockers, then primary workflow completion, source clarity and accessible input design. Fix confirmed defects, add regression checks, and rerun the mandatory acceptance suite; do not weaken or auto-heal assertions to achieve a pass.
6. Return an evidence-linked report with test status, source tree and shell, reproducible steps, limitations, prioritized actions and unexecuted checks. Update checkpoint and roadmap. Keep private career plans out of public source and keep actual human/external review status unchanged.
