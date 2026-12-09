# OpenEnviro

[![Web CI](https://github.com/SimplePuddin/openenviro/actions/workflows/ci.yml/badge.svg)](https://github.com/SimplePuddin/openenviro/actions/workflows/ci.yml)
[![SDK CI](https://github.com/SimplePuddin/openenviro/actions/workflows/sdk-readiness.yml/badge.svg)](https://github.com/SimplePuddin/openenviro/actions/workflows/sdk-readiness.yml)
[![Web release](https://img.shields.io/badge/web-v0.5.0--alpha.2-157347)](https://github.com/SimplePuddin/openenviro/releases/tag/v0.5.0-alpha.2)
[![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**[Launch the engineering workspace](https://simplepuddin.github.io/openenviro/)** · [Documentation](docs/README.md) · [Scientific model register](docs/models/README.md) · [Releases](https://github.com/SimplePuddin/openenviro/releases)

OpenEnviro is an open-source environmental engineering screening and education platform. Explore municipal solid-waste systems, compare city scenarios, design conceptual infrastructure and inspect model outputs. Calculations run locally; no account or application server is required.

## Engineering workspace

| Area | Capabilities |
| --- | --- |
| Population | Two-observation arithmetic and geometric projections; validated CSV/XLSX import and templates |
| Waste | Generation, composition, wet/dry mass, elemental balance, biodegradability, allocation and integrated reject flows |
| Mechanical recovery | Explicit multi-stage separation, capacity bypass, component allocation, product purity/recovery, named other outflows and potential product revenue |
| Collection | HCS/SCS/transfer planning, vehicle loads, trip and fleet estimates, illustrative operating costs |
| Compost | Mixture moisture and C/N, conditioning, theoretical aeration, active/curing windrow and pad sizing |
| Landfill | Waste and cover airspace, reserve, rectangular mound geometry, phases and annual fill inspection |
| Gas, energy, climate | CHON Buswell potential, LandGEM-style annual generation, methane management, CHP and separate climate indicators |
| Anaerobic digestion (AD) | Explicit daily feed, biogas and methane, reactor HRT/OLR, net energy, digestate and detached V8 replay |
| Water and leachate | Explicit monthly/annual storage balance, selected drainage streams, concentration-based pollutant loads, capacity/bypass and conceptual treatment mass allocation |
| Data studio | Saved scenarios, comparison, JSON backups, CSV/XLSX exports, formula workbooks, HTML and print/PDF reports |
| Learning | Six Academy missions, local practice history and progress backups |
| Interaction | English/Turkish/German, dark/light/system themes, focused or continuous workspaces, Ctrl/Cmd+K tool launcher, accessible data tables, Sankey and projected 3D geometry |

The web app is installable as a PWA on supported browsers. After the first successful online preparation, published assets can be used offline. Export important scenario and Academy backups: browser storage may be cleared or evicted. User-supplied data is not put into the service-worker shell cache.

The current source also supports [portable water projects](docs/architecture/water-project.md): a version-6 `.openenviro` file contains the city, connected engineering and operations, three transport studies, material characterization and all three water stages. Inspection recalculates the archived inputs before explicit application as a new project copy. A guarded one-time reversal restores the preceding laboratory state. Earlier archive workflows retain their existing formats.

Water calculations are a conceptual screening model with explicit climate, area and treatment inputs. They are not EPA HELP, a calibrated leachate forecast or a discharge approval. Connected areas use the selected landfill phase's actual footprint and calendar; manual areas, water sources and pollutant identities remain visible. See [equations, independent examples and boundaries](docs/models/leachate-water-balance.md).

The current source adds [mechanical recovery projects](docs/architecture/mrf-project.md). A standalone or explicitly material-bound feed passes through declared separation stages on a tonnes-per-period basis. Every component's wet mass, water, dry matter, elements and biodegradable partition follows the supplied allocation matrix; processed reject alone feeds the next stage, while products, capacity bypass and named other outflows remain visible terminal streams. Product purity and recovery are separate quantities. Optional revenue requires an explicit price, price date, currency, marketed share and source declaration; it is potential gross product revenue rather than a financial feasibility calculation. See the [MRF equations and independent examples](docs/models/mrf-material-recovery.md).

A version-7 `.openenviro` archive contains the unchanged material project, MRF settings and an explicitly included or excluded water project. Replaying manual MRF settings does not require unrelated water or gas inputs; replaying the complete archive validates every included scope. An optional annual landfill alternative replaces only the selected direct-landfill share, under a declared repetition assumption and explicit terminal destinations, then runs the existing capacity, geometry and phase engines beside the unchanged baseline. It does not infer destinations, repeat upstream recovery, rebind water or gas chemistry, model AD/WtE, or solve closed recirculation. Calculation bounds and archive bounds are distinct: an otherwise valid large result can exceed the portable archive budget and is rejected visibly without dropping results.

The [AD workspace](docs/architecture/ad-workspace.md) supports independent daily screening, explicit read-only connected MRF capture and verified detached V8 project files. A detached copy never changes city allocations, saved records or live laboratory inputs. The user must supply feed chemistry and operational assumptions. It does not award annual diversion, electricity or emissions credits. See [the AD model](docs/models/anaerobic-digestion.md) and [V8 project contract](docs/architecture/ad-project.md).

The [local CLI, repository Skill and MCP application](packages/connect/README.md) expose seventeen tools and all eight archive formats in source version `0.1.0-alpha.4`, including the explicit AD model, two MRF engines and three water engines. This source distribution is separate from the published SDK versions below; it does not install a personal AI client configuration or publish a registry release. New web source changes require native installation and exact-commit CI/Pages acceptance.

## Released software and evidence

These are separate release lines, not contradictory version numbers:

| Distribution | Verified published baseline |
| --- | --- |
| Web and source | [v0.5.0-alpha.2](https://github.com/SimplePuddin/openenviro/releases/tag/v0.5.0-alpha.2), 7 December 2026 |
| TypeScript SDK | [@simplepuddin/openenviro-core 0.1.0-alpha.1](https://www.npmjs.com/package/@simplepuddin/openenviro-core/v/0.1.0-alpha.1) |
| Python SDK | [openenviro 0.1.0](https://pypi.org/project/openenviro/0.1.0/) (alpha maturity; no prerelease suffix) |

Published web baseline: **1,830 TypeScript regressions, 261 Python regressions, 64 browser checks**, plus 856 cross-language cases, 1,069,052 matching scalar fields, 22 matching rejections and 4,296 independent conservation checks. These are fixed release evidence, not a live claim about the latest commit. The seven exact-commit CI jobs and five public release assets were verified; see the release acceptance evidence. The SDKs are versioned independently of web presentation changes.

## Use and develop

```bash
npm install @simplepuddin/openenviro-core@0.1.0-alpha.1
python -m pip install openenviro==0.1.0
```

See [SDK usage](docs/SDK_USAGE.md) for imports and examples. Use Node.js 24, npm and Git for web development; the Python CI matrix covers 3.11, 3.12 and 3.13.

```bash
git clone https://github.com/SimplePuddin/openenviro.git
cd openenviro
npm --prefix apps/web ci
npm --prefix apps/web run dev
```

```bash
node --test "packages/core/tests/*.test.ts"
npm --prefix apps/web run lint
npm --prefix apps/web run build
node tools/verify_web_release.mjs
python -m pip install -e packages/python
python -m unittest discover -s packages/python/tests
```

The production browser gate needs a supported local Chromium-based browser. See [quality gates](docs/M21_M28_SDK_QUALITY.md). The academic comparison is separately reproducible with `python tools/science/reference_report.py --out reference-report.json`; use `--strict-reference` to fail on unresolved reference deviations. This report is not a field validation.

## Structure

- `apps/web`: React/Vite UI and offline build.
- `packages/core`: TypeScript engineering functions and regression tests.
- `packages/python`: independent Python implementation, notebooks and release checks.
- `tools`: browser, package, scientific and release quality tools.
- `docs`: topic-oriented documentation index and historical development records.

## Scientific credibility and limitations

OpenEnviro is **alpha research/education and preliminary screening software**, not a certified design tool, regulatory inventory, field-calibrated forecast or carbon-credit methodology. Software tests, language parity and conservation do not establish external scientific validity. The [model register](docs/models/README.md) separates these forms of evidence. A comparison against a published EPA LandGEM 3.02 example has identified a small, unresolved age-convention difference; the [benchmark report](docs/models/landgem-reference.md) records it without changing the released model. The newer EPA 3.1 workbook is not yet independently reproduced. Example Sakarya data and course-derived parameters need provenance and permission review; do not treat them as measured data or automatically MIT-licensed third-party material.

## Roadmap

The core product baseline, public SDKs, three-language workspace, reporting, Academy, offline and geometry studios are implemented. Remaining work: complete public-source model traceability and benchmark reconciliation; uncertainty and sensitivity; independent human review and data permissions; shareable scenarios and teaching workflows; parser and dependency assurance; archival DOI and actual user feedback. A stable release requires explicit acceptance of these limitations and evidence gaps, not just a high test count.

## Cite, contribute and report issues

[Citation metadata](CITATION.cff) identifies the verified software release; no DOI has been assigned here. [Contribution guidance](CONTRIBUTING.md), [code of conduct](CODE_OF_CONDUCT.md) and [security policy](SECURITY.md) apply. Independent equation checks, reproducible inputs, small test cases and documentation are especially welcome. Please do not include private city data or access tokens in issues or logs.

OpenEnviro code is distributed under the [MIT License](LICENSE). External sources and data retain their own rights and attribution requirements.
