# OpenEnviro Connect

Local application tools for the existing OpenEnviro calculation engines and all nine portable project archive versions. Version `0.1.0-alpha.9`; Node 24+. This package is a local distribution candidate, separate from the already published calculation SDKs. No registry publication is performed by its build or tests.

## Use the local package

The application gate builds an npm `.tgz` with its locked production dependencies included. Install that file into a chosen local project using `npm install --offline --ignore-scripts --no-audit --no-fund PATH_TO_TGZ`. Use `npx --no-install openenviro-connect --help` in that project. Installation requires the local file and Node/npm; runtime calculations work offline. Do not use an unpinned `npx` download.

From an OpenEnviro source checkout after `npm --prefix packages/connect ci --ignore-scripts`, run `node packages/connect/src/cli.mjs catalog`. Source execution uses the accepted TypeScript source directly; distributed execution uses the compiled identical dependency closure.

## Command surface

`catalog`, `schema TOOL`, `run TOOL`, `validate`, `inspect`, `replay`, `compare`, `explain`, `report`, `export`, and bounded `batch` share one tool registry. Requests and results are JSON. Diagnostics use stderr and failures have nonzero exit codes. A file input is explicitly selected with `--input`, `--project` or `--archive`. `--output` creates a new file and rejects an existing path.

Saving a valid unfinished project requires `export --allow-draft --output NEW.openenviro`. The archive preserves missing inputs; its result remains `MISSING_INPUT` with exit code 2 and an explicit draft-written diagnostic. Invalid models and execution errors cannot bypass the ordinary output rule.

The twenty-seven tools are `project_population`, `calculate_waste`, `design_landfill`, `simulate_methane`, `calculate_water_balance`, `calculate_leachate_loads`, `screen_leachate_treatment`, `calculate_mrf`, `estimate_mrf_revenue`, `calculate_anaerobic_digestion`, `calculate_waste_to_energy`, `calculate_pyrolysis`, `calculate_gasification`, `validate_facility_network`, `route_thermal_facility`, `screen_city_thermal_alternative`, `inspect_material_routing`, `preview_material_routing`, `compare_material_routing`, `replay_material_decision`, `explain_parameter`, `validate_scenario`, `inspect_project`, `replay_project`, `compare_scenarios`, `generate_report` and `export_project`. Read `TOOL_CATALOG.json` in the built package or use `schema` for exact schemas, limits and units.

The MRF tools require complete component ledgers, represented days, capacity/hours/availability and explicit product/other-outflow matrices. Mass units are tonnes over the supplied period. Capacity bypass is terminal; only processed reject feeds the next stage. Revenue is potential gross product revenue from supplied marketed fractions, signed wet-tonne prices, currency/date/source; costs and DCF are excluded. V7 adds optional unchanged water and an explicit yearly direct-landfill replacement alternative without modifying the baseline. All archive limits remain enforced; maximal valid engine results may be too large to export. No equipment, market, external destination or scientific acceptance is inferred.

The three water tools require explicit monthly or annual periods, surface storage and coefficients, concentrations and treatment assumptions. They allow at most 1200 periods, 32 surfaces/pollutants and 12000 period/entity cells. They report water in m3 per supplied period, pollutant mass in kg and concentration in mg/L; partial annual totals are labelled. The conceptual storage model is not EPA HELP. Treatment removal reallocates mass to product/concentrate/residual and never invents destruction or treatment performance.

V6 projects wrap the complete unchanged V5 material document. Hydrology null is missing input; quality/treatment null explicitly disables those stages. Phase area bindings use a selected phase's full horizontal base footprint and the actual period year. No climate, geographic location or cover coefficient is inferred. Archive limits remain 1 MiB total and 512 KiB per part, and can limit an archived scenario below the direct solver's cell cap.

## Local MCP

Configure a client that supports local stdio MCP with the absolute Node executable and the installed `dist/mcp.mjs` path as its argument. For example, a client-specific configuration can launch `node C:\\chosen-project\\node_modules\\@simplepuddin\\openenviro-connect\\dist\\mcp.mjs`. Use your actual installed path; no client configuration is changed by this package.

The server uses the official TypeScript SDK 2.5.0 and supports protocol revisions `2026-07-28` and `2025-11-25`. Automated tests use the official client against real subprocesses for both revisions. This verifies protocol interoperability, not registration in every commercial AI product. No HTTP listener, remote account, URL fetching, arbitrary file operation or shell tool is exposed. Telemetry is not enabled.

## Skill

The `skill/` directory in the distribution contains the OpenEnviro Skill, references, UI metadata and version-checked local launcher. It can be loaded by a compatible Skill host according to that host's supported installation procedure. Its bundled launcher resolves this installed package. When copied elsewhere, explicitly set `OPENENVIRO_CONNECT_CLI` to the absolute installed CLI path. The package does not install a personal Skill or register an MCP client automatically.

## Scientific scope

All numeric results come from the original engines. All scientifically meaningful direct-model inputs are required; no hidden historical city, methane, reserve or rounding defaults are loaded. Imported project models retain their original scope, provenance and model fingerprints. Missing/invalid/incomparable data is reported rather than guessed. Existing published-reference reconciliation and external scientific acceptance remain open. This is screening and education software, not site design approval.

