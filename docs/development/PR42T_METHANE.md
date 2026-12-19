# Where did this year's methane come from?

In **Gas, energy & climate**, go to **Annual generation and emissions**. Choose a simulation year with the slider or arrow keys. Open **Which years generated the methane?**. In the synthetic example, 2051 is after the last intake. The site's earlier waste still produces about 1.620 million m³ CH₄ that year. Select 2031 to see why the first year's generation is zero.

The first number is generated methane for the selected year, before collection. The second sums the annual estimates through that same year. The table shows the wet tonnes deposited in each earlier year and the methane they produce in the selected year. The longest bar marks the largest contribution. Percentages use the annual total. An em dash indicates an undefined share. Scroll inside the table or print the open panel to see the full series. Look below the panel for collection, emissions and net electricity. Gas volume alone cannot tell you how much electricity reaches the grid.

## Source and scope

Manual schedules use the gas lab projection. Linked schedules take planned deposition from Landfill Builder, excluding cover and volume. A failed capacity check remains visible. No manual fallback is substituted. Only a connected city carries the applied document ID, document revision and session revision. Local gas assumptions retain their own synthetic, historical or edited status. Neither an edit nor an upstream link establishes a site measurement. Applying a city change, opening a saved engineering project or editing gas inputs recomputes the trace. Invalid inputs remove the result and export action.

**Download calculation** saves a local `oe-methane/1` JSON snapshot. It includes the schedule, effective k, L₀ and methane fraction, selected year, method and source fingerprint, contributions and full-precision reconciliation. Check project IDs and input values before sharing. For Buswell, the trace starts at the calculated yield and gas fraction, with dry gas at 0 °C and 1 atm. A zero-yield case records a null fraction. The internal arithmetic placeholder has no physical interpretation. Manual values share the supplied L₀ volume basis. Preserve the original project separately for material chemistry, source declarations and upstream edits. The JSON is a calculation record with no write path into a project.

## Method and evidence

`FOD-R10/1` identifies the existing right-end convention of `connected-landfill-gas-v1`. For intake year a and selected year y greater than a, use ages y − a − 1 + j/10 years for j from 1 through 10. Multiply the mean of exp(−k × age) by k (year⁻¹), deposited wet mass (Mg) and L₀ (m³ CH₄/Mg). The interface uses the evaluated engine factors. It includes explicit zero years and excludes future intakes and post-closure placeholders. The residual is the unrounded engine output minus the sum by intake year. Small differences can arise from floating-point addition order.

The [static workbook review](../models/landgem-evidence.md) distinguishes EPA 3.03 and 3.1 NSPS from 3.1 Inventory. At the same inputs, the left-end rate exceeds the current rate by a fraction exp(k/10) − 1 when the rate is positive. This diagnostic is independent of the displayed summation residual. It is undefined at zero generation. No correction is applied. See [the 3.02 example](../models/landgem-reference.md) for the unresolved external comparison. Use the existing sensitivity panel to vary assumptions one at a time. Neither a quadrature difference nor sensitivity to one parameter is a confidence interval.

## Reproduction

With Node 24 and Python 3.11+ in the source root, use a fresh output directory outside the checkout. The last command takes an actual downloaded trace.

```sh
python -B tools/science/methane_trace_audit.py --out ../trace.json
python -B tools/science/process_balance_audit.py --out ../process.json
node tools/development/verify_methane.mjs ../methane-browser
python -B tools/science/methane_trace_audit.py --replay ../methane-browser/baseline/methane-2051.json
```

The browser check needs a current production build and Chromium. The numeric replay checks one to 200 consecutive intakes and up to 200 years after closure. It compares both engines and a 70-digit direct sum, including the selected cumulative volume. For ordinary engineering scales, relative 1e−12 allows accumulation over at most 400 binary64 years. The 1e−8 m³ absolute floor handles near-zero roundoff and is much smaller than one millilitre. Numerical replay checks the declared inputs and method. It cannot authenticate their origin. A new model would require its own version, independent review and a migration decision preserving historical replay.

The separate process audit checks a synthetic Buswell batch, a daily digester with dewatering, and an annual capacity-limited landfill engine. Balance atoms, water, dry solids, digestate, gas destinations, electricity and heat at their respective boundaries. The fixtures use exact small stoichiometric examples and rounded project molar masses. Relative 1e−13 and absolute 1e−10 in the stated units cover binary64 rounding in these short sums. Retain the unassigned captured-gas warning. Do not combine the three independent feeds, energy outputs or credits. Joint routing belongs to PR42U.

## Pilot and rollback

Ask a student and an engineer separately to identify the largest contributor in 2051, explain what reaches the grid, change a gas input and recover the earlier scenario. Record unaided completion, errors, time, source identification and any confusion between generation and recovery. No human observations are claimed here.

The panel, read-only report and verification scripts are additive. There are no new archive readers, model changes or SDK exports. Before promotion, retain the accepted main and any failed candidate. A later rollback should use a reviewed forward change that removes the panel and associated tools together, preserving earlier archives and the deployment history.
