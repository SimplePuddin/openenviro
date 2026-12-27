# Development guide

Start with [the roadmap](ROADMAP.md), [the current checkpoint](docs/development/checkpoint.json), [the handoff protocol](docs/development/handoff.md) and the [technical backlog](docs/development/technical-backlog.md). Check actual source and exact-commit evidence before choosing work. The repository is the source of truth, not prior chat messages.

## Continuation

1. Resolve `main` to an exact commit; inspect the current checkpoint. A committed checkpoint records the accepted **parent** and the intended current increment, not proof of its own acceptance.
2. Inspect the exact commit's push workflows: OpenEnviro CI/CD and OpenEnviro SDK Readiness. Check Python SDK when triggered. Inspect the `development-handoff` artifact and `validation:receipts/<commit>.json` when available. Validate identities and actual reports, not only the last line of a log. For OE-100 and later, also inspect the exact-commit core-test-identities sidecar and reviewed inventory; a public native receipt is not proof of local synchronization or backup completion. CI success alone is not a local Windows/Pages byte-match receipt. If evidence is unavailable, request the automatically generated private backup; do not invent acceptance.
3. Continue the largest coherent, reviewable slice from the accepted source. Never redo completed work or bypass an unresolved failed gate. Update the roadmap/checkpoint and documentation with source changes. Keep historical published tags immutable.
4. Make a single Windows CMD-friendly installation package with exact base/target Git trees, payload hashes, clean-worktree checks and safe rollback before commit. Run prior quality gates, new tests, lint/build, actual browser and offline checks, installed SDK checks and exact-commit CI/Pages checks automatically. After exact-source and cheap native build/asset preflight, an isolated `candidate/` branch may run hosted CI concurrently with the remaining native gates. Require all native checks, the identical candidate commit, both exact-branch push workflows and the additional Python SDK workflow when triggered to pass before main promotion; require fresh main-branch CI/Pages acceptance afterward. Stop on failure; retain a committed candidate for retry. Never force-push, reset or delete user files. Keep private evidence outside the working tree; package it automatically to Downloads.

Read [evidence continuity](docs/development/evidence-continuity.md) and the [ordered implementation queue](docs/development/implementation-queue.json). Review inventory changes explicitly, never regenerate acceptance expectations from a failed run.

Before changing a browser export or handling an import failure, read [Windows browser download incidents and regression checks](docs/development/windows-browser-downloads.md). Add reproducible incidents there and keep private evidence outside the public repository.

## Large deliveries

Use [V3.1](docs/development/V31_SCOPE.md) as a permanent coverage register. Preserve every original goal ID and title, the seven current work packages, the twelve APEX capability groups and the separate 140 historical work IDs. Never infer product acceptance from the plan. Track technical scope and each external prerequisite independently. Keep 10.02 and 10.04 as regression checks. Do not count automated tasks as pilots or grant rights, scientific acceptance or publication authority by implication.

Prioritize the shared engineering workspace. Inspect projectOwner, CityDesk, facilityNetwork V1, annual dispatch and input archives before changing storage. Extend the existing owner. Require an explicit operating calendar, material balance and a new revision after approval. Replay from inputs. Report unsupported loops and stale results. Check equivalent pointer and keyboard actions, undo, language changes, offline recovery and accessible alternatives together.

Group compatible changes into one user task with independently testable rollback boundaries. Keep one ZIP and one Windows CMD. Attach repairs to their original slot. PR43S was accepted after recovery in the final planned slot in [DELIVERY_12](docs/development/DELIVERY_12.md). Never add a thirteenth slot by default. Block on a failed municipal decision, legacy migration, recovery, distribution replay or 98-row register check. Record all unfinished work with its evidence, limit, dependency and next decision. No repeated implementation of accepted work.

**Current work order** · Prioritize the open scientific core, forward fraction routing and reproducible model comparisons. Run `python -B tools/science/golden.py` against the public Kütahya example. Keep P5, new Academy content and AI expansion deferred. Preserve prior coverage and Windows evidence as history.