## Sources

- [MCP official stdio serving](https://ts.sdk.modelcontextprotocol.io/v2/serving/stdio)
- [MCP protocol migration](https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28)
- [Official SDK 2.5.0 releases](https://github.com/modelcontextprotocol/typescript-sdk/releases)

See the bundled LICENSE for the interim rights notice and preserved prior MIT grant. Bundled dependencies retain their own license files. The core SDK versions and web application budgets are unchanged.

## PR16: AD and V8

`calculate_anaerobic_digestion` runs the accepted independent AD engine. Supply all feed, chemistry, conversion, HRT/OLR, energy and digestate parameters explicitly. The six project tools now support V8, including optional water inside V7; the original V1–V7 formats are unchanged. AD metrics are daily, not annual diversion, revenue, or site certification. Use the existing V8 workbench to edit projects; the main web app is not changed by this release.

## PR20: WtE and V9 (candidate)

`calculate_waste_to_energy` uses the original daily conceptual complete-oxidation engine, with explicit dry CHONSCl and inert ash, water, heating basis, fossil carbon, capacity, ideal capture and heat/power assumptions. All six project tools now accept V9 over V7 or V8; no implicit annualization or combined energy, emissions or financial credit. A manual WtE feed is independent of the city. Linked feed must use an exact fresh MRF terminal with explicit ordered declarations and non-overlapping AD/WtE allocation. Ideal concentrations are not regulatory predictions. Existing archives, core SDKs and the web PWA are unchanged.

## Detached thermal and facility alternatives

Use `schema calculate_pyrolysis` or `schema calculate_gasification` for explicit declared-yield inputs, then `run TOOL --input -`. The result contains the original deterministic values and a `data.recordText` string. Pass that exact string and every explicitly chosen product/bypass destination to `route_thermal_facility`; pass its `data.values.network` to `validate_facility_network`. The latter returns the daily gross-mass ledger. Record replay verifies consistency, not authenticity. Keep wet feed, dry composition, added agent, chemical LHV, imported electricity and bypass distinct. No automatic yield, destination suitability, annualization, shared-city allocation, field/plant design, live LLM connection or recirculation is implied.

## Shared-city thermal alternative (V1 design day)

Use `screen_city_thermal_alternative` with a complete V1 `project` document and explicit `alternative: null` to obtain the replayed baseline. Do not unwrap a V2-V9 project and treat it as its actual connected waste allocation. To test a counterfactual, provide the original thermal `recordText`, every product and bypass destination, the destination of the unallocated city residual, and exactly one explicit `terminalDispositions` entry for every destination, including zero-flow terminals. The original project's design-day final landfill mass is the only municipal source. Requests exceeding it fail; capacity bypass and unallocated mass are never hidden. Use `validate_facility_network` on the returned alternative network. `DISPOSAL`, `OTHER_BOUNDARY` and `UNRESOLVED` are caller classifications; other-boundary mass is not verified recovery. Positive unresolved mass suppresses the baseline-minus-declared-disposal difference. Added agents are separate external mass; do not calculate a municipal recovery fraction from gross terminal totals. No annual, combined-archive, live-project, emissions, or financial change is made.

## V5 project-bound material routing (alpha.8 accepted)

`inspect_material_routing` replays exact V5 archive bytes and returns `data.status: PLAN_REQUIRED`, selected design-day quantities, provenance, and an empty plan template. Envelope READY does not mean a routing plan has been supplied. `preview_material_routing` accepts the same archive and either an explicit plan object (canonical JSON bytes) or exact `planBase64` bytes, never both. The SHA-256 covers the actual plan bytes used. All destination classifications and component shares must be declared; each component must allocate 100%. Results retain parallel elemental and biodegradable dry-mass views and unresolved flow in t/day. The result is always NOT_APPLIED, not a facility performance, recovery, legal fate or annual estimate.

For user-controlled local files, the existing CLI performs bounded regular-file reads only after the caller chooses both paths:

```bash
openenviro-connect run inspect_material_routing --archive project.openenviro
openenviro-connect run preview_material_routing --archive project.openenviro --plan routing-plan.json --output new-report.json
```

The plan file is the original studio export, or an explicitly reviewed plan. The MCP and ESM tools accept bytes/data only, not paths, URLs or commands. They never read, modify, upload or overwrite the project. Do not send private archives to a remote provider without the owner's authorization. See the repository's `docs/models/project-material-routing.md` for the conservation and provenance contract. This is local tool availability, not a connected language model or automatic ChatGPT installation.

## Same-project decision records

`compare_material_routing` takes `archiveBase64`, `referencePlan` and `alternativePlan`. `replay_material_decision` takes `archiveBase64` and `decisionBase64` containing exact original decision bytes. The returned `data.record` is fully recomputed; `REPLAY_MATCH` and `recordSha256` identify a reproducible record, not author authentication. Both use the same portable studio engine. Explicit CLI only: `openenviro-connect run replay_material_decision --archive project.openenviro --decision decision.json --output new-replay.json`. Keep the original archive and decision; no automatic change, recommendation or scientific approval.
