# A04: Deterministic gas sensitivity and uncertainty screening

The gas laboratory now offers a one-at-a-time (OAT) screening analysis using the same existing `calculateGasScenario` implementation as the main gas view. It introduces no new kinetic, collection, energy or climate equation. The current LandGEM published-reference discrepancy remains open; see [the recorded EPA example](landgem-reference.md). This feature is not a correction of the LandGEM age convention, validation against field data, a statistical confidence interval, a probability distribution, or an uncertainty quantification claim.

## Method and units

For each active assumption and requested relative change p (10, 20, 30, 50 or 100 percent), the baseline scenario is recalculated, then two separate cases are evaluated with factors (1-p/100) and (1+p/100). Fractions cannot exceed one. Clipping is explicitly identified. Zero inputs remain zero under relative perturbation. Each row varies only the stated scalar or explicitly grouped set of inputs. Invalid endpoint calculations are reported as unavailable, never as zero. A row's ranking uses max(baseline, lower, upper) minus min(baseline, lower, upper); unavailable spans rank last. The common signed chart axis is centered on the baseline and uses all finite endpoints. The bar position is not a probability or a guarantee that intermediate values lie between the two endpoints.

| Active assumption | Definition and constraint |
| --- | --- |
| k | First-order decay rate (1/year), scaled independently. The response is nonlinear and may change sign with inspection year. |
| L0 | Manual methane potential (m3 CH4 per wet metric tonne), scaled only in manual mode. |
| Waste intake | All annual accepted masses (wet metric tonnes), scaled together. This is an imposed intake schedule, not a new feasible landfill design. |
| Collection | Methane collection fraction, clipped at one. Generated gas is unaffected by collection; energy/emissions may change. |
| Moisture | Buswell mode only. All wet-basis sample moisture fractions are scaled together, while wet mass and dry-basis elemental fractions stay fixed. Not an empirical moisture/kinetics relation. |
| Biodegradation | Buswell mode only. All dry-element conversion proxy fractions are scaled together; not a measured biodegradable fraction or kinetic rate. |

Metrics: annual generated methane (m3 CH4/year), peak annual methane over the modeled period (same unit), cumulative modeled methane (m3 CH4), annual net electricity (MWh/year) and annual net climate benefit (tCO2e/year). Climate benefit may be negative. The gas-volume reference basis remains that of the input methane potential; manual and Buswell inputs must use compatible bases. Annual indicators use the chosen inspection year; peak/cumulative indicators span the entire modeled period. Changes to inputs, inspection year, metric or range invalidate visible results until a new run. The analysis does not write to saved city scenarios or gas input fields.

## Reproducibility

The CSV contains fixed column identifiers and full numeric precision, including unavailable values as blank cells with an explicit status. The JSON contains the complete gas input object, selected metric/year/range, numerical results, method identifier and screening engine baseline; it may include user-entered material names. Review it before sharing. Both are local browser downloads; no external network calls are made by the analysis. The original archived SDK remains unchanged.

For a local exported JSON, from the repository root with Node 24:

```bash
node tools/science/replay_sensitivity.mjs path/to/export.json
```

The bounded replay tool checks the schema, engine identity and regenerated results (relative tolerance 1e-12, absolute floor 1e-10 to allow floating-point variation). It does not prove that source measurements are correct or authenticate the file's creator. The tool limits inputs to 2 MiB, 200 annual rows and 256 sample materials. No data is uploaded. The production browser gate replays a real exported snapshot and checks the CSV against that replay.

## Evidence status

Regression, analytical responses, browser behavior and reproducibility are tested. EPA LandGEM workbook execution, independent review of the model and measured uncertainty distributions remain open. The original published example and its observed discrepancy are retained rather than adjusting tolerances or choosing a different equation solely to fit the example. A formal global sensitivity study would require defensible joint distributions and correlations; it is outside this feature.
