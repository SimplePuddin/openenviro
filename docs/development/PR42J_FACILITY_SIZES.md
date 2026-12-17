# Comparing declared facility sizes

In local Scientific Studio, use the action under step 07 to copy a solved
planner query into step 08. An infeasible starting case can still be useful.
This snapshot belongs to the chosen study. Changes to the planner do not
silently change it. Add one alternative size for one or two technologies,
review the shared data, and calculate. Replacing the snapshot starts a new
comparison. Reopening a downloaded comparison restores only its settings.
A fresh acknowledgement and calculation are required.

## What changes

A proposed size replaces effective capacity (wet t per represented day),
capital (EUR and kg CO₂e), fixed operation (EUR/year), throughput charges
(EUR/wet t), other process emissions (kg CO₂e/wet t), renewal interval
(1–100 years), and replacement amounts (EUR and kg CO₂e). Each option needs
an explicit source note. Use the common real EUR price year. Figures are
user declarations. No scale factor, supplier verification or default zero
is inferred. Keep the same material, location, operating settings, receiving
limits, fates, inbound distance, discount rate, freight basis, commissioning
window, objective and lifetime limits. Use this mode only when the process
settings apply at each offered capacity.

For each subset of the offered replacements, run the unmodified
[annual planner](PR42I_PORTFOLIO_PLANNER.md) once. Two technologies give
four combinations including the base. This is a finite union of fixed-size
models. The smallest verified objective among their optima solves that
finite comparison. Enumeration limits work to four 30-second solver budgets
and preserves the earlier planner's code identity and record format. A
technology can remain unbuilt. Capacities cannot stack. Initial outlay,
renewals and operating costs follow the selected option once. Each positive
allocation is replayed in its actual source year.

An infeasible case has no schedule or totals. Any inconclusive solve
withholds the choice and the selected plan, even when another case succeeds.
A failed physical or financial check aborts issuance. Equal objective values
retain the first case, ordered by number of substitutions then technology
name. Differences equal selected minus base and exist only with a feasible
baseline. Peak utilization is the maximum annual processed wet tonnes
divided by installed daily capacity times represented days in that year.
An unbuilt facility has no utilization. All outcomes are conditional on
the declared inputs and inherited numerical tolerances.

## Reproducible synthetic check

The PR42I example permits commissioning only in 2054 and requires 18,250 t.
Compare 15 instead of 10 t/day of composting and 5 instead of 10 t/day of
gasification. Keeping only the smaller gasifier limits throughput to 16,425 t.
The joint case must use all 50 t/day. With only the larger compost facility
all facilities must operate, and the highest marginal cost is gasification.
Its last 5 t/day remain unused. The independent check in
`tools/science/studio/size_evidence.py` verifies three feasible cases,
the excluded combination and the selected 25-year ledger.

The joint option moves 1,825 wet tonnes from gasification to compost.
Receiving mass changes by 1,825 × (0.4 × 0.7 / 0.6 − 1.25) t.
Initial investment falls by EUR 40,000 at the start of year 25. Annual
operating charges fall by EUR 6,975 before receiving and freight.
At 4% the gross present cost difference is approximately −19,594.13 EUR.
These inputs are synthetic. There are no claims of site suitability, verified
savings, market revenue, continuous sizing, full LCA or external acceptance.

## Verification

Retain the previous 70 Studio tests and 51 browser tasks. Require 12 more
test identities, six browser tasks, nine additional layouts, two screenshots
and the actual downloaded record. Recheck the source binding, checksum,
all case statuses and numerical ledgers without the solver environment.
The local Studio gate is `python -B tools/science/studio/studio_gate.py --out <new-directory-outside-repo>`
with the pinned solver environment and Chromium. Keep all existing native,
SDK, CI, PWA and deployment checks. The previous planner and physical models,
V1–V9 project archives and public package interfaces stay unchanged.
