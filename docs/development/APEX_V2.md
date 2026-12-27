# APEX V2 capability register

The end-to-end task is to take one municipality from population and waste projections through collection, treatment and disposal to an investment choice. A reviewer should be able to trace each tonne, euro and environmental impact back to a dated input, change one assumption and reproduce the report.

## How to read this register

The accepted baseline is [PR43S OE470](https://github.com/SimplePuddin/openenviro/commit/297e54dafd88d858662a94f4f0528375e0f8d9c13d69b04db519915be908dae6). [Recovery](PR43S_LINKS.md) closed the [twelve-delivery budget](DELIVERY_12.md). [P1.2](P1_2.md) remains local development. The [V3.1 matrix](V31_SCOPE.md) maps 98 goals to seven work packages, with the original twelve capability groups and 140 historical IDs retained. Require the Academy restore, scenario library and MCP shutdown checks before acceptance. Check the [current checkpoint](checkpoint.json), [implementation queue](implementation-queue.json), exact push runs and [acceptance procedure](handoff.md) before advancing a status. The [roadmap](../../ROADMAP.md) retains prior decisions. A new candidate can change several rows. Record the evidence, remaining boundary and next observable task for each change.

| Status | Evidence required |
| --- | --- |
| Verified | The named operation passed for a specific version and scope. |
| Integration open | An implementation exists. Connecting it to the shared workflow remains open. |
| Partial | Some requirements have working examples. The row identifies the missing coverage. |
| Scientific review | A method or reference comparison awaits independent verification. |
| Planned | The intended capability has no accepted implementation in this scope. |
| External decision | Progress depends on consent, rights, external access or a maintainer decision. |

Statuses apply to the capability in each row. A passed software check establishes only its tested behavior. Keep adoption, field calibration, market demand and comparative claims separate. Avoid completion percentages across tasks of different scope.

## Priority sequence

| Increment | User task | Evidence needed to advance |
| --- | --- | --- |
| PR42S | [Compare a compost buyer's withdrawal](PR42S_WORKSPACE.md). | Use the same city, year and process inputs. Explain physical destinations and costs, approve or cancel, undo, redo and replay after recovery. Prove older model outputs still agree. |
| PR42T | [Audit methane generation](PR42T_METHANE.md). | Record equation, units, version, source, domain and uncertainty. Reconcile independent examples with both engines. Preserve the previous method when a verified change needs migration. |
| PR42U | [Compare two biological pathways](PR42U_FEED_SPLIT.md). | Compare compost with anaerobic digestion on exclusive feed. Close digestate, methane, energy and water ledgers. Reconcile collection, sorting, thermal products, residues and capacity on an annual calendar. |
| PR42V | [Compare five investments](PR42V_INVESTMENT.md). | Compare cost, environmental impacts, recovery and risk on the same scope. Check a small optimum exhaustively and report rejected plans and their violated constraints. |
| PR42W | [Explain the choice to a municipality or reviewer](PR42W_MUNICIPAL.md). | Rebuild the tables and charts from approved inputs on another machine. Preserve missing values, provenance, assumptions and limits in each format. |
| PR42X | [Question a municipal investment decision](PR42X_ASSISTANT.md). | Trace report values and limitations to the approved calculation. Compare an export price change in three languages. Verify review, cancellation, recomputation and undo even for identical-looking projects. |
| PR42Y | [Compare a capacity limit](PR42Y_LIMITS.md). | Trace the first full use and tied violations. Review one limit on the approved feed. Check explicit consent, undo, redo, exclusions and unchanged city bytes. |
| PR42Z | [Compare a second outlet](PR42Z_OUTLET.md). | Preserve the primary destination and reprice only overflow. Check conditional amounts, annual limits, source, treatment, present costs, unresolved tonnes and read-only replay. |
| PR43A | [Compare two freight price bases](PR43A_QUOTES.md). | Keep receiving capacity and wet mass fixed. Check the price crossing, annual gate and freight charges, ranks, conditional exclusions and private replay. |
| PR43B | [Locate price and distance thresholds](PR43B_RANGES.md). | Show the cost interval at fixed flow. Separate a tie between two quotes from changes in the leading eligible investment plan. Recompute on each import. |
| PR43C | [Check the annual capacity of a second outlet](PR43C_NEEDS.md). | Identify the first shortfall, peak demand and minimum usable limit. Recalculate a sourced proposal under both offers and all other constraints. Preserve the original city and all prior studies. |
| PR43D | [Compare the annual price of extra capacity](PR43D_RESERVATION.md). | Reconcile every payment against the eligible alternatives, distinguish both electricity cases and verify the exact cent boundary. |
| PR43E | [Compare a selected period and prepayment](PR43E_TERM.md). | Identify uncovered years. Check the cost of year-end and time-zero fees against the cheapest eligible existing alternative. |
| PR43F | [Compare start years](PR43F_TIMING.md). | Check every full window, both tariffs and payment schedules, tied starts, unused capacity and exclusions against the best current or full annual reference. |
| PR43G | [Compare fixed plans](PR43G_REGRET.md). | Hold the contract, window, share and tariff fixed across prices. Check the largest gap against both market minima, all exact ties and the best feasible plan without a new reservation. |
| PR43H | [Prepare a private decision brief](PR43H_BRIEF.md). | Select a specific row and date, give consent and recalculate. Print the price comparison, source dates and yearly commitments. Match the JSON digest. |
| PR43I | [Check a saved ledger](PR43I_LEDGER.md). | Recalculate a chosen plan, every annual value and both totals from the approved comparison. Keep input recovery separate and reject changed files or stale replies. |
| PR43J | [Compare ledgers and methane estimates](PR43J_COMPARISON.md). | Reconcile B minus A for matching studies. Compare age conventions without changing projects. |
| PR43K | [Review capacity on a city revision](PR43K_CAPACITY.md). | Check changed annual demand, review fixed limits, cancel or consent, undo, replay, reject obsolete results. |
| PR43L | [Run the facility network](PR43L_NETWORK.md). | Trace one annual feed, shared capacity, gas, solids, energy, stock and unassigned mass. Replay the input file and annual ledger. |
| PR43M | [Follow landfill operations and aftercare](PR43M_LANDFILL.md). | Check cover, area, disposal shortfall, seasonal water, pollutant destinations, methane and shared energy. Replay a dated case. |
| PR43N | [Link inventory and impacts](PR43N_INVENTORY.md). | Reconcile functional units, missing factors, process totals, static and dated grid scenarios and six actual downloads. |
| PR43O | [Choose residual dispatch and investment](PR43O_DISPATCH.md). | Check the service balance, finance, regret, climate frontier, held-out price and infeasibility against small exhaustive benchmarks. |
| PR43P | [Inspect regional haul and fleet requirements](PR43P_REGIONAL.md). | Check a closure reversal, separate round trips, buffers, missing inputs, annual fleet costs and controlled local replay. |
| PR43Q | [Trace geometry and investment](PR43Q_REPORT.md). | Check a dimensional benchmark, missing heights, ledger closure, offline print and reproducible exchanges. |
| PR43R | [Learn from a compost contract](PR43R_WORKSHOP.md). | Predict outcomes, review a fixed proposal and recover private progress. Compare all years with a rational benchmark. |
| PR43S accepted | [Connect shared facility outputs](PR43S_LINKS.md). | Preserve the municipal decision, migration, recovery, byte replay and scope checks. |

The sequence sets priorities, without fixing release counts. Keep interface design, assistive access, reproducibility and independent checks in each increment. PR42W leaves the wider comparison, education, assistant, data and external release work below in scope.

## Delivery planning

Use the [item comparison in Turkish](APEX_V2_TR.md) for acceptance examples and the [large delivery rule](../../AGENTS.md#large-deliveries) for packaging. Delivery groups map to the original packages below. For example, group 01 covers P03 and group 08 covers P02. Keep the original IDs and evidence requirements.

| Original package | Additional scope to track | Acceptance detail |
| --- | --- | --- |
| P03 | Compare bale purity and contamination with buyer specifications and route rejected product. | [01.05](APEX_V2_TR.md#grup-01) |
| P05 | Save, reload and balance user-defined processes with conditional outlets. | [03.08](APEX_V2_TR.md#grup-03) |
| P07 | Generate separate scenario drafts and suggest feasible facility combinations using actual solver results. Explain exclusions and require approval. | [06.04 and 06.06](APEX_V2_TR.md#grup-06) |
| P02 | Show the direction, quantity, period and endpoints of each flow. Support drag-and-drop and equivalent keyboard editing with validation and undo. | [08.05 and 08.06](APEX_V2_TR.md#grup-08) |
| P09 | Produce feasibility and academic reports from one study. Match shared figures across both templates. | [09.08](APEX_V2_TR.md#grup-09) |

## Original work packages

Each numbered group keeps its original identity even when several increments contribute to it. The links identify code or an existing reproducible procedure. Paths under [core](../../packages/core/src), [Studio](../../tools/science/studio) and [annual study](../../tools/science/study) are relative to those directories.

| Package and task | Status | Present capability and next boundary |
| --- | --- | --- |
| 01 · Sales and investment | Verified | [Finance](PR42K_FINANCE.md) ranks fixed physical schedules under base, stressed and absent buyers. `portfolio_finance.py` covers dated capital, operation, renewal, revenue, NPV, payback and bounded IRR. Preserve the gross schedule and ambiguous-return warnings. |
| 01 · Investment and dispatch together | Integration open | The [PR42V study](PR42V_INVESTMENT.md) links actual compost sales and net electricity to discounted annual flows for five fixed shares, with budget and methane caps and an export-price stress. PR43O combines limited receiving contracts and modular investment with annual service dispatch, real discounting and final retirement. Network-wide expansion, regional quotes, renewal and general retirement policies remain open. Verify a price-driven ranking reversal, zero discount, unavailable IRR and unsold management cost. Exclude unsupported credits. |
| 02 · City and recovery | Verified | [City revisions](PR42L_CITY.md), [recovery](PR42M_RECOVERY.md) and the [web owner](project-owner.md) support bounded review and restoration. V1–V9 archives retain their own scopes. OE-CITY/1–5 contains workspace inputs and history. Keep original archives. |
| 02 · Shared editing | Integration open | PR43K proposes one revision for forecast and mixed-feed ratings with input-only recovery. Extend `projectOwner.ts`, `projectDependency.ts`, [locked checkpoints](project-checkpoint-locks.md) and `city_desk.py`. Preserve neutral entry, guided and expert drafts, source and unit checks, explicit consent and historical results. Check changes of city, year and revision during computation. Refuse stale writes and preserve the last valid project. |
| 03 · Material and product routing | Verified | [Routing](PR42O_ROUTING.md), [sorting](PR42P_SORTING.md), [residuals](PR42Q_RESIDUALS.md) and [compost](PR42R_COMPOST.md) follow one characterized line through an eligible receiver and optional buyer. Check opening stock, pickup, overflow, returns and unassigned outlets once. |
| 03 · Facility network | Integration open | PR43L connects one characterized line with two biological branches, thermal recovery and shared outlets. Reuse [material routing](../models/connected-material-network.md), fleet, transfer, [biological](PR42E_BIOLOGICAL_PROCESS_REVIEW.md), [thermal](PR42F_THERMAL_PROCESS_REVIEW.md) and [portfolio](PR42G_JOINT_PORTFOLIO.md) calculations. Connect screens, optical and manual separation, baling, purity, mixing, splitting, bypass and recycle. Refuse duplicate assignments and unbounded cycles. |
| 03 · Process balances | Partial | PR43L adds simultaneous mass, solid residue, electricity and heat checks. The [PR42U study](PR42U_FEED_SPLIT.md) checks volatile solids, reactor sizing, gas leakage, water, heat and two digestate receivers on one annual city intake. Verify treatment after each outlet and obtain site evidence. Separate theoretical methane, usable heat and net electricity. Reconcile incineration, pyrolysis and gasification by feed quality, auxiliary input, ash, gas cleaning, products and fossil or biogenic carbon. |
| 04 · Landfill and water | Partial | PR43M links sequential equal cells to cover, liners, seasonal drainage, two pollutants, treatment, cohort gas, collection, flare, oxidation, energy and aftercare. Dry, seasonal, full and early closure cases have controlled checks. Field calibration, detailed geometry, gas quality and regulatory review remain open. |
| 04 · External reference | Scientific review | The [age audit](../models/landgem-age-audit.md) explains the mathematical effect of a tenth-year shift. The [published example](../models/landgem-reference.md) still differs by −0.50399% in aggregate. Verify workbook version, units, defaults and complete annual traces before changing LandGEM conventions. Evaluate HELP and WARM separately. |
| 05 · Inventory and impacts | Partial | [Portfolio accounting](PR42H_PORTFOLIO_ACCOUNTING.md) screens declared climate terms. PR43N reconciles a wet-mass functional unit, foreground and supply boundaries, substitution and cutoff, missing factors, fixed and region-specific dated electricity and contributions by process and flow. Licensed background data, complete elementary flows, broader impact categories and independent review remain open. |
| 05 · Process library | Planned | Map each of the [fourteen reference processes](competitive-capability.md#comparison-scope) to a supported path or gap. Add user-defined mixtures and conditional routes. Reproduce a permitted digestion case and test inventory exchange. |
| 06 · Planning | Verified | [Commissioning](PR42I_PORTFOLIO_PLANNER.md) and [size alternatives](PR42J_FACILITY_SIZES.md) use declared limits and annual allocation. Preserve the independent checks of feasible and infeasible cases. |
| 06 · Uncertainty and research | Partial | PR43B adds a bounded, deterministic range study for outlet quotes. PR43C repeats that study for a proposed annual limit. PR43D compares a dated reservation against the best current plan under each electricity scenario. PR43E adds dated coverage and two payment schedules. PR43F compares start years separately under each electricity scenario. PR43G compares a fixed plan across both prices using minimax regret. PR43H adds printable evidence for an explicit choice. PR43I checks an opened ledger against a fresh calculation. PR43J adds pairwise attribution for one live offer. Independent external review remains open. PR42V adds minimax regret over two export prices with explicit capacity rejections. Extend finite stresses in `risk.py` to bounded, correlated and seeded sampling with identical samples across engines. Show rejections, convergence, cancellation and P10/P50/P90. Keep unknown probabilities unweighted. PR43O tests a finite Pareto frontier, maximum regret and a separate quote after selection. Extend to bounded goal search, wider stochastic decisions and held-out observations. Preregister hypotheses, identifiability and measurement-value studies, including negative results. |
| 07 · Tools | Verified | [Connect](../../packages/connect/README.md) exposes 27 read-only tools through local CLI and MCP. Preserve tool schemas, direct replay and installed Windows and Linux checks. |
| 07 · Engineering assistant | Integration open | PR43R limits practice suggestions to changes inside an isolated exercise. PR43K adds bounded local forecast questions and one reviewed city write. The [PR42X assistant](PR42X_ASSISTANT.md) connects bounded local questions to the investment report. [PR42Y](PR42Y_LIMITS.md) adds a reviewed limit comparison. General project drafting, source-supported help beyond this study and other [planning and provider components](../../tools/intelligence) still need client integration. Request missing units and sources, propose scenarios and show differences. Tie each number to a deterministic tool result. Require approval, reject stale proposals and allow undo. Keep explanations of optimization, cited help and drafted reports distinguishable from user inputs. Test offline fallback, timeouts and false references in all three languages. |
| 07 · External services | External decision | Verify provider and client interoperability with consent. Show outgoing data first, keep credentials outside the browser and obtain separate authorization for costs, hosting or publication. |
| 08 · International data and transport | Partial | [Geography checks](../../tools/science/study/places.py), population CSV/XLSX, municipal observations and fleet models provide starting points. PR43P checks service area, dates, permission declarations, unit conversions and attribution for one local profile. Verify rights and periods for World Bank, Eurostat, OECD, TÜİK and municipal data. Preview mappings, units and errors before importing a copy. Keep language, region, units and currency independent. |
| 08 · Siting and road networks | Partial | PR43P checks a bounded CRS84 GeoJSON graph, rectangular exclusions, slopes, buffers and missing layers. A directed closure changes the leading site. Reconcile separate trips, fuel, costs and emissions without maps. Field data, arbitrary polygons, access restrictions by vehicle and formal siting review remain open. |
| 09 · Geometry and decisions | Partial | PR43Q reconciles a rectangular floor and eight terrain triangles with cell capacity, material quantities and an undistorted section. Extend [Geometry Studio](../../apps/web/src/components/GeometryStudio.tsx) and the [report tools](../../packages/core/src/engineeringReport.ts) to terrain resolution, elevation datum, missing cells, scaled sections, 3D and accessible 2D views. Verify area, volume and DXF scale independently. Add navigable Sankey and trend views for mass, energy, water, climate and money. |
| 09 · Reporting | Partial | PR43Q adds a linked site report with offline print, five annual trends, explicit replay, CSV and metric DXF. The accepted [PR42W report](PR42W_MUNICIPAL.md) links the investment comparison, technical flows, annual tables, price sensitivity, equations and sources. Check standalone HTML, A4 print, XLSX, annual CSV and private replay against one approved study. Extend coverage to the full municipal lifecycle and verify portability and usability with external reviewers. |
| 10 · Academy | Partial | PR43R includes three synthetic variants and nine checks with separate, local progress. Extend `academyCatalog.ts`, `challengeFeedback.ts` and `academyProgress.ts` with searchable offline lessons, authoring, preview, seeded variants, private answer keys and transferable local progress. Distinguish unit mistakes from conceptual errors. |
| 10 · Field usability | External decision | Run the consent-based pilot below. Keep automated observations separate from participant outcomes and institutional endorsement. |
| 11 · External acceptance | Scientific review | PR43R checks the compost example using exact arithmetic. The field pilot and external comparison remain open. Apply [A00–A11](competitive-capability.md) to matched, permitted cases. Record model and data rights, reproducibility, accessibility, security and independent findings. Keep unresolved claims open. |
| 12 · Migration and publication | External decision | Preserve prior rights, authorship, attribution, storage, archives, links and package identities. Rehearse clean install, upgrade and rollback. Require separate decisions on name, licensing, web, npm, PyPI, DOI, journal submission and stable status. Maintain security reporting and support guidance. |

## Optional offline modules

### Capacity baseline and ownership

The React application in `apps/web` is the primary workspace. Keep the existing city owner, local Studio revision history, shared engine contracts and SDK entry points. A Studio review must bind the project ID, revision, input digest, model version, price basis and applicable year before presenting a result for approval. A late response cannot replace a newer revision. A disconnected engine should leave user inputs recoverable and mark any previous calculation historical.

The [PR42R production run](https://github.com/SimplePuddin/openenviro/actions/runs/50421200584) measured 559,450 startup bytes, 255,897 startup gzip bytes and a 198,659-byte largest JS file. The PWA used 1,188,611 of 1,200,000 offline bytes. The [relative capacity check](../../tools/development/capacity_gate.py) also requires at least 10,000 bytes saved against 1,199,407. This leaves 796 bytes of effective growth under that check, compared with 11,389 under the hard limit. The [hosted annex](../../tools/studios/hosted_catalog.py) used 1,079,960 of 1,081,344 bytes.

The [shell builder](../../apps/web/build/openenviroPwa.ts) includes deferred chunks. Moving a module behind a click changes load timing. Count the entire output when measuring savings. Preserve existing offline operations and measure the shell, annex and each additional download separately. Keep the limits until a measured change receives explicit approval.

### Design for future downloadable modules

The local Studio integration is a separate scope from a general browser module store. The following is a proposed installation contract. Require actual browser evidence before marking any step available.

1. **Discover compatible modules.** Pin a versioned catalog digest in the trusted distribution. Each allowed module declares its identifier, version, compatible shell and engine versions, locale, required dependencies, permissions, licence, total bytes and per-file path, media type, size and SHA-256. Resolve only approved, versioned assets. Reject unsupported combinations before download. A checksum alone cannot establish authorship.
2. **Choose the download.** Show the purpose, source, offline limits and additional disk use, including dependencies. Request explicit installation. Estimate storage with `navigator.storage.estimate()` where available. Allow room for the staged version and previous working copy. Treat quota estimates as advisory and report unavailable storage clearly.
3. **Stage the files.** Keep each module version in a separate Cache Storage namespace keyed by ID and manifest digest. Use a single writer. Check every response against the manifest and reject redirects, unexpected paths, duplicates and mismatched bytes. Cache public assets only. Keep project data, private calculation results and credentials out of the asset cache.
4. **Activate the module.** After a complete readback, switch the active pointer in one IndexedDB transaction. Resolve all dependencies from the same approved version set. Recheck compatibility and integrity before opening. Pin existing sessions to their opened versions. New requests use the verified active set.
5. **Update and recover.** Show changes and cost before staging an upgrade. On interruption, quota failure, eviction or corruption, keep the previous compatible version available or report the module unavailable. Offer retry, rollback and explicit removal. Protect open sessions, shared dependencies, user files and the base PWA during cleanup.

Acceptance requires a clean offline start with no modules, an offline reopen after opt-in, a failed update with intact prior data, a shell upgrade with an incompatible module, a second open tab and deliberate removal. Test all paths with network access disabled after the intended download.

The local assistant is included in the installed Studio module under the existing 300,000 byte limit per file. The public Web application and hosted catalog remain separate. Its project handoff still requires a running local Studio. A standalone public assistant would require a new capacity and privacy review.

## Pilot protocol

Recruit consenting first-time students and practicing engineers separately. Use the synthetic compost example. Ask participants to find the affected facility, remove its buyer, explain where the product goes, identify the sources of the annual cost increase, undo, save and reopen. Avoid giving them the expected result. Ask experts also to distinguish a reserve warning from a missing cost in a physically full year.

Score completion without help, actions, repeated field entries, mistakes, time, recovery and whether the participant located the source. The reviewer key for 2031 is 100 t stored, 2,525 t returned including screen rejects and EUR 92,400 extra, comprising EUR 44,000 in lost sales and EUR 48,400 in added haulage and disposal. Record first attempts separately from repeats. Targets are at most three actions to reach the example, five minutes for the basic task and at least 90% successful completion. Report sample size, experience and assistance. These are targets awaiting human evidence. Collect only consented, anonymized observations.

## Benchmark decisions

| Program | Status | Decisive evidence |
| --- | --- | --- |
| A00 · Comparison register | Partial | Pin source, versions, rights, reference results and tolerances before runs. |
| A01 · Process graph | Partial | Close material, elemental, water and energy ledgers through a convergent recycle. |
| A02 · Time and location | Planned | Reconcile static and dynamic impact contributions on the same inventory. |
| A03 · Annual infrastructure | Partial | Vary feed, capacities, prices and energy across commissioning and retirement. |
| A04 · Resilient decisions | Partial | Compare a small exhaustive oracle to held-out feasibility, tradeoffs and regret. |
| A05 · Research | Planned | Register hypotheses and test how a measurement changes plan selection. |
| A06 · Geography | Partial | Check routing constraints and site coordinates against a known network. |
| A07 · Global sources | Partial | Trace every local and regional value to its period and permitted use. |
| A08 · Assistant | Integration open | Observe real tool calls, review, approval and undo under explicit permissions. |
| A09 · Decisions and learning | External decision | Run novice and practitioner tasks with consent and accessibility review. |
| A10 · Performance | Partial | Repeat equal workloads on matched hardware at equal accuracy. Record size, memory, latency and failures. |
| A11 · Independent comparison | Scientific review | Reproduce held-out reference results with unedited inputs and record reviewer qualifications and reservations. |

Use the [comparison protocol and target tools](competitive-capability.md). Separate failures, untested cases, inaccessible inputs and exclusions. Compare speed and usability only under matched conditions. For the decision-loss target, subtract the cheapest feasible cost under realized conditions from the selected plan's cost. Report absolute loss when the comparator's loss is zero. Count infeasible choices separately.

A cross-package demonstration should start from a city of 250,000 people over 30 years. Ask for missing waste data. Compare at least two facilities, buyer limits, landfill life and transport. Change a price, inspect its source, undo, export and repeat on another machine. Keep access rights, user evidence and scientific acceptance visible even when engineering checks pass.

## Technical backlog ownership

[Original identifiers](technical-backlog.md) remain stable. The following map assigns each of the 140 items to one lead package. A range applies within the linked group. Package status above is scoped to the named capability and does not close every related item.

| Group | Item range and lead |
| --- | --- |
| [B00](technical-backlog.md#b00) | 01–03,06 historical · 04–05 every delivery |
| [F01](technical-backlog.md#f01) | 01,03,05–10 P02 · 02 P07 · 04 P03 |
| [F02](technical-backlog.md#f02) | 01–04,06 P02 · 05,07–09 P08 |
| [F03](technical-backlog.md#f03) | 01–10 P02 |
| [F04](technical-backlog.md#f04) | 01–05,07–08,10–11 P02 · 06,09,12 P10 |
| [F05](technical-backlog.md#f05) | 01–06 P02 · 07–08 P07 |
| [F06](technical-backlog.md#f06) | 01–12 P07 |
| [E01](technical-backlog.md#e01) | 01–05 P04 |
| [E02](technical-backlog.md#e02) | 01–03 P03 |
| [E03](technical-backlog.md#e03) | 01–04 P03 |
| [E04](technical-backlog.md#e04) | 01–04 P03 |
| [E05](technical-backlog.md#e05) | 01–03 P04 |
| [E06](technical-backlog.md#e06) | 01 P03 |
| [F08](technical-backlog.md#f08) | 01–03 P01 · 04–09 P06 · 10 P09 |
| [F09](technical-backlog.md#f09) | 01–06,10 P08 · 07–09 P09 |
| [F10](technical-backlog.md#f10) | 01–08 P10 |
| [F11](technical-backlog.md#f11) | 01,05,07 P02 · 02–04,06 P09 · 08 P11 |
| [F12](technical-backlog.md#f12) | 01 P05 · 02–06 P11 · 07–10 P12 |
| [R00](technical-backlog.md#r00) | 01–07 P12 |