**Historical work order** · [P4](docs/development/P4.md) covers delivery 4/7. [P3 Windows](docs/development/P3_WINDOWS.json) confirms opening the Academy only. Separate provisional impacts, access scenarios, local rights and market assumptions from external acceptance.

**Historical work order** · [P3](docs/development/P3.md), delivery 3/7. The [P2 Windows confirmation](docs/development/P2_WINDOWS.json) covers launch only. Keep the student export independent of the instructor answer key. Automation is never evidence of a participant. Preserve the two protected workshop checks. P4 follows with LCA, regional data and logistics.

**Historical work order** · [P2](docs/development/P2.md) is delivery 2/7. Keep the [P1.7 Windows evidence](docs/development/P1_7_WINDOWS.json) limited to automatic launch and the restored draft. Recheck P2 against the approved revision, old files, balance oracles, independent DXF reader and browser evidence. Continue with P3, offline Academy. Corrections stay in the affected delivery.

### Earlier increments

Continue [P1.6](docs/development/P1_6.md) from the isolated development branch. Preserve the [P1.5 Windows observation](docs/development/P1_5_WINDOWS.json) as reported startup only. Check annual views against each study’s own year, capacity deltas, failure focus, keyboard route tracing, reversible arrangement and the explicit 24/64 example. Do not project a design-year network into other years or use graph reachability as a source allocation. Keep the accepted 12/12 delivery and all input readers intact.

Preserve [P1.5](docs/development/P1_5.md) on an isolated development branch. Keep [P1.4 Windows](docs/development/P1_4_WINDOWS.json) as a maintainer confirmation of two tabs and a draft. Check each outlet independently, including compensating errors of one gram. Recheck study invalidation, selective reuse of an annual sorting feed, manual routing around cards, the 24-node / 64-route case and history-only OE-CITY/9. Preserve the nine older project readers and OE-CITY/1–8. No synthetic exercise authorizes deployment.

Continue [P1.4](docs/development/P1_4.md) on an isolated development branch. Preserve typed material compatibility, dry and organic transfers, both legacy allocation forms, exact annual mass, non-additive city totals and approval by CityDesk. Recheck the eight-node task, oldest compatible file header across all history states, stale approvals, pointer and keyboard equivalence and [P1.3 Windows preview boundary](docs/development/P1_3_WINDOWS.json). Do not infer site suitability from a matching port.

Preserve [P1.3](docs/development/P1_3.md) on an isolated development branch. Retain the [P1.2](docs/development/P1_2.md) regressions. Keep coordinates, incomplete drafts and tab history separate from the city file and approval ticket. Test pointer and keyboard placement, refusal of conflicting reroutes, tab recovery, stale revisions and revocation after undo. Treat the FIX1 Windows observation as launch evidence only. Test the one-receiver and two-receiver tasks together. Keep the daily V1 fields and each old file header intact. Select the narrowest supported reader across current, undo and redo states. Use distinct variables and typed checks for municipal file digests and independent replay paths. Keep preview evidence separate from release evidence. An additional installation requires an explicit budget decision.

## Licensing and provenance

Follow the [MIT License](LICENSE) and [third-party terms](docs/development/licensing.md). Preserve existing grants and attribution. Document external contributions and applicable permissions. Registry publication still requires authorization.

## Engineering contracts

- Preserve existing numerical solvers, public SDK exports, old archives and persisted data. Changes to a scientific model require explicit versioning, sources, independent reference calculations and compatibility tests. Use TypeScript/Python parity and independent conservation, not just duplicate implementations. No invented data, calibration, compliance or external validation.
- Separate measured, declared, synthetic, missing and derived inputs. Missing is not zero. Explicit units, period, boundaries and material destinations; no double counting. Core works offline independently of AI, UI and GIS.
- AI proposes and explains; deterministic tools compute. Approve changes explicitly, retain source/assumptions, handle invalid/missing data and stale results. No secrets in browser builds or logs.
- Maintain English/Turkish/German, accessibility, keyboard and responsive behavior. Existing production budgets: startup raw 800000, startup gzip 270000, largest JS 500000, offline total 1200000 bytes. Any future budget change requires explicit measured rationale and approval; no silent relaxation.
- Keep public presentation concise, use conventional descriptive commit messages, preserve authentic authorship and evidence. Do not rewrite history, fabricate contributions or publish private career plans. The maintainer's public role does not imply manual authorship of all generated code, external endorsement or completed peer review.
- Keep the current repository and package names until the approved final migration. A user account, package namespace, URL and file format are separate migration concerns. Do not publish registries, tags, DOI, rename accounts or request external endorsements without explicit authorization.

