# OpenEnviro

Public-source environmental engineering simulation and education software. Free to use.

[![Web CI](https://github.com/SimplePuddin/openenviro/actions/workflows/ci.yml/badge.svg)](https://github.com/SimplePuddin/openenviro/actions/workflows/ci.yml) [![SDK CI](https://github.com/SimplePuddin/openenviro/actions/workflows/sdk-readiness.yml/badge.svg)](https://github.com/SimplePuddin/openenviro/actions/workflows/sdk-readiness.yml) [![Rights](https://img.shields.io/badge/rights-interim-blue)](LICENSE)

**[Launch the application](https://simplepuddin.github.io/openenviro/)** · [Optional studios](https://simplepuddin.github.io/openenviro/studios/) · [Documentation](docs/README.md) · [Releases](https://github.com/SimplePuddin/openenviro/releases) · [Roadmap](ROADMAP.md)

OpenEnviro helps students and practitioners explore municipal solid-waste systems, compare scenarios and estimate conceptual infrastructure requirements. Calculations run locally in the browser. No application account is required.

## What you can do

| Area | Available in the web workspace |
| --- | --- |
| City and waste | Population projections, waste generation, composition, allocation and material balance |
| Collection and recovery | Fleet and transfer planning, composting and mechanical recovery |
| Treatment and disposal | Landfill capacity and geometry, gas, leachate, anaerobic digestion and waste-to-energy screening |
| Analysis and learning | Scenario comparison, reports, data import/export, Academy exercises and three-language offline workspace |

The source additionally includes separate declared-yield [pyrolysis and gasification models](docs/models/thermal-conversion.md) in TypeScript and Python. Detached screening is available in the main web interface. The local [CLI, Skill and MCP package](packages/connect/README.md) exposes 27 read-only engineering and project tools in the accepted alpha.9 source distribution and supports V1–V9 project archives. It is not an in-site language-model assistant. The [optional offline city thermal studio](docs/development/optional-offline-studio.md) is separately verified on Windows and Linux. The [studio catalog](https://simplepuddin.github.io/openenviro/studios/) hosts the V1 city thermal and V5 material routing studios and an explicitly synthetic integrated residue-storage example, as an independent Pages annex, not part of the required PWA cache or a new registry release. The separate [own-project local file workspace](docs/development/owned-residue-workspace.md#pr39b-fix2-candidate-own-project-local-file-workspace) supports exact source-plan replay and project-specific HTML generation without running CLI calculations. The [PR39C declaration forms](docs/development/owned-residue-workspace.md#pr39c-candidate-source-bound-declaration-editors) adds validated local intake and process plan editors. The [PR39D verified study handoff](docs/development/owned-residue-workspace.md#pr39d-candidate-complete-local-study-file) saves and reopens a complete verified source snapshot in one local `.oeworkspace` file. PR39E adds [opt-in hosted delivery](docs/development/hosted-studio-catalog.md#pr39e-candidate-hosted-own-project) of the exact accepted own-project program without uploading project files. PR39F FIX1 adds [direct validated plan use](docs/development/owned-residue-workspace.md#pr39f-candidate-direct-validated-plan-staging) inside the study; JSON export remains optional. PR39G adds [guided routing and a simple sorting network](docs/development/owned-residue-workspace.md#pr39g-candidate-guided-upstream-plans) starting from a V5 material archive; advanced plan imports remain available. [Partial study checkpoints](docs/development/owned-residue-workspace.md#pr39h-candidate-partial-study-continuity) preserve verified incomplete sources without saving unapplied form drafts or claiming final results.

The [project-bound material routing preview](docs/models/project-material-routing.md) is an accepted source CLI for explicitly allocating one replayed V5 municipal material stream while preserving wet/dry, water and element balances. It does not alter the project or infer facility performance. The [optional material routing studio](docs/development/material-routing-studio.md) is an accepted separate HTML editor for the same read-only workflow, available from matching successful SDK artifacts. PR31C added it to the optional hosted catalog alongside the accepted V1 city thermal studio. PR32A FIX1 is accepted: [compare two routing plans](docs/development/material-routing-decision.md) on the same exact V5 archive with a replayable comparison record. PR32B FIX1 is accepted: comparison and exact-record replay through Connect. PR33A is accepted: [connected material network](docs/models/connected-material-network.md) source CLI: explicit multi-facility ownership, capacities and component conservation on the same design-day basis. It remains a preview, not a live project mutation. PR33B FIX2 is a candidate [extended connected material workspace](docs/development/connected-material-workspace.md) for explicit visual editing and independent replay. The optional local HTML is built and validated separately; the existing hosted catalog and PWA bytes remain unchanged.

## Software and reproducibility

The web application, published SDKs and source candidates have separate versions. The currently published release lines are:

| Distribution | Published version |
| --- | --- |
| Web/source | [v0.5.0-alpha.2](https://github.com/SimplePuddin/openenviro/releases/tag/v0.5.0-alpha.2) |
| TypeScript | [@simplepuddin/openenviro-core 0.1.0-alpha.1](https://www.npmjs.com/package/@simplepuddin/openenviro-core/v/0.1.0-alpha.1) |
| Python | [openenviro 0.1.0](https://pypi.org/project/openenviro/0.1.0/) |

```bash
npm install @simplepuddin/openenviro-core@0.1.0-alpha.1
python -m pip install openenviro==0.1.0
```

See [SDK usage](docs/SDK_USAGE.md) for examples. Newer candidate features in `main` are not necessarily in those registry versions. The [engineering model register](docs/models/README.md) documents equations, assumptions, implementation and evidence. [Development evidence](docs/development/handoff.md) explains how to reproduce exact-commit checks. Export important local project backups before clearing browser storage.

## Develop

Requires Node.js 24, npm, Git and Python 3.11 or newer for the SDK.

```bash
git clone https://github.com/SimplePuddin/openenviro.git
cd openenviro
npm --prefix apps/web ci
npm --prefix apps/web run dev
```

The [development guide](AGENTS.md), [SDK quality guide](docs/M21_M28_SDK_QUALITY.md) and [contribution guidelines](CONTRIBUTING.md) describe testing and release checks. Contributions in model review, reproducible examples, documentation and accessibility are welcome.

## About and attribution

OpenEnviro was initiated and is maintained by **[Hikmet Emre Kurtbay](https://github.com/SimplePuddin)**, combining environmental engineering and software development. Development uses AI-assisted tooling alongside reproducible automated checks; contribution and validation claims refer to demonstrated work, not manual authorship of every line or independent peer review.

Use [CITATION.cff](CITATION.cff) when citing the released software, and specify the model version, inputs and assumptions. No DOI has been assigned. Independent reviewers and contributions are credited according to actual contributions.

**Scope:** Alpha research, education and preliminary screening, not certified design, regulatory approval, calibrated field prediction or carbon-credit methodology. The [LandGEM benchmark](docs/models/landgem-reference.md) records an unresolved reference difference. External data retain their own rights; permission and independent scientific review remain open.

[Interim rights notice](LICENSE): previously MIT-licensed material retains its original rights; new protected project-owned material is rights-reserved except for the stated permissions. The official application remains free to use. The published releases listed above retain their original licenses. See [licensing and provenance](docs/development/licensing.md). Report issues through the [repository](https://github.com/SimplePuddin/openenviro/issues); do not include private data or credentials. See the [security policy](SECURITY.md).
