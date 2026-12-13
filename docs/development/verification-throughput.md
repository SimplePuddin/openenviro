# Verification throughput

PR34B is a candidate based on PR33B FIX2. Its parent is recorded in the checkpoint and has matching native acceptance and exact main push workflows. The package includes PR34A. It applies once to that parent.

## Scope and evidence

The parent Windows Connect artifact 16647741615 recorded 237.337 s and 215.750 s for the source CLI and MCP commands, then 207.291 s and 196.007 s for their installed counterparts. The Ubuntu artifact 16647632098 recorded 158.102 s, 142.414 s, 131.379 s and 125.662 s. These are individual command durations from SDK Readiness run 49045357955. A sum of overlapping commands cannot establish elapsed time.

Each installation writes private timings for commands, candidate and main CI waits, the parallel verification groups and the whole transaction up to backup. Compare matched runtimes, resource budgets, test names, package inputs and fresh versus populated download caches. The package's preparation record compares the supplied PR34A with this increment on Linux. Windows and deployment timings must come from their own runs.

## What runs together

- The native installer verifies the parent, creates a detached candidate and checks the exact Git tree. It builds the web distribution once. It checks every file, deployment decoder, original budgets and full distribution fingerprint. After this and the pinned three-studio comparison, candidate CI can run while local browser, SDK, installation and audit checks continue.
- With at least three available task slots the web checks and npm SDK build share a budget with Connect. Connect receives two slots. At lower budgets the lanes run one after the other. Numerical parity and Python packaging begin after both lanes pass. The budget respects CPU affinity, cgroup v2 quotas and free memory, reserves headroom and never exceeds four slots. Unknown memory means one slot. The installer accepts `--serial` to disable the new local overlap.
- Source model suites, CLI and MCP, 20 separate missing-input probes, and installed suites run in separate phases. Individual Node test invocations process one file at a time. The CLI and MCP pair uses at most two slots. Every suite owns its logs and temporary directory. The installer rechecks raw TAP against the inventory before promotion. Running `tools/connect/verify.py --serial` keeps the same verification requirements.
- On failure, stop scheduling work. Reject incomplete groups, mismatched identities, missing logs, duplicate tests, cancellation, failures, skips and TODO results. Never substitute a previous run. A failing native or candidate job blocks main promotion. A main or live verification failure after promotion is recorded separately. No automatic force push or reset.

## Reuse boundaries

- One TypeScript program compiles the union of required studio roots in a temporary directory. Each renderer includes only its reachable modules. The single-output entry points still work. CI builds two hosted files together. Native verification also includes the connected workspace. Each original embedded, offline browser, export and replay gate remains independent.
- Full native verification repeats lint, static analysis of the actual output, exact commit/tree and byte comparison, coverage and browser tasks. Independent CI web builds, compiler replay and the live Pages comparison remain mandatory.
- The CLI loads models inside the bounded worker. Discovery and failure formatting still use the original facade. Strict schema validators are compiled when first needed. Source tests and package builds compile all 54 advertised schemas and the common result schema. Package builds also test all 27 SDK output validators. The isolated worker, deadlines and model identities stay unchanged.
- Native npm download directories are separated by package, lockfile, package metadata, runtime, OS and architecture. Require a public registry URL and SHA-512 integrity for every dependency. Install with npm ci every time. CI uses lockfile-keyed package-manager caches. The Python cache key covers the interpreter and build inputs. Python build tools remain unpinned. Never reuse a virtual environment, node_modules, acceptance report or cross-run production output.
- CLI and MCP suites use private, disposable Node compile caches. These contain compiled code only, disappear with the suite and never enter the installation, evidence or audit caches. Offline npm installation still requires a fresh empty cache, disabled lifecycle scripts and a verified tarball. The Connect production dependency audit remains mandatory.

## Updating a coherent package

A single candidate covers each related runtime, build, integration, test and documentation change. Use the same pattern for the next connected-workspace increment. Keep independent evidence per component so one failed group identifies the repair. Keep unrelated release and scientific changes separate.

The file `tools/connect/test-inventory.json` pins 22 TAP streams. Each digest hashes the UTF-8, sorted, newline-terminated test names, preserving exact spelling. Before an intentional test change, compare the original and revised raw test names, inspect every deletion and update the affected entries only. Do not regenerate expected values during verification. The reference sets came from matching Linux and Windows parent logs, plus PR34A's strict schema test and 205 source WtE adapter tests. The previously dormant adapter now checks the actual 27-tool contract. The installed suite retains its original 219 WtE cases.

Full acceptance requires the exact candidate and main workflows, a native receipt and exact live bytes. This change makes no scientific, human usability, registry release or deployment claim.