## Product quality and independent review

- Read [quality review](docs/development/quality-review.md) and [development-review skill](skills/development-review/SKILL.md). Select review roles from changed paths and require actual source, browser or independent numerical evidence. A simulated role, heuristic report or mock model request is not a human or separate live agent. Never claim external acceptance from these.
- Run the source and browser UX audits on the exact candidate; retain existing mandatory quality gates. The maintainer should only download a kit and run one CMD, not operate a separate agent UI. GitHub source and exact-commit `quality-review` artifacts are the shared review store. Optional external provider requests require explicit authorization; no credentials in repo, package, public logs or browser.
- Prioritize common form inputs, intuitive guided/advanced separation, explicit units, provenance, missing values, cross-field validation, neutral project entry, and useful quantitative graphics. Do not expose historical Sakarya examples as preferred city defaults or imply unverified values are measurements. Preserve historical replay and rights.
- Measure performance before claiming gains; only parallelize reviewed independent commands. Do not relax budgets, skip tests or introduce unnecessary infrastructure. Complete the next meaningful UI slice before expanding agent orchestration further.

- Keep form identity/state independent of deferred compute and result presentation. Lazy loading must not remove stable input contracts during invalid-to-valid transitions or archive apply/undo; retain exact restoration checks. Evaluate a production asset preflight before costly validation; keep intermediate stages isolated and promote only a fully accepted coherent tree. No hidden budget changes.

- Read [compiler lab](docs/development/compiler-lab.md). The static preflight is additive to the browser gate. At 90% of any production budget plan headroom before large new features; never raise hard limits silently. Hosted cache replay must not publish dependency tarballs or runtimes until redistribution rights and corresponding-source obligations are resolved.

- Keep the [deployment verification contract](docs/development/deployment-verification.md) synchronized with the actual production wire format. Exercise the real decoder on each built distribution in static preflight; require complete local/live byte equality and strictly parsed raw native browser evidence. Normalize Windows CRLF without loosening result acceptance.

## Large deliveries

Default to the largest coherent, reviewable delivery that lets a user finish a task. Start with the [12 delivery groups and item checks](docs/development/APEX_V2_TR.md) and the [capability register](docs/development/APEX_V2.md). Map the selected items to existing work IDs and accepted evidence. Group compatible engine, editor, accessible UI, export, replay, documentation and test changes in one release candidate. Include usability work from the first relevant change. Aim for one ZIP and one Windows CMD invocation per delivery. Group numbers impose no release order or installation count.

Keep architecture, model and interface changes independently reviewable, testable and reversible. Split when a dependency, external decision, validation or rollback risk requires it. Record why, which items remain and the next observable acceptance step in the handoff. Use focused checks during development, then run every required gate on the exact candidate before promotion. Report the user task gained, evidence, unresolved limits and next work. Preserve the existing budgets, scientific review and release approvals.

## Throughput without weaker acceptance

Use the [verification throughput contract](docs/development/verification-throughput.md). Group tightly coupled user-facing work (engine, editor, export, replay and tests) in a single candidate whenever its failure boundaries are diagnosable. Do not create separate commits merely to inflate counts. Keep the acceptance transaction isolated and exact: bounded native/hosted overlap, source/installed protocol checks with a resource-aware serial fallback, lockfile-keyed dependency downloads only, one fresh native production build with a second independent CI build and exact live byte comparison. No cached test results.
