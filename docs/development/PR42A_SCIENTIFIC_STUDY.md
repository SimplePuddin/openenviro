# PR42A: Annual scientific study (candidate)

## Scope and provenance

The selected numerical, physical, geographic, cash-flow/partial inventory, optimization, finite-risk and reporting modules originate in the maintainer-provided `OE_Science(1).zip` (SHA-256 `696c380164f83db90d8ec2a1e13cc282f3d220776060adf279f2af5d9f3d8278`). This increment adapts them to the accepted PR41C FIX2 source rather than applying the experimental predecessor's project/UI or assistant stack. Existing solvers, V1-V9 readers, SDK, PWA, Studio and prior grants are unchanged. New files use the repository's interim public-source rights policy. This is a detached offline CLI/report, not a new live web feature.

Current V1 archive replay validates exact archive bytes using the accepted reader, recomputes checked annual results and compares generated, recycled, landfill and retained-compost quantities with the independent Python checked schedule. Only the annual generated wet waste is the counterfactual study feed; old allocations are neither applied nor counted again. Existing project data is never written. Require explicit synthetic network, site and stress assumptions; missing, incompatible or corrupt inputs stop. A saved result is not permission to change a project.

## Run with the scientific environment

Use Python 3.13 and Node 24, the pinned solver NumPy 2.3.5 and SciPy 1.17.0 (the unified gate installs these in an isolated temporary environment). In a separate local virtual environment with those two packages installed, run from the repository root:

```
python -B tools/science/study/run.py --example --out ../OpenEnviro-science-example
python -B tools/science/study/run.py --archive ../OpenEnviro-science-example/baseline.openenviro --inputs ../OpenEnviro-science-example/inputs --out ../OpenEnviro-science-replay
```

Choose new directories outside the repository. The installer and CI already run the synthetic study automatically and preserve `unified-gate/science-example.zip`. For a different city archive, provide explicitly reviewed `network.json`, `site.json` and `shocks.json` with matching start year, horizon, declared waste days, real EUR price year, annual index, source regions and physical parameters. No site, price or capacity is automatically asserted as measured. The example is the template; it does not represent a real city's facilities. Existing V1 project archives are retained byte-for-byte in exported reports. V2-V9 are not accepted by this new intake adapter; their existing readers are unaffected. No model/provider API requests are needed during calculation.

## Model boundaries

- Annual wet input is checked city daily generation times explicitly declared waste days. Capacity constraints, explicit loaded distances, exclusive technology per site and common landfill capacity constrain the yearly allocations. Mechanical recovery is not verified final recycling. No AD, compost, incineration or complete chemical transformation model is integrated here.
- Annual input equals separated product plus stored wet mass. Storage volume uses declared density and cover ratio. Existing first-order right-grid landfill gas model with declared material methane potentials, collection, oxidation, methane flare and CHP is applied to stored residues. Post-closure methane is tracked; post-closure water and power revenue are excluded. The existing reference discrepancy remains open.
- Landfill water is a separate rainfall/operational bucket over calendar periods, not moisture mass or the fixed 365-day waste schedule. The simplified equivalent area is a volume/depth approximation, not a hydrogeological design. Explicit chloride concentration yields collected load; no permit claim.
- Dated constant real EUR cash flow. NPC = initial CAPEX + sum of yearly net cost discounted at year-end; replacement, sale receipts and residual value are explicit. Climate is a partial cut-off inventory (transport, operational electricity, process CO2 and emitted methane); no substitution credits, capital inventory, full LCA, or implied sale of carbon credits.
- SciPy HiGHS solves mixed-integer installation and continuous annual allocations. Six epsilon thresholds and two endpoint solves sample alternatives, not the complete Pareto frontier. Bounded teaching example: 25 years, 250,000 base population, 1% growth, 1 kg/person/day, 365 days, 4% real discount. The ten unweighted stress conditions compare each fixed-build policy with a reoptimized scenario-specific oracle. Regret is not a probabilistic loss estimate. Infeasibility remains explicit.
- Geographic points and connecting lines are synthetic; no route service. Great-circle checks are not actual road distances. Use declared loaded kilometers, never infer road inputs from map coordinates.

## Evidence and remaining work

The existing `tools/unified/gate.py` now invokes the science gate in the same isolated solver environment on native Windows and both mandatory workflows. It retains old 42 Node/9 Python identities and prior certificates. Require 29 additional exact scientific test IDs with no skips, three sampled plans, eight optimal solver records, ten stress conditions, 75 annual export rows, independent analytical annual input, mass closure, discounted cost, original package reference metrics, water closure, exact archive and code hashes, source-bound receipt chain and report ZIP inventory. The example bundle contains `review.html`, `annual.csv`, `sites.geojson`, exact V1 archive, full JSON results and input files; the ZIP is separately reverified before main promotion and after sync. No private user study is uploaded by this gate.

Preparation ran the new study gate with Node 22.16.0, Python 3.13.5 and pinned solver versions; this does not substitute for the locked Node 24 candidate, native browser/SDK, exact CI and live Pages checks. No external review or reference reconciliation claimed. Later work includes explicit Studio interchange, broader physical process models, robust scientific benchmarks, real provider and user experience. Preserve the established production capacity gate and do not relax PWA budgets.
