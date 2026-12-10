# Development quality review

The maintainer operates through one update kit and Windows CMD; GitHub remains the durable project home. This increment adds bounded independent preflight execution, an exact-source UX inventory, scripted browser observations and evidence-linked review routing. It does not change a scientific engine, public SDK, existing production asset or existing mandatory test.

## Evidence and roles

Read [Development Review](../../skills/development-review/SKILL.md) and [review roles](../../skills/development-review/references/review-roles.md). The skill is a repository instruction bundle, not a claim that it is installed in a user's ChatGPT account. The default workflow executes deterministic probes and selects review roles; other roles require separate evidence. A scripted browser observation is not an autonomous LLM session or human participant. No claim of external scientific acceptance, measured human satisfaction or WCAG compliance follows from these reports.

- Source inventory: TypeScript AST over the tracked `apps/web/src` tree, counting JSX sites and historical action labels. Dynamic sites can render multiple controls. Missing explicit ARIA attributes are inspection leads, not accessibility failures.
- Browser probe: fresh isolated local Chromium profile, verified production assets, local-only HTTP, screenshots, DOM field geometry/labels/description/provenance signals, desktop scenario and waste pages, Turkish mobile and narrow view. Verify the waste calculation (500,000 people at 1.2 kg/person/day = 600 t/day), Turkish decimal (1.25 = 625 t/day), and rejection of an ambiguous decimal. Interactions are scripted DOM events, not unassisted exploration. A failed browser launch or task fails the mandatory gate.
- Review routing: source and browser findings carry stable evidence IDs, scope, severity and expected behavior. The report marks `REVIEW` leads for inspection, not confirmed defects. No reviewer may change expected values, disable tests or publish on its own.
- Optional external model review: default `NOT_CONFIGURED`, no API request. Only after explicit authorization set `OPENENVIRO_REVIEW_ENABLE=1`, an approved `OPENENVIRO_REVIEW_MODEL`, and `OPENAI_API_KEY` in a private authorized execution environment. The adapter makes at most two read-only requests to the fixed OpenAI Responses endpoint (one per relevant role, maximum 1,000 output tokens per request). It sends bounded public synthetic evidence summaries, not local files, credentials or user projects. It cannot execute tools, write source or accept a release. Output is untrusted proposals keyed to existing findings, stored only in the private local evidence folder. Mock transport tests do not establish live provider compatibility. No external calls in the GitHub workflow.

## Performance

Only explicitly audited independent Node test and no-emit compiler commands from the original native preflight list run concurrently. Everything else retains its dependency order and required receipts. The adaptive worker budget reserves memory, caps concurrency at four, and falls back to one when memory is unknown. Set `OPENENVIRO_PREFLIGHT_WORKERS=1` for a serial diagnostic run. No test-result caching, silent retries, skips, numerical tolerance changes or auto-healing. Per-task logs and timings are private. Timeouts fail the group and terminate the affected task process group; no acceptance is possible on a partial run. Source ZIP uses one Git archive operation plus complete blob and inventory verification, rather than one Git subprocess per file.

## Reproduce

With locked dependencies, Node24, Python and supported Chromium available, from a clean repository or precisely staged candidate, use an evidence path outside the checkout:

```bash
python -B -m unittest discover -s tools/development
node --test tools/development/ux_contract.test.mjs
TREE=$(git write-tree)
node tools/development/source_audit.mjs --root . --tree "$TREE" --out /tmp/oe-source-audit.json
node tools/development/browser_audit.mjs --dist apps/web/dist --tree "$TREE" --out /tmp/oe-browser-audit
python -B tools/development/review.py --source /tmp/oe-source-audit.json --browser /tmp/oe-browser-audit/report.json --out /tmp/oe-review.json
```

The update kit and GitHub Actions run the commands automatically. The `quality-review` CI artifact holds synthetic observations and screenshots for the exact commit. Inspect it alongside `development-handoff`, the main web/SDK/Python workflows, and the `validation` native receipt. The native timing and optional model output remain private. CI evidence does not replace native acceptance. Report absent/unavailable evidence explicitly.

## Next product slice

Prioritize neutral project entry, common parameter components and a focused waste/city pilot. Inventory each input's unit, source, applicability, validation, missing value and dependencies. Place historical Sakarya examples behind clearly named optional examples, not primary reset actions, while preserving historical replay and data rights. Use actual desktop and mobile screenshots and independent calculation checks. Integrate thermal and common facility routing after the form/provenance foundation is established; do not delay a meaningful product slice to build a larger agent platform.

## CI source hygiene and portability

Development tests run in a pinned Python 3.13 environment with `-B` and inherited `PYTHONDONTWRITEBYTECODE=1`. `ci_preflight.py` verifies a clean checkout before and after test discovery; it rejects generated or other untracked source instead of ignoring or deleting it. Both Linux and Windows exercise the same development gate. The independent exact-tree source audit remains strict. Candidate branch runs collect real review and source evidence without deploying Pages; both exact-branch workflows must pass before main promotion, followed by fresh main acceptance.
