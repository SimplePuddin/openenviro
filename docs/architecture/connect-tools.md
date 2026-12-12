# Local CLI, Skill and MCP application

PR11 introduced `@simplepuddin/openenviro-connect`; PR12 extends the local candidate to version `0.1.0-alpha.2`, a separate local Node application over the accepted OpenEnviro calculation engines. It implements the first connected CLI / repository Skill / local MCP delivery for F06. The package is private and distributed as a local `.tgz`; the existing public TypeScript and Python SDK versions remain unchanged.

## One executable contract

All three interfaces call `packages/connect/src/facade.mjs`. That facade bounds and clones JSON, validates the tool input with JSON Schema, calls the existing engine or project adapter, validates the actual output against a specialized result schema, and returns one versioned envelope. The CLI's file handling and the MCP transport sit outside the numerical boundary. The Skill supplies instructions and invokes the version-checked CLI or discovers the same MCP catalog; it does not implement arithmetic in prose.

The executable catalog is available with `catalog`; `schema TOOL` returns the exact input/output pair and capability annotations. Generated snapshots live in `docs/schemas/openenviro-tool-catalog-v1.json` and `openenviro-tool-result-v1.schema.json`. The verification gate compares them with executable source, so documentary schema drift fails acceptance.

| Tool | Engine or contract | Required behavior |
| --- | --- | --- |
| `project_population` | Existing endpoint population solver | Two explicit observations and an explicit target year; positive safe whole populations |
| `calculate_waste` | Existing daily waste solver | Explicit population and kg/person/day rate; result in metric tonnes/day |
| `design_landfill` | Existing landfill geometry and sizing | Explicit volume, height, slope, aspect, reserve, support area, rounding increment and site-area constraint; `null` explicitly omits that constraint |
| `simulate_methane` | Existing annual cohort methane solver | Explicit consecutive accepted-waste rows, decay, methane potential/fraction, final year and caller-declared volume basis |
| `explain_parameter` | Actual parameter register or direct-model schema | Explain supported units/ranges and return `suggestedValue: null`; never invent a field value |
| `validate_scenario` | Canonical V1–V6 parsers and replayers | Distinguish schema validity from numerical readiness |
| `inspect_project` | Original document/archive readers | Expose input, model, scope, source declarations and fresh replay |
| `replay_project` | Original project engines | Recalculate supplied inputs; reject stale or forged archived results |
| `compare_scenarios` | Compatible replayed projects | Explicit baseline and numeric deltas with units; preserve incompatibility |
| `generate_report` | Same project inputs and replay | Structured JSON or escaped, self-contained HTML in English, Turkish or German |
| `export_project` | Original canonical archive encoders | Preserve the appropriate V1–V6 format and original model identity |

See [project tool contracts](connect-projects.md) for archive scope, compatibility rules, provenance and exact project bounds. Scenario comparison does not optimize, rank or silently interpolate scenarios. Unrelated model scopes, calendars, material streams or units do not become comparable merely because labels match.

## Result and failure semantics

Every individual tool returns `openenviro-tool-result-v1` with `tool`, `status`, `locale`, `data`, `issues`, `warnings`, `provenance` and `model`. The model records package/version and numerical model identity; project results use the imported document's actual model fingerprint. Comparable scenarios retain their common actual model. Direct-model fingerprints bind the accepted LF numerical source files. Input identity is SHA-256 of canonical key-sorted JSON, not a claim that the caller's evidence is true.

Statuses are `READY`, `MISSING_INPUT`, `INVALID`, `UNSUPPORTED` and `ERROR`. A `READY` envelope must contain the tool's typed non-null data. Missing direct-model inputs have no numerical result. Valid unfinished projects may retain structured metadata and an archive while calculation status remains `MISSING_INPUT`. Scientific acceptance is separate: numerical readiness does not resolve `OPEN_REFERENCE_DISCREPANCY` for the published methane example or `BLOCKED_EXTERNAL_ACCEPTANCE` for independent scientific review.

Source declarations are always marked `USER_SUPPLIED_UNVERIFIED`. The project adapter also retains per-parameter and per-component provenance already carried by the document. Titles, notes, citations and source URLs are inert data. They are neither executed nor fetched. HTML output escapes these strings and uses a restrictive content security policy without scripts or external assets.

Direct-model unit maps use explicit result paths, including nested geometry and annual gas rows. Fractions remain fractions. Wet input mass, dry mass, annual rate, hourly rate and cumulative volume remain distinct. Methane volume basis is caller declared and retained; the adapter does not infer standard pressure or temperature.

