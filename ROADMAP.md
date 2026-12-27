# Roadmap

## Şimdiki öncelik · Açık bilimsel çekirdek

[Çalışan Kütahya örneği](README.md#run-the-kütahya-2024-example) ve iki dilde kütle, enerji ve metan denetimleri öncelikli. Sırada tesis girişlerinden proses çıkışlarına izlenebilir aktarım ve tek bir karşılaştırma modeliyle bağımsız sınama var. Kantar ve laboratuvar sonuçları geldiğinde örnek kalibre edilebilir. P5, yeni dersler ve yapay zekâ kapsamı beklemede.

## V3.1 · Yedi teslimatın geçmişi

27 Aralık 2026 · **P4 · 4/7 tarihsel durum.** [P3 Windows teyidi](docs/development/P3_WINDOWS.json) ve [P4 çalışma alanı](docs/development/P4.md). [P2 Windows teyidi](docs/development/P2_WINDOWS.json) ve [Academy](docs/development/P3.md). [P1.7 Windows kaydı](docs/development/P1_7_WINDOWS.json) ve [P2 denetimleri](docs/development/P2.md). P1.2–P1.6 aynı çalışma alanının ara önizlemeleridir. P1.7 FINAL ilk teslimatı toplar. Yeni bir P1.x dizisi açılmaz. Doğrulamayı engelleyen hata aynı teslimatın FIX kaydında çözülür. Kullanıcı her teslimatta tek ZIP’i tek Windows CMD satırıyla çalıştırır.

| Sıra | Teslimat | Hedefler | Geçişte aranacak sonuç |
| --- | --- | --- | --- |
| 1 | P1.7 FINAL · Ortak mühendislik alanı | 11 · 08.01–08.10, 09.05 | Aynı revizyonda girdi, düzenleme, yıl, akış, onay ve dosyadan geri açma sınanır. P2 yalnızca doğrulanmış onaylı girdilerle başlar. |
| 2 | P2 · Tesisler ve saha geometrisi | 19 · 01.01–01.08, 02.01–02.06, 09.01–09.04, 09.06 | Tesisten tesise akış, yan ürün, kapasite, takvim ve saha sınırları bağımsız dengeyle karşılaştırılır. |
| 3 | P3 · Çevrimdışı Academy | 7 · 10.01–10.07 | Ders, eğitmen ve öğrenci görevleri çevrimdışı yeniden oynatılır. 10.02 ve 10.04 korunur. |
| 4 | P4 · LCA, bölgesel veri ve lojistik | 17 · 03.01–03.08, 04.02, 07.01–07.08 | Kaynak, lisans, coğrafi kapsam ve rota varsayımları girdiden sonuca izlenir. |
| 5 | P5 · Yatırım ve belirsizlik | 14 · 04.01, 04.03–04.06, 05.01–05.09 | Uygulanabilir seçenekler, fiyat tarihi, nakit akışı ve duyarlılık bağımsız örnekle doğrulanır. |
| 6 | P6 · Mühendislik asistanı ve raporlama | 11 · 06.01–06.09, 09.07–09.08 | Öneri, açık onay, geri alma ve tekrar üretilebilir rapor aynı girdileri kullanır. |
| 7 | P7 · Bilimsel inceleme, uyumluluk ve yayın | 19 · 02.07–02.08, 11.01–11.08, 12.01–12.09 | Önceki altı teslimatın kanıtları, eski dosyalar, izinler, bağımsız inceleme ve yayın kararı birlikte değerlendirilir. |

**Toplam 98 hedef.** 12 tarihsel APEX grubu ve 140 iş kimliği korunur. 22 dış koşul ayrı izlenir. Her teslimatta sınanan kapsam, kalan bağımlılık ve sonraki sorumlu kaydedilir. Deneyler saha pilotu, bağımsız bilimsel kabul veya yayın izni sağlamaz.

**Kabul sınırı.** PR43S / OE-470 özgün kurulum planını 12/12 tamamladı. Yedi geliştirme teslimatı bu sayacı değiştirmez. P1.6 Windows yerel önizlemesinde iki sekme, 20 yıllık görünüm ve yedi düğümlü sentetik taslak doğrulandı. 24 düğüm ve 64 hatlı ağın Windows üzerinde elle düzenlenmesi bu kaydın dışında kalır. P1.7 FINAL adı P1 teslimatının sınırını belirtir. Canlı sürüm ve bilimsel kabul ayrı kararlardır.

[Plan on GitHub](https://github.com/SimplePuddin/openenviro/pull/14) · [P1.7 FINAL](docs/development/P1_7.md) · [P1.6 Windows](docs/development/P1_6_WINDOWS.json) · [P2 intake](docs/development/P2_HANDOFF.md) · [98 goals](docs/development/V31_SCOPE.md)

## Product direction

OpenEnviro is a research and education platform for transparent environmental engineering screening. The roadmap prioritizes a usable, reproducible product rather than the number of commits or tests. The [checkpoint](docs/development/checkpoint.json) records the accepted baseline and next increment; the [technical backlog](docs/development/technical-backlog.md) preserves original work-item identities and details. Historical items are not necessarily still open in their entirety.

[12 delivery groups and 98 item checks (Türkçe)](docs/development/APEX_V2_TR.md) map the requested user tasks to the [original APEX V2 packages](docs/development/APEX_V2.md#original-work-packages). The [scope additions](docs/development/APEX_V2_TR.md#ek-kapsam) identify new and extended goals. Follow the [large delivery rule](AGENTS.md#large-deliveries) across groups. Combine compatible work into one reviewed delivery with one ZIP and one Windows CMD command where possible. Keep scientific methods, interfaces and architecture individually testable.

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

## Current baseline and direction

[PR43S OE470](https://github.com/SimplePuddin/openenviro/commit/297e54dafd88d858662a94f4f0528375e0f8d9c13d69b04db519915be908dae6) closed delivery 12 of 12 on the original candidate. [Main CI/CD](https://github.com/SimplePuddin/openenviro/actions/runs/51837173446), [SDK](https://github.com/SimplePuddin/openenviro/actions/runs/51837173414) and the [native receipt](https://github.com/SimplePuddin/openenviro/blob/4e01b9eda1c486a812a4b1245fc9a06b09df222c1355f241fd23b195405b553d/receipts/297e54dafd88d858662a94f4f0528375e0f8d9c13d69b04db519915be908dae6.json) identify the same source. The maintainer separately confirmed Windows synchronization and private backup. See the [five acceptance checks](docs/development/DELIVERY_12.md) and [recovery record](docs/development/PR43S_LINKS.md). Keep the [P1.0 and P1.1 task](docs/development/PR43S_LINKS.md) reproducible.

**P1.6 local development.** [Browse one revision across years and trace dense routes](docs/development/P1_6.md). Keep draft and accepted figures distinct. [P1.5 Windows](docs/development/P1_5_WINDOWS.json) covers two tabs and the initial draft. Continue with year-specific allocation evidence, manual editing and usability checks before expanding limits.

**P1.5 local development.** [Reconcile each output and inspect dense connections](docs/development/P1_5.md) with the same reviewed CityDesk inputs. The [P1.4 Windows confirmation](docs/development/P1_4_WINDOWS.json) covers two tabs and the synthetic draft. Keep [all 98 targets](docs/development/V31_SCOPE.md) and the 12 existing deliveries. Multi-material component characterization and independent field validation remain open.

**P1.4 local development.** [Edit a typed facility network](docs/development/P1_4.md) against the existing city revision. Review exact annual balances and capacity before approval. Replay OE-CITY/8 from inputs. Retain all [98 goals](docs/development/V31_SCOPE.md). The [P1.3 Windows report](docs/development/P1_3_WINDOWS.json) covers the automatic synthetic walkthrough only. Multi-output transformations, dense layout, specialist invalidation and independent review remain open.

**P1.3 local development.** [Move facility cards and edit allocations](docs/development/P1_3.md) within one city revision. Keep layout changes independent of engineering inputs. Restore an unfinished tab draft by project, revision and input basis. Resolve conflicts before review. Preserve the [two-receiver calculation](docs/development/P1_2.md) and the [98 goals](docs/development/V31_SCOPE.md).

The [P1.2 FIX1 Windows observation](docs/development/P1_2_FIX1_WINDOWS.json) confirms the two preview tabs opened. Keep both previews separate from deployment evidence. There is no new installation slot or stable release.

**V3.1 work order.** P1 begins with the project contract and accessible visual editor. P2 connects facility processes and site geometry. P3 extends the offline Academy. P4 handles inventories and regional logistics. P5 covers investment and uncertainty. P6 connects assistance to accountable reporting. P7 maintains evidence, compatibility and release decisions across all six areas. These seven work packages share the [existing delivery budget](docs/development/DELIVERY_12.md).

**PR43R accepted, delivery 11 of 12.** [Work through the compost decision](docs/development/PR43R_WORKSHOP.md) using a keyboard, three contract variants and a local assistant. Check mass and cost independently. Hold field and external judgments open.

**PR43Q.** [Review cell geometry, earthworks and the selected investment](docs/development/PR43Q_REPORT.md) together. Check annual quantities, missing heights and source dates. Recalculate the private HTML report and verify print, CSV and metric DXF offline.

**PR43P FIX1.** Verify the [selected annual ledger](docs/development/windows-browser-downloads.md) against the original download and local calculation. [Check regional profiles, siting constraints and fleet costs](docs/development/PR43P_REGIONAL.md). Compare directed routes before and after a closure. Inspect shifts and round trips, missing data, source permissions, annual cost and fuel emissions offline.

**PR43O.** [Choose dispatch and investment together](docs/development/PR43O_DISPATCH.md). Compare dated cash flows, maximum regret and additional emissions for the residual stream the original site could not take. Check the full finite set, rejected plans and a separate price after selection.

**PR43N.** [Trace life cycle impacts](docs/development/PR43N_INVENTORY.md). Reconcile the process ledger, expose exclusions and withhold affected totals when coefficients are missing. Keep the original municipal project and dated inventory separate.

**PR43M.** [Follow the landfill](docs/development/PR43M_LANDFILL.md) through cell filling, cover, monthly drainage, leachate treatment, methane and aftercare. Preserve the reviewed network and earlier archives.

**PR43L.** [Run a connected city](docs/development/PR43L_NETWORK.md) through shared limits and reconcile treatment, energy, inventory and unresolved destinations.

**PR43K.** [Review a revised city forecast and annual capacity](docs/development/PR43K_CAPACITY.md). Approve one bound local proposal, undo, reopen the history and recompute the annual ledger.

**PR43J.** [Compare verified annual decisions and methane timing](docs/development/PR43J_COMPARISON.md). Follow the [twelve-delivery budget](docs/development/DELIVERY_12.md) including PR43H and PR43I.

**PR43I.** [Check a saved annual ledger](docs/development/PR43I_LEDGER.md) against the approved study. Review the first annual difference and optionally check the printed digest. Input recovery remains separate.

**After acceptance, delivery 10.** Link geometric quantities and decisions to a traceable accessible report. Check dimensions, source dates, language, printing and export replay. Retain the [APEX V2 register](docs/development/APEX_V2.md) and [twelve-delivery budget](docs/development/DELIVERY_12.md).

## Development history

The entries below retain their original milestones and candidate labels. Consult the current baseline above and the exact commit evidence when resuming work.

### PR34B baseline

PR34B (integrated verification throughput, including the PR33B FIX2 portable connected material workspace) is deployed and verified in the native receipt and both exact-commit triggered workflows; the interim public-source rights policy preserves prior MIT grants; the main web distribution includes AD, WtE, pyrolysis and gasification screening. Thermal records remain detached, with an explicit counterfactual city quantity reference, not an allocation to the existing city facilities. The accepted SDK includes explicit detached gross-mass routing. Existing archives cover V1–V9; accepted Connect alpha.9 has 27 tools. The [model register](docs/models/README.md) distinguishes demonstrated software results from open scientific validation.

### Earlier sequence through the connected material workspace

Preserve the accepted evidence-driven review and candidate-first CI gates. The interim public-source rights transition is accepted. The city/waste form and provenance pilot is accepted. The [early production preflight and compiler replay](docs/development/compiler-lab.md) are accepted, including actual Linux Node 24 normal/offline build byte equality. The [modular runtime and lossless offline metadata](docs/development/modular-runtime.md) are accepted after native recovery. The [deployment verification compatibility](docs/development/deployment-verification.md) increment is accepted. The [detached thermal screening workspace](docs/development/thermal-workspace.md) is accepted. The [common facility network V1](docs/models/facility-network.md) is accepted: declared gross-mass daily routing and detached thermal adapter. The Connect alpha.6 candidate with four additional thermal and facility tools is accepted. The [guided decision preview](docs/development/guided-decision-preview.md) is accepted. The [shared-city thermal decision adapter](docs/development/city-thermal-alternative.md) is accepted (Connect alpha.7): one replayed V1 design-day residual source and explicit terminal classification. The [optional offline decision studio](docs/development/optional-offline-studio.md) is accepted on Windows and Linux. The [hosted studio catalog](docs/development/hosted-studio-catalog.md) is accepted: opt-in online access and exact HTML download, with unchanged core offline bytes and independent live annex verification. The [project-bound material routing preview](docs/models/project-material-routing.md) is accepted. The [material routing studio](docs/development/material-routing-studio.md) is accepted on both SDK OS jobs, using the same source engine in a separate offline visual editor. PR31C extends [hosted catalog discovery](docs/development/hosted-studio-catalog.md) to both pinned HTML files with explicit V1/V5 choices and is accepted. PR31D adds two read-only material routing Connect tools (alpha.8) and is accepted. [PR32A FIX1 same-project decision comparison](docs/development/material-routing-decision.md) is accepted, including both exact main workflows and native receipt. PR32B FIX1 extends comparison and exact decision replay through Connect (alpha.9) and has matching native and CI acceptance. PR33A introduces a [connected material network preview](docs/models/connected-material-network.md): exact V5 ownership, acyclic MRF facilities, explicit output destinations, capacity bypass and full component conservation. It is accepted by exact native and CI evidence. PR33B FIX2 is the accepted [visual connected-project workflow](docs/development/connected-material-workspace.md) over the same engine. Extend the existing graph with explicitly validated chemical, water and energy transformations, annual ledgers and review/apply/undo; integrate main workspace discovery within measured capacity. Continue useful guided workflows and visual design improvements alongside connected engineering. Finish decision support, international data and real AI workflows through coherent increments. Treat SWOLF-Py capabilities as a documented comparison target: inventory and replicate relevant scenarios under matched assumptions; implement independently from appropriately licensed sources or integrate separately under compatible terms. Do not claim superiority before measured evidence. The [comparative capability program](docs/development/competitive-capability.md) expands the comparison to additional relevant tools, with evidence-based acceptance and a dedicated advanced comparison stage before the final release. Final product polish, external validation, controlled brand migration and actual publication are separate acceptance gates. No fixed PR count or promised scientific outcome.

### Quality program

See [development quality review](docs/development/quality-review.md). Risk-based advanced tests (property, mutation, fuzz, architecture, fault recovery), reproducible independent science, calculation inspection and data lineage, secure supply chain, bounded performance measurement, accessibility, end-to-end task benchmarks, evidence-linked agent review and opt-in AI evaluation are cross-cutting acceptance work, not a separate endless project. Preserve the original 140 technical work items; no fixed PR count. External human research, independent scientific review and actual adoption remain separate evidence.

PR34B combines [bounded verification, shared studio compilation, runtime startup improvements and dependency caching](docs/development/verification-throughput.md) and is accepted by main runs 49050785788 and 49050785761 and the native receipt. [OE-100 evidence continuity](docs/development/evidence-continuity.md) strengthens core test identity and final-state evidence without changing the product. After exact acceptance, [OE-110](docs/development/implementation-queue.json) combines immutable file identity, study decisions and hosted connected-workspace discovery. Keep the separate kernel prototype in review until actual source and compatibility are established.

PR35A FIX1 / OE-100 is accepted by exact main runs 49057509025 and 49057508997 and native receipt. PR35C / OE-110 integrates the FIX2 native laboratory slice into the existing hosted material URL and main application discovery. PR35C FIX2 is deployed and verified by exact main runs 49066781562 and 49066781507 and the native receipt. [PR36A / OE-120](docs/development/project-dependency-kernel.md) introduces the live dependency contract over the existing three-node executor, preserves frozen historical archive sources, and remains a candidate until full native and exact CI/live acceptance. Further numerical boundary changes and generalized model/transaction ownership are separate increments.

PR36A / OE-120 is deployed and verified by exact main runs 49070525054 and 49070525099 and the native receipt. PR36B adds the versioned live numeric ingress contract and explicit guided/existing population domains without migrating historical archives or raw SDK solvers. Acceptance remains pending; the residual raw SDK overflow and model-intermediate underflow review precedes any scientific contract migration. OE-130 remains the next transaction-ownership track.

PR36B / OE-120 is deployed and verified by exact main runs 49075827517 and 49075827505 and the native receipt. PR36C adds opt-in checked waste v2 and applies the numerical range guard to the live city project and guided workflow without changing historical V1-V9 replay. Candidate acceptance is pending. OE-130 will bind project changes to revisions and ownership; broader scientific solver and direct-tool domain migration remains open.

PR36C / OE-120 checked city slice is deployed and verified by exact main CI/CD 49078604571, SDK Readiness 49078604643, Python SDK 49078604625 and native receipt. [PR37A / OE-130](docs/development/project-owner.md) adds revision-bound live city ownership. Keep separate model bridges and archive compatibility; durable multi-writer atomicity, general scientific numerical bounds and physical-flow ownership remain open.

PR37A is accepted on exact native/CI/live evidence (main `35d21dfd7a2c16a3e16f43cd383abf3d8d424fbc4436277f02afbd1d3b52dd96`). PR37B is a bounded [explicit checkpoint coordination](docs/development/project-checkpoint-locks.md) candidate; general durable ownership of the live revision and facility/lab transactions remain open. Preserve the 1.2 MB hard offline budget and all old archives.

PR37B is accepted on exact native/CI/live evidence (main `2849fbdd510f680e3ad16b5b8359367bb38386643fed50843f693b75512acb05`). PR37C FIX1 is a bounded [staged connected lab transaction](docs/development/lab-transaction.md) candidate. Durable live revision ownership and explicit external proposal approval remain open. Preserve the 1.2 MB hard offline budget and prior archive contracts.

PR37C FIX1 is accepted by exact main CI/CD 49090399958, SDK Readiness 49090399957 and the native receipt. PR37D adds [versioned explicit checkpoint revisions](docs/development/project-checkpoint-revisions.md) with legacy read and explicit save migration, without changing project archives or solver identities. The persistent whole-live ledger and external proposal consent remain open.

PR37D is accepted by exact main CI/CD 49093953643, SDK Readiness 49093953566 and the native receipt. [PR37E / OE-130](docs/development/external-city-proposal.md) introduces strict external city edit proposals, local calculation and explicit revision-bound approval. Full acceptance is pending; after it, proceed to bounded physical-flow ownership (OE-210) while retaining unresolved whole-live durability, provider integration, detached models and scientific review as separate work.

PR37E is accepted by exact main CI/CD 49099972216, SDK Readiness 49099972269 and the native receipt. [PR38A / OE-210](docs/development/terminal-intake.md) introduces a read-only, exact-source terminal intake ownership ledger over the existing connected MRF engine with explicit receiving demands, declared daily limits and optional represented-year repetition. Full candidate acceptance, downstream process adapters and durable whole-live ownership remain separate.

PR38A / OE-210 is deployed and verified by exact main runs 49103465924 and 49103465878 and the native receipt. [PR38B](docs/development/owned-ad.md) adds one owned AD design-day reactor preview and independent mass/element balances without altering archived solvers or the web distribution. Exact candidate acceptance is pending; other process adapters, transformed output ownership, UI integration and external science remain separate.

PR38B / OE-210 is deployed and verified by exact main runs 49106577490 and 49106577488 and the native receipt. [PR38C owned compost and joint biological screening](docs/development/owned-compost.md) connects the unchanged mixing and CHON engines to owned feed and verifies a single common AD+compost selected boundary. Candidate until fresh exact-source native, CI and live acceptance. Thermal/landfill adapters, transformed-output ownership, accessible integrated UI and external scientific validation remain separate.

PR38C / OE-210 is deployed and verified by exact main runs 49109867228 and 49109867230 and native receipt. [PR38D owned disposal and four-process preview](docs/development/owned-disposal.md) connects the unchanged WtE and landfill capacity engines to exclusive owned destinations and closes one selected design-day boundary with AD and compost. Candidate until exact native, CI and deployment evidence. Direct landfill annual airspace requires explicit represented-year repetition; process output ownership, thermal residue routing, gas/leachate models, integrated visual workflow and external science remain separate.

### PR38E-F / OE-210 deployed

- Secondary storage ownership and complete selected-boundary reconciliation; explicit daily receiving limit and represented-year airspace alternatives.
- Offline residue decision workspace: exact-source replay, compare, localized review and export/reopen. Native and both CI browser gates mandatory; no new hosted asset.
- Exact main web/SDK workflows 49120654660 and 49120654606 plus maintainer-native receipt accepted this bounded increment.

### PR39A / OE-210 deployed

- Publish the exact synthetic residue workspace in the existing optional catalog without changing core web assets, archived models or the automatic PWA cache. Retain actual offline residue tasks and require hosted navigation, exact download, independent calculation and five-file live comparison.
- Exact main web/SDK workflows 49127265464 and 49127265454 plus maintainer-native receipt accepted the hosted synthetic example.

### PR39B FIX2 / OE-210 deployed

- Blank local own-project file workspace: seven-source replay, optional residue plan, explicit source-bound intake and process templates, generated project-specific HTML; no CLI needed to run the file workspace. Preserve accepted solver, archive and hosted bytes.
- Recover from a stale optional residue plan through an explicit remove control that preserves required sources. New emitted-page state tests and a real browser removal/download task; preserve all earlier checks.
- FIX2: keep the original populated responsive matrix and add the blank-state matrix; wrap long German words and constrain mobile actions without hiding overflow. Capture actual layout failures in the native and CI evidence.
- Exact main web/SDK workflows 49183533264 and 49183533452 plus maintainer-native receipt accepted the local source workspace.

### PR39C FIX1 / OE-210 deployed

- Four localized source-bound form editors; exact allocation shares, blank missing fields, optional capacity and explicit provenance. Validate actual downloaded plan bytes using existing preview adapters; require re-import before use.
- Preserve prior file/template paths and solver, archive and hosted identities. Four new responsive matrices and exact integrated HTML replay. FIX1 requires genuine routing file replacement, observed change-event evidence and stale connected/late editor refusal.
- Accepted exact main workflows 49187842609 and 49187842441 plus native receipt.

### PR39D / OE-210 deployed

- Save and reopen one verified complete local study file; preserve seven/eight exact source bytes, revalidate through unchanged engines and keep current work on failed open. Reuse forms and allow individual replacement. No automatic persistence or solver/hosted change.
- Accepted exact main web/SDK runs 49190974054 and 49190974069 plus native receipt.

### PR39E / OE-210 deployed

- Add opt-in byte-exact hosted own-project delivery within the existing annex budget. Preserve the original program and previous studios. See [hosted catalog](docs/development/hosted-studio-catalog.md).
- Accepted exact main web/SDK runs 49195016311 and 49195016178 plus native receipt.

### PR39F FIX1 / OE-210 deployed

- Explicitly validate and use allocation and process plans in the current local study without intermediate JSON downloads. Clear only changed-source dependencies and keep export/reopen. Retain existing proof and hard budgets.
- Next: source-bound material/network creation in the same workflow, further destinations, gas/leachate and external science.

### PR39G / OE-210 deployed

- Guided source-bound routing and one-stage sorting network in the own-project tab; existing exact-source preview engines, no new solver or live project writeback.
- Preserve advanced imports and complete study format, 4033 core identities and all existing acceptance gates. Next: broader network/residue destinations, partial study continuity, gas/leachate, shared project ownership and external science.

### PR39H / OE-210 deployed

- Verified partial source checkpoints allow multi-session work without premature final results or changing OEWORK1 bytes.
- Keep exact source and replay gates, PWA bytes and fixed publication bounds. Next: broader networks and destinations, gas/leachate, reports and explicit live ownership.

### PR39I / OE-210 candidate

- Guided two-product single-stage sorting extends the current local workflow with explicit output classifications and exact partial-study continuity.
- Preserve old engines, full and partial archives, PWA bytes and bounds. A live source bridge needs an explicitly measured migration of the frozen main application.

### PR40A candidate: staged unified contracts

Integrate the selected detached Production Mastery source contracts before changing the frozen web shell. The accepted PR39I baseline, old studio assets and all previous mandatory checks are retained. The [detached contract gate](docs/development/unified-contracts.md) must pass in native and CI before promotion. The next increment evaluates measured capacity and browser execution; production Studio, durable live ownership, Scientific Intelligence, external provider and scientific validation remain separate.

### PR40A FIX1 candidate: strict Python outcome evidence

The native detached gate stopped on Python textual summary verification. FIX1 preserves every existing test and uses a machine-readable result bound to the nine optimizer identities; human output is retained separately. No product, scientific or budget change relative to PR40A. PR40B remains blocked until fresh exact-source acceptance.

### PR40B deployed: bounded browser lanes

PR40A FIX1 accepted by main runs 49423910769 and 49423910543 and exact native receipt. Adopt the Production Mastery browser scheduling slice; see [browser throughput and evidence](docs/development/browser-lanes.md). Keep the exact application bytes and all previous tests, including detached contracts. Next: capacity optimization, live Studio integration and then Scientific Intelligence.


PR40B accepted by exact main runs 49430898219 and 49430898352 and maintainer-native receipt. The CI lane receipt records 248 exact checks in 173.663 seconds with no responsive warnings.

### PR40C FIX1 candidate: measured build capacity

Adopt the Production Mastery 01 performance slice and relative [capacity acceptance](docs/development/capacity.md). All core, browser, studio, detached contract and compiler gates remain. The old PWA shell changes intentionally; no application/scientific source, archive format or SDK change. Next: owner/profile and live Studio integration, then Scientific Intelligence.

The initial capacity candidate passed both candidate CI workflows, including the full thermal replay and 62,230 offline bytes saved. Native thermal record reopen failed; FIX1 uses strict original download and selection evidence with real application replay and no weakened gates. Do not promote until fresh acceptance.

### PR41A deployed: live Decision Studio

PR40C FIX1 accepted (main CI/CD 49454394497 and SDK Readiness 49454394416). PR41A accepted by exact main runs 49470132869 and 49470132922 and native receipt. The lazy city Decision Studio shares the existing owner, explicit approval, revision and V1 checkpoint. The observed Linux process crash in the initial SDK candidate run did not produce a numerical mismatch; its second run passed without source changes. This is not a diagnosed runtime defect.

### PR41B deployed: local study drafts and screening

[Saved studies and allocation screening](docs/development/PR41B_STUDIO_STUDIES.md) extend the live Studio without a second owner, new dependency or scientific solver migration. The new saved draft library does not replace the city checkpoint. Whole-plant profile and constrained economic optimization remain next; all previous gates remain mandatory.


PR41B accepted by exact main CI/CD 49524458705 and SDK Readiness 49524458907 with native receipt. The accepted capacity report measures 1,170,433 offline bytes; earlier hard limits and relative capacity gate remain unchanged.

### PR41C candidate: facility cost planning

[Facility profile and bounded cost planning](docs/development/PR41C_FACILITY_COST.md) exposes the existing grid decision solver in the Studio. The two-option design-day screening is deliberately separate from detailed process design and the scientific multi-year MILP. All existing gates and exact-source acceptance remain mandatory.

PR41C FIX2 is deployed by exact main CI and native acceptance. [PR42A annual Scientific Intelligence](docs/development/PR42A_SCIENTIFIC_STUDY.md) adds a detached, archive-based read-only study and reproducible exports; candidate until fresh Windows/Linux and deployment evidence. Preserve existing PWA and SDK budgets. Next connect explicit validated study profiles and reports to the main workflow, without inventing scientific acceptance or unapproved provider access.


PR42A annual scientific study is deployed and verified by exact main runs 49648213258 and 49648213268 and the native receipt. [PR42B](docs/development/PR42B_STUDIO_PROFILE_BRIDGE.md) adds explicit portable Studio profile export and read-only annual study intake. Require exact profile and archive identities, separately reviewed synthetic process/price/site assumptions, additive scientific and actual browser evidence. Continue with a guided local scientific review workspace and further process coupling without reducing capacity, compatibility or scientific gates.

PR42B FIX1 retains the same profile and scientific scope; correct the platform-dependent outer checksum ordering and require the two new canonical-path regressions before acceptance. No scientific or checksum verification relaxation.

PR42B FIX1 accepted by exact main CI/CD 49657149048 and SDK Readiness 49657149129 plus the matching native receipt. Accepted offline capacity is 1,187,857 bytes (12,143 bytes below the hard limit).

### PR42C candidate: local Scientific Studio

[Scientific Studio](docs/development/PR42C_SCIENTIFIC_STUDIO.md) provides a local, read-only profile-based scenario and reporting workspace backed by the existing annual scientific engine. Keep the accepted main PWA distribution byte-identical and retain all native, CI and relative capacity gates. New real-browser tasks and downloadable bundle verification are additive. No external validation or live project ownership change is asserted.

PR42C accepted by exact main CI/CD 49668892428 and SDK Readiness 49668892360 plus native receipt. Scientific Studio has actual browser acceptance.

### PR42D candidate: constrained scientific decision review

[Constrained decisions](docs/development/PR42D_CONSTRAINED_DECISIONS.md) reuse the annual scientific solver for explicit objectives and limits, independent physical reconciliation and source-bound replay. Retain all earlier gates and exact PR42C PWA bytes.

PR42D accepted by exact main CI/CD 49680068455 and SDK Readiness 49680068347 plus native receipt.

### PR42E candidate: bounded biological process review

[Biological process review](docs/development/PR42E_BIOLOGICAL_PROCESS_REVIEW.md) connects explicit one-component residual alternatives to existing compost and anaerobic digestion SDKs with independent physical and source-bound replay checks. No baseline credit, live write or change to accepted PWA bytes. Complete system optimization, thermal property and fate inputs, and external acceptance remain open.

PR42E accepted by exact main CI/CD 49695515805 and SDK Readiness 49695515804 plus native receipt.

### PR42F candidate: bounded thermal process and solid fate review

[WtE and solid fate review](docs/development/PR42F_THERMAL_PROCESS_REVIEW.md) reuses the existing complete oxidation SDK in the read-only local Scientific Studio, with explicit dry LHV/ash and independent mass/energy/fate closure. No baseline credits, live writes or inferred product yields. Preserve exact PWA bytes and all prior gates.

PR42F Recovery accepted by exact main CI/CD 49711245709 and SDK Readiness 49711245716 plus native receipt. Canonical browser executable pin and real early startup preflight resolved the native browser lookup failure without changing the accepted candidate tree.

### PR42G candidate: declared conversion and common facility portfolio

[Joint facility portfolio](docs/development/PR42G_JOINT_PORTFOLIO.md) uses existing thermal conversion and biological/complete oxidation SDKs. Connect up to five separate routes to one issued material inventory, with explicit product and residue fate intentions and shared receiving capacity. No inferred yields, automatic routing, baseline credits or live owner writes. Add exact independent numerical, record and real browser evidence; preserve all prior gates and exact accepted PWA bytes.

PR42G FIX1: native Studio browser gate correctly stopped on importing an old joint portfolio after changing the sorting cost. The restore code resolved the obsolete plan before validating the study binding. Check identity and issued references before resolving them for both conversion and portfolio records, retain the complete source comparison, and require two new exact regressions including the real changed-study HTTP sequence. Preserve all original browser tasks, physical models and PWA bytes.

PR42G FIX1 accepted by exact main CI/CD 49727001046 and SDK Readiness 49727000940 plus native receipt.

### PR42H candidate: declared portfolio cost and climate screening

[Portfolio accounting](docs/development/PR42H_PORTFOLIO_ACCOUNTING.md) compares up to five submitted physical portfolios using common explicit financial and climate factors, the issued freight and discount basis, hard limits and finite Pareto selection. Incomplete outlet fates remain excluded from ranking. No avoided credits, full LCA, continuous optimization or live writes. Preserve the accepted PWA bytes and every earlier gate.

PR42H accepted by exact main CI/CD 49737980084 and SDK Readiness 49737980185 plus native receipt.

### PR42I candidate: fixed-design commissioning and annual allocation

[Fixed-design portfolio planner](docs/development/PR42I_PORTFOLIO_PLANNER.md) uses a bounded annual MILP for optional commissioning, explicit periodic renewal, shared inventory and receiving capacity, gross cost and declared climate. Recalculate each positive annual flow with existing process models; preserve exact accepted PWA bytes and every earlier gate. No automatic sizing, revenue, avoided credits or live writes.

PR42I accepted by exact main CI/CD 49746830681 and SDK Readiness 49746830701 plus native receipt.

### PR42J candidate · Declared facility sizes

[Compare facility sizes](docs/development/PR42J_FACILITY_SIZES.md) in local Scientific Studio. Reoptimize the investment schedule and yearly flows for each combination of up to two alternative capacities. Show the change from the base design and withhold a choice if a solve remains incomplete. Keep all prior gates and accepted PWA bytes.

PR42J accepted by exact main CI/CD 49940877685 and SDK Readiness 49940877634 plus native receipt.

### PR42K candidate · Package 01 investment and sales

[Compare investment cash flows](docs/development/PR42K_FINANCE.md) in local Scientific Studio. Review capped sales, retained outlet expenses, expansion, renewal, retirement, NPV, IRR diagnostics, payback, break-even intake fees and stress scenarios on fixed plans. Preserve physical dispatch, prior archives and accepted web bytes. Require exact local and hosted evidence before acceptance.

PR42K accepted on main by CI/CD 49948582156, SDK Readiness 49948582301 and the matching native deployment receipt.

### PR42L candidate · Package 02 local project workspace

[Start or review a city](docs/development/PR42L_CITY.md) from Scientific Studio. Use one local copy across guided, project and expert views. Check V1–V9 archives before extracting shared city inputs, compare revisions and verify facility consequences before sending inputs for a new study. Keep the original archive, lab owners, solver and hosted application unchanged. The hosted workspace and migration of the remaining direct numeric tools are still open.

PR42L accepted on main by CI/CD 49982140665, SDK Readiness 49982140738 and the matching native deployment receipt.

### PR42M candidate · Package 02 recovery and portable review

[Recover a project](docs/development/PR42M_RECOVERY.md) after closing the local server. Review current and previous inputs, save a browser copy explicitly or download the offline viewer. The published app links to the viewer. The local workspace revalidates the complete saved history and requires confirmation. Continue with shared lab editing, numeric input boundaries and measured offline headroom after acceptance.

### PR42N candidate · Package 02 city and facility capacity

[Review one city and facility revision](docs/development/PR42N_CAPACITY.md). Explore 21 design-day splits, check the first annual shortfall, export both tables and compare facility history in the optional project viewer. PR42M is accepted. PR42N requires fresh native, CI and live evidence. Additional routing destinations, broader shared lab editing and external scientific review remain open.

### PR42O candidate · Package 02 to 03

PR42N was accepted on main with CI/CD 50108765812, SDK Readiness 50108765764 and the matching deployment receipt. [Route one city feed through three to six gates](docs/development/PR42O_ROUTING.md), review annual and common disposal capacity, and replay the exported revision independently. Keep characterized material, two-site optimization and sales separate. Continue with source-bound component flows after exact acceptance.

### PR42O FIX1 candidate · Audit of the Package 02–03 boundary

PR42O is accepted on main with workflows 50132722036 and 50132721932 and a matching native receipt. [FIX1](docs/development/PR42O_ROUTING.md#fix1-review) reconciles capacity limits with exports and labels incomplete disposal estimates before approval. Retain the controlled native, CI and deployment checks for this change.

### PR42P candidate · Package 03

PR42O FIX1 is accepted on main with CI/CD 50147771411, SDK Readiness 50147771514 and the matching deployment receipt. [Trace one sorting line](docs/development/PR42P_SORTING.md) through a city revision, a buyer specification and a shared disposal constraint. Keep the fixed-yield case available for comparison. Connecting treatment and residual inventories remains open until the material ownership and time boundaries are explicit.

### PR42Q candidate · Package 03

PR42P is accepted on main with CI/CD 50189865829, SDK Readiness 50189865766 and the matching deployment receipt. [Trace sorting residuals to the site](docs/development/PR42Q_RESIDUALS.md) to review annual acceptance, costs, remaining volume and optional water treatment. Preserve the prior comparison and independently replay the approved inputs. Product yields after delivery, permit compliance and site calibration remain open.

### PR42R candidate · Package 03

PR42Q is accepted on main with CI/CD 50239517840, SDK Readiness 50239517919 and the matching deployment receipt. [Follow the accepted feed through composting](docs/development/PR42R_COMPOST.md) and check what the buyer can actually collect each year. Compare the storage and pickup limits, the disposal load and the annual cost without a buyer. Alternative conversion routes and independently validated field performance remain open.
