# OpenEnviro

Open-source engineering models for municipal waste, energy and environmental screening.

[![Web CI](https://github.com/SimplePuddin/openenviro/actions/workflows/ci.yml/badge.svg)](https://github.com/SimplePuddin/openenviro/actions/workflows/ci.yml) [![SDK CI](https://github.com/SimplePuddin/openenviro/actions/workflows/sdk-readiness.yml/badge.svg)](https://github.com/SimplePuddin/openenviro/actions/workflows/sdk-readiness.yml) [![Rights](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**[Launch the application](https://simplepuddin.github.io/openenviro/)** · [Optional studios](https://simplepuddin.github.io/openenviro/studios/) · [Documentation](docs/README.md) · [Releases](https://github.com/SimplePuddin/openenviro/releases) · [Roadmap](ROADMAP.md)

OpenEnviro helps students and practitioners explore municipal solid-waste systems, compare scenarios and estimate conceptual infrastructure requirements. Calculations run locally in the browser. No application account is required.

## Run the Kütahya 2024 example

From a checkout with Python 3.11 or later, run `python -B tools/science/studio/waste_case.py`. Use `--json` for the complete [WasteStream/1](docs/schemas/waste-stream-v1.schema.json) inputs, gate feeds and residuals. Use `--summer-days 184` to change the assumed summer period. No installation or service is needed for this example.

The [input file](examples/kutahya-2024/inputs.json) separates municipal collection rates, regional composition and illustrative separation and material assumptions. With 183 days per season, the collection estimate is 86,205.81 wet tonnes. S0 sends everything to landfill, S1 splits sorting, composting and residual feeds, S2 separates digestion, fuel preparation and residual feeds, and S3 sends the full stream to thermal treatment. The 45–60% moisture and 6–9 MJ/kg wet heating values are paired sensitivity inputs. The calculation ends at facility gates. It does not establish total city generation, net electricity, emissions or a preferred option.

Run `python -B tools/science/golden.py` with Node 24 and Python jsonschema to compare both SDKs. Direct landfill gas calculations now default to [L10](docs/models/landgem-evidence.md). Set `legacy_R10` to true for earlier direct calls. Existing versioned replay paths keep their original timing.

## What you can do

| Area | Available in the web workspace |
| --- | --- |
| City and waste | Population projections, waste generation, composition, allocation and material balance |
| Collection and recovery | Fleet and transfer planning, composting and mechanical recovery |
| Treatment and disposal | Landfill capacity and geometry, gas, leachate, anaerobic digestion and waste-to-energy screening |
| Analysis and learning | Scenario comparison, reports, data import/export, Academy exercises and three-language offline workspace |

## Choose a starting point

- **Estimate a city’s waste and compare allocations.** Start in the browser with [Decision Studio](docs/development/PR41A_LIVE_CITY_STUDIO.md). Try a [facility cost comparison](docs/development/PR41C_FACILITY_COST.md) with two declared sites. The browser also offers separate [pyrolysis and gasification screens](docs/models/thermal-conversion.md).
- **Trace a contract change.** In the [local Scientific Studio](docs/development/PR42L_CITY.md), open the [synthetic compost case](docs/development/PR42R_COMPOST.md). Follow one sorting line to its receiver. Compare sales, stock, rejects, disposal space and annual cost with and without a buyer. [Save a recovery file](docs/development/PR42M_RECOVERY.md) before closing the local server. The [workspace guide](docs/development/PR42S_WORKSPACE.md) covers linking the two views.
- **Explain a municipal decision.** [Prepare a report](docs/development/PR42W_MUNICIPAL.md) with annual balances, price sensitivity and the reasons a plan failed. Export HTML, Excel or CSV, print to PDF and verify a private project copy offline.
- **Compare investments.** [Screen five digestion shares](docs/development/PR42V_INVESTMENT.md) in the local Studio. See which plans fit the site and how an electricity price cut changes the cost ranking.
- **Compare treatment options.** Use the [local compost and digestion study](docs/development/PR42U_FEED_SPLIT.md) to split one intake, check reactor size and trace digestate and energy across operating years.
- **Trace methane generation.** In Gas, energy & climate, choose a year and [inspect each intake year](docs/development/PR42T_METHANE.md). Download the calculation and compare the model with the [EPA formula evidence](docs/models/landgem-evidence.md).
- **Compare investments.** Use a [local annual study](docs/development/PR42C_SCIENTIFIC_STUDIO.md) to compare [facility sizes](docs/development/PR42J_FACILITY_SIZES.md) and [cash flows](docs/development/PR42K_FINANCE.md) under declared market assumptions. This workflow needs the local Python solver. Keep its alternatives separate from the city totals.
- **Work from an existing archive.** The optional [studio catalog](docs/development/hosted-studio-catalog.md) offers city thermal and material routing tools, a synthetic residue example and an [own-project workspace](docs/development/owned-residue-workspace.md). Use the [connected material workspace](docs/development/connected-material-workspace.md) for a separate offline V5 network study. Download optional tools before going offline.
- **Automate a calculation.** The [Connect source package](packages/connect/README.md) offers 27 read-only tools through CLI and local MCP, including V1–V9 archive checks. The [capability register](docs/development/APEX_V2.md) distinguishes available workflows, candidate changes and open validation questions.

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

OpenEnviro project code is distributed under the [MIT License](LICENSE). Third-party code, data, teaching materials and trademarks retain their own terms. See [licensing and provenance](docs/development/licensing.md). Report issues through the [repository](https://github.com/SimplePuddin/openenviro/issues) and follow the [security policy](SECURITY.md).