## CLI usage

Node 24 or newer is required. In a source checkout with locked dependencies installed:

```text
node packages/connect/src/cli.mjs --version
node packages/connect/src/cli.mjs catalog
node packages/connect/src/cli.mjs schema calculate_waste
node packages/connect/src/cli.mjs run calculate_waste --input waste.json
node packages/connect/src/cli.mjs inspect --archive project.openenviro
node packages/connect/src/cli.mjs report --archive project.openenviro --format html --locale tr --output report.html
```

A synthetic `waste.json` request can explicitly supply:

```json
{
  "population": 100000,
  "wasteRate": 1.2,
  "locale": "tr",
  "sourceDeclarations": [
    {"field": "population", "kind": "assumed", "citation": "Original synthetic teaching example"},
    {"field": "wasteRate", "kind": "assumed", "citation": "Explicit synthetic illustrative assumption"}
  ]
}
```

The existing waste engine returns 120 metric tonnes/day for those explicit inputs. This example is synthetic; it is not a site measurement. `--input -` reads UTF-8 JSON from stdin. The CLI rejects malformed UTF-8 instead of silently replacing bytes.

Select exactly one of `--input`, `--project` or `--archive`. JSON results go to stdout and diagnostics to stderr. `--output` creates a new file exclusively and never replaces an existing path. `export --output` writes archive bytes; `report --format html --output` writes HTML. Other ready results write the result JSON. Saving an unfinished but valid project requires `export --allow-draft --output NEW.openenviro`; it still returns `MISSING_INPUT`, exit code 2 and a draft-written diagnostic. This flag never bypasses invalid input or an execution error.

| Exit | Meaning |
| --- | --- |
| 0 | Ready |
| 2 | Missing or invalid calculation input; includes an explicitly saved valid draft |
| 3 | Unsupported operation |
| 4 | Calculation, worker, deadline or cancellation failure |
| 5 | File, CLI usage or input-decoding failure |

`batch` accepts 1–16 explicit `{tool,args}` requests and evaluates them sequentially. Each result retains its own status. Any non-ready result makes the batch status `ERROR` and its exit nonzero; a partially successful batch cannot masquerade as complete success.

## Local MCP

`dist/mcp.mjs` starts a local stdio server using the official TypeScript SDK 2.5.0. The server supports protocol revisions `2026-07-28` and `2025-11-25` through the official compatibility transport. Both are tested using real subprocesses and the official SDK client. There is no HTTP listener, account requirement, telemetry integration or remote service.

The server exposes only the fourteen calculation tools. Tool arguments contain JSON project data or canonical archive base64, not arbitrary filesystem paths. It does not offer shell execution, arbitrary file writes, URL fetching or registry installation. Computation failures use the common result envelope with MCP error signaling; unknown protocol methods and tools remain protocol errors.

Client configuration is host specific. A compatible host should launch the chosen absolute Node executable with the absolute installed `dist/mcp.mjs` path. PR11 does not modify personal client configuration. Official-client protocol tests do not establish registration or live product acceptance for every commercial AI client.

## Bounds and cancellation

| Boundary | Limit |
| --- | --- |
| Shared JSON input / output | 8 MiB / 16 MiB |
| JSON nesting / visited nodes | 64 / 250,000 |
| Project JSON or archive | 1 MiB; original format restrictions also apply |
| Project comparison | 2–8 scenarios |
| Direct methane accepted-waste series | At most 200 consecutive annual rows |
| Direct methane result horizon | At most 500 annual rows |
| CLI batch | 1–16 requests |
| Worker execution | 10 seconds by default; explicit 1–30,000 ms override |
| Concurrent workers | 2 |
| MCP framed message | 8 MiB plus bounded framing overhead |
| MCP outstanding requests / per-tick messages | 32 / 128 |

JSON guards reject nonfinite numbers, accessors, unsafe prototypes/keys, cycles and sparse arrays. Tools use an allowlist; workers load a fixed sibling module. Synchronous calculations run in bounded worker threads so timeout or cancellation terminates the actual computation. Worker output cannot contaminate the protocol stream. Transport overflow closes owned input and workers instead of leaving a hung pipe.

## Build, offline distribution and acceptance

`node tools/connect/build.mjs ROOT EMPTY_OUTPUT` typechecks and compiles only the existing core dependency closure plus the app adapters into a new directory outside the repository. It includes the repository Skill, exact tool catalog, application license and locked runtime dependency trees with their licenses. It does not add the application or MCP SDK to the web runtime.

