# Roadmap

OpenEnviro is a research and education platform for transparent environmental engineering screening. The roadmap prioritizes a usable, reproducible product rather than the number of commits or tests. The [checkpoint](docs/development/checkpoint.json) records the accepted baseline and next increment; the [technical backlog](docs/development/technical-backlog.md) preserves original work-item identities and details. Historical items are not necessarily still open in their entirety.

| Track | Scope and next work | Acceptance |
| --- | --- | --- |
| Development continuity | Durable handoff, concise release evidence, automatic private backups, reproducible source retrieval | Exact-commit source and evidence, tested rollback and restart |
| Connected engineering | Thermal UI/CLI/MCP integration, common parameter registry and dependency graph, explicit annual flows, MRF/AD/compost/thermal/landfill and residue routing | Independent balances, no duplicate allocation, replayable projects |
| Decision support | CAPEX/OPEX, dated prices/currency, cash flow, uncertainty, sensitivity, optimization and scenario comparison | Independent financial examples and constrained feasible alternatives |
| Global data and geography | Neutral project defaults, source provenance, regional profiles, GIS and geometry, data licensing | Explicit applicability and permissions, no inferred measured inputs |
| Guided and AI workflows | Early end-to-end beginner slice; deterministic tools, optional LLM, safe proposal/review/undo, local/offline fallback, compatible MCP clients | Real tool calls, honest limitations, novice task completion and privacy |
| Product experience | Shared design system and navigation early; guided/project/expert views, charts, accessible reports, learning and responsive layouts | Actual browser, keyboard, offline and performance evidence; independent usability feedback |
| Scientific quality | Published model reference comparisons, LandGEM discrepancy, water/HELP boundaries, data rights, external review and pilots | Documented sources and real independent evidence; no implied certification |
| Comparative scientific capability | Versioned parity matrix for SWOLF-Py and other relevant tools; facility network, LCI/LCIA, uncertainty, constrained multi-objective optimization and published case replication | Matched system boundaries, independent numerical checks, feasibility and fair performance/use evidence; no unsupported superiority claims |
| Release and attribution | Maintainer attribution, versioned documentation, stable release criteria, optional research publication/DOI, planned final brand migration | Approved metadata, compatible migrations, verified publication; no fabricated impact |

## Current baseline (December 2026)

PR26 FIX2 is deployed and verified in the native receipt and both exact-commit triggered workflows; the interim public-source rights policy preserves prior MIT grants; the main web distribution includes AD and WtE. Piroliz/pyrolysis and gasification are separate declared-yield TypeScript/Python candidate SDK models, not yet connected to the main web or Connect. Existing archives cover V1–V9; Connect alpha.5 has 18 tools. The [model register](docs/models/README.md) distinguishes demonstrated software results from open scientific validation.

## Next sequence

Preserve the accepted evidence-driven review and candidate-first CI gates. The interim public-source rights transition is accepted. The city/waste form and provenance pilot is accepted. Add [early production preflight and compiler replay](docs/development/compiler-lab.md), measure runtime headroom, then integrate thermal models into Connect and the web while building common project dependency and routing foundations. Deliver an early useful guided workflow and visual design improvements in parallel with the connected engineering slice. Finish decision support, international data and real AI workflows through coherent increments. Treat SWOLF-Py capabilities as a documented comparison target: inventory and replicate relevant scenarios under matched assumptions; implement independently from appropriately licensed sources or integrate separately under compatible terms. Do not claim superiority before measured evidence. The [comparative capability program](docs/development/competitive-capability.md) expands the comparison to additional relevant tools, with evidence-based acceptance and a dedicated advanced comparison stage before the final release. Final product polish, external validation, controlled brand migration and actual publication are separate acceptance gates. No fixed PR count or promised scientific outcome.

## Quality program

See [development quality review](docs/development/quality-review.md). Risk-based advanced tests (property, mutation, fuzz, architecture, fault recovery), reproducible independent science, calculation inspection and data lineage, secure supply chain, bounded performance measurement, accessibility, end-to-end task benchmarks, evidence-linked agent review and opt-in AI evaluation are cross-cutting acceptance work, not a separate endless project. Preserve the original 140 technical work items; no fixed PR count. External human research, independent scientific review and actual adoption remain separate evidence.
