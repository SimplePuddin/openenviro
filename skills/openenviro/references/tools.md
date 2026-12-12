# Tool usage

Use Node 24+. The wrapper pins Connect `0.1.0-alpha.9`; run its `--version` and `catalog` before calculation. It invokes an existing local engine and never downloads one.

## Discover and explain

`node scripts/openenviro.mjs catalog` returns the twenty-seven tool definitions and input/output JSON Schemas.

`node scripts/openenviro.mjs schema calculate_waste` returns one contract.

Pass `{"parameter":"baseWasteRate","locale":"tr"}` to `run explain_parameter --input -`. Direct model fields use `tool_name.field`, for example `simulate_methane.decayRate`. Explanations do not choose a value.

## Synthetic arithmetic example

Only for a requested demonstration, pass `{"population":100000,"wasteRate":1.2,"sourceDeclarations":[{"field":"population","kind":"assumed","citation":"Explicit synthetic demonstration"},{"field":"wasteRate","kind":"assumed","citation":"Explicit synthetic demonstration"}]}` to `run calculate_waste --input -`. Quote the result obtained from that actual execution, not a prewritten answer.

## Commands

| Command | Input |
|---|---|
| `run TOOL --input FILE` | JSON argument object for the named tool |
| `validate`, `inspect`, `replay` | `--project PROJECT.json` or `--archive PROJECT.openenviro` |
| `compare --input FILE` | `{"scenarios":[{"project":...},{"project":...}]}` |
| `report --project FILE --format json` | Canonical project JSON |
| `report --archive FILE --format html --output NEW.html` | Explicit archive; new escaped HTML report |
| `export --project FILE --output NEW.openenviro` | Explicit project; new canonical archive |
| `batch --input FILE` | 1–16 `{"tool":"...","args":{...}}` jobs, evaluated sequentially |

Omit `--output` for JSON stdout. Existing files are rejected. File paths are CLI arguments, never MCP tool arguments. MCP receives a project object or canonical archive base64 in the same argument schema.

## Result handling

`schemaVersion` is `openenviro-tool-result-v1`. Preserve `tool`, `status`, `locale`, `data`, `issues`, `warnings`, `provenance` and `model`. The canonical input SHA-256 identifies the supplied request; it is not a signature or scientific certification.

Exit codes: 0 READY; 2 missing/invalid model input; 3 unsupported; 4 execution failure; 5 file/usage error. Diagnostics go to stderr. JSON results go to stdout. A nonzero exit must not be represented as successful execution.

Input/output limits are part of `catalog.limits`. Calculations have a bounded worker deadline. Cancelled, overflowing, oversized or invalid results cannot become READY output. Batch errors retain the per-job result; do not hide unsuccessful jobs.

`sourceDeclarations` optionally records `{field,kind,citation}` entries. A declaration is caller data and is never fetched or independently endorsed by the tools. Project-specific provenance is additionally retained in the project result.

`run calculate_anaerobic_digestion --input AD.json` accepts explicit daily feed/operating inputs; `schema calculate_anaerobic_digestion` exposes the exact contract. V8 uses the existing inspect/replay/report/export/compare commands without file paths in MCP arguments.

`run calculate_waste_to_energy --input WTE.json` runs the original explicit daily model. Use `schema calculate_waste_to_energy` before collecting inputs. `inspect`, `replay`, `compare`, `report` and `export` accept V9 with the same bounded archive semantics.

## Thermal and facility routing

Discover `calculate_pyrolysis`, `calculate_gasification`, `route_thermal_facility`, and `validate_facility_network` before gathering inputs. The thermal result includes `data.recordText`; pass it unchanged to the routing tool with every explicit product and bypass destination. Use `data.values.network` from that result as the input `network` to validation. Never invent yields, fractions, sources, capacities or terminal IDs. Gross mass is kg/calendar day; gas species, elemental output and chemical LHV ledgers remain distinct from electricity or annual city totals. No call changes an existing city project.

## Shared-city alternative

`run screen_city_thermal_alternative --input -` requires `{ "project": <complete V1 document>, "alternative": null }` for a baseline. For an alternative, pass `{ "recordText": <original thermal record text>, "destinations": <all product and bypass IDs>, "residualDestination": <unallocated residual terminal ID>, "terminalDispositions": [{"id": <terminal ID>, "disposition": "DISPOSAL" | "OTHER_BOUNDARY" | "UNRESOLVED"}, ...] }` in place of null. Discover the schema rather than submitting the illustrative placeholders. Each actual terminal, including zero flow, must be classified exactly once. Use `validate_facility_network` on `data.values.alternative.network`. The difference is null for positive unresolved mass and can be negative when added external agents increase gross disposal. All mass is kg/day; no annualization or live project mutation.

## V5 material routing

Use `node scripts/openenviro.mjs run inspect_material_routing --archive FILE.openenviro` to inspect a user-selected V5 archive. It returns an empty plan template tied to exact archive SHA-256, revision and design-day stream. Do not infer fractions. Use `node scripts/openenviro.mjs run preview_material_routing --archive FILE.openenviro --plan PLAN.json --output NEW_REPORT.json` to replay a user-reviewed studio plan without changing the inputs. `--plan` is accepted only with that explicit local preview command. In a data-only MCP call, pass `archiveBase64` and exactly one of `plan` (structured JSON) or `planBase64` (exact plan bytes). Never include filesystem paths or URL fields. A structured plan is canonicalized before hashing; a byte input retains its exact hash. Inspect `data.closure`, `application`, `authenticity`, and `limitations`; do not claim that an inlet is successful treatment.

## Same-project decision replay

`run compare_material_routing --input COMPARISON.json` accepts `{ "archiveBase64": ..., "referencePlan": ..., "alternativePlan": ... }`; both plans must be explicit and bind the same archive. `run replay_material_decision --archive FILE.openenviro --decision DECISION.json` grants explicit local file input. MCP accepts `archiveBase64` and `decisionBase64`, never paths or URLs. Verify `data.verification == REPLAY_MATCH`, `data.recordSha256` and the recalculated `data.record`; report signed t/day differences and unresolved flow without choosing a plan or claiming facility performance.