`python tools/connect/verify.py --root ROOT --output NEW_OUTPUT --browser-dir FRESH_MATERIAL_BROWSER_EVIDENCE` is the permanent application gate. It executes source tests, checks schema snapshots and missing inputs, builds and packs the real `.tgz`, and installs that exact file with an initially empty npm cache and `--offline --ignore-scripts`. It then runs installed CLI/MCP tests, strict ESM and CLI shim checks, nine actual Python numerical comparisons, Skill structure and launcher checks, and a production dependency audit. Runtime subprocess tests explicitly deny network APIs; package-management audit runs separately and requires actual audit data.

Both canonical and raw source bytes plus Git HEAD must remain unchanged from the start to the end of the application gate. All fifteen named acceptance steps are required. Reports preserve per-command exit codes, logs, package hash and all actual suite counts. Source and installed counts are reported separately from the existing core, browser and public SDK gates.

The `SDK Readiness` workflow adds Ubuntu and Windows application jobs using Node 24 and Python 3.13. The existing product jobs remain in place. The PR11 installer runs the application gate before the full product acceptance, preserves the accepted FIX1 atomic retry/rollback behavior, and requires the complete accepted web asset map to remain byte-identical. A local candidate report is not a native Windows, exact-commit GitHub Actions or Pages acceptance receipt; those are recorded by the installer after the corresponding real steps pass.

## Skill and remaining work

`skills/openenviro/` is the repository distribution template; the built app carries it in `skill/`. Its launcher requires the exact application version and resolves an installed sibling CLI, the source checkout CLI, or an explicitly configured absolute `OPENENVIRO_CONNECT_CLI` path. Missing or wrong engines stop execution. The Skill asks for absent scientific inputs and calls real tools; it does not create plausible calculations from project prose.

This delivery covers the shared local tool contract, CLI, package, repository Skill and local MCP transport. It does not complete every F06 acceptance task: natural-language project proposal/review workflows, broader agent task evaluation, actual chosen-client configuration/acceptance, remote deployment if requested, and remaining external scientific gates retain their own status. All other project and design work remains in the full handoff. Development continues under OpenEnviro until the final naming decision.

## Primary protocol references

- [Official SDK stdio serving](https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio)
- [Official protocol compatibility migration](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/migration/support-2026-07-28.md)
- [Official TypeScript SDK releases](https://github.com/modelcontextprotocol/typescript-sdk/releases)

## Explicit water extension in PR12

The three added direct tools are `calculate_water_balance`, `calculate_leachate_loads` and `screen_leachate_treatment`. They reuse the actual conceptual leachate engine and require all physical inputs. The versioned local result includes complete per-period and annual data, dimensioned unit paths, source identity and `CONCEPTUAL_NOT_HELP`. Water, concentrations and pollutant mass use m3, mg/L and kg; annual aggregates of incomplete calendars remain labelled. There is no HELP or treatment-performance certification. See [the V6 water project](water-project.md) for phase/source bindings, nullable missing inputs and disabled-stage semantics.

The standalone acceptance gate adds source and installed water contracts, real Python SDK comparisons and official modern/legacy MCP execution. V1–V5 encoders and numerical identities remain unchanged. The full E01 scientific/reference and external acceptance work remains separately tracked.

## PR16 (alpha.4)

Connect now exposes seventeen tools. The new `calculate_anaerobic_digestion` input schema calls the original AD model, with explicit CHONS and conversion, HRT/OLR, gas routing, digestate and energy inputs. The V8 dispatcher extends all six project tools. Exact output fields and units, model identities, both MCP protocols, independent Python parity and installed execution are acceptance requirements. Main PWA, public SDKs, network-free runtime and prior scientific status are unchanged.

## PR20 (alpha.5 candidate)

Adds `calculate_waste_to_energy` as tool 18 and V9 support in all six project tools. Source and installed contracts, six reference cases in independent Python parity, official MCP modern/legacy and version-pinned Skill checks are additive. V9 preserves the actual V7/V8/water model chain and independent daily WtE results; compare only identical inherited and WtE source/basis boundaries. No scientific status change, registry publication or main web changes.

PR32B adds same-project decision comparison and strict exact-record replay (Connect alpha.9 candidate). The actual fresh browser download is replayed by both source and offline-installed CLI; the gate checks identical envelopes, original raw hash, independent signed boundary oracle and input preservation. The official MCP client tests both protocol revisions. This is not client registration or independent scientific acceptance.
