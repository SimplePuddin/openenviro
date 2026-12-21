# How much capacity does a second outlet need?

In the local Scientific Studio, open a city's investment study. Choose a digestion share, compare a [second outlet](PR42Z_OUTLET.md) and its [two quotes](PR43A_QUOTES.md), then calculate [price and distance ranges](PR43B_RANGES.md). Open **How much capacity does the second outlet need?** and choose **Check all shares**. The five bars share a scale. Open any annual table to see where a shortfall comes from.

## From an annual load to a limit

For each share and year, the [investment model](../../tools/science/studio/investment_service.py) supplies the mass of cake or liquid. Use one stream and one destination at a time. Limits and requirements are wet tonnes per operating year.

1. Subtract the primary outlet's annual limit from the generated mass. Take zero if the result is negative. This gives the load that needs a second outlet.
2. Subtract the second outlet's current limit from that load, again taking zero as the lower bound. The first positive remainder gives the first shortfall year. Count every year with a positive remainder.
3. Take the largest required load over the study for the total annual capacity. If several years tie, show the earliest. If all loads are zero, there is no peak year. Unused capacity does not carry between years.
4. The largest shortfall is the extra capacity needed. The proposal field takes the **total annual limit at the second outlet**. The button for each share copies the smallest value that covers the peak, rounded up to six decimal places. The input is unavailable if it would exceed the combined limit of one billion wet tonnes per year.

A proposal can reduce the limit, including to zero. Provide a source and date. **Compare capacity** recalculates both offers, both markets and the worst-regret choice for every eligible share. Each price and distance sweep uses the same physical flows and prices as the original. The screen shows which constraints still bind.

## Worked example

The synthetic 2031–2040 study uses 25% digestion, a 400 wet t/year primary cake outlet, a 50 wet t/year second outlet, and 5% real discounting. The modeled annual cake mass is 471.87882618578124 wet t. The first shortfall occurs in 2031 and recurs in all ten years.

| Second outlet limit in wet t/year | Remaining shortfall in wet t/year | Effect on the 25% share |
| --- | --- | --- |
| 50 | 21.87882618578124 | Excluded |
| 71.878826 | 0.00000018578124 | Still excluded |
| 71.878827 | 0 | Eligible under the example's other constraints |

The last two rows test numerical boundaries. They do not express field measurement precision or an engineering safety margin. With the [same tariff ranges](PR43B_RANGES.md), the base-case choice can now switch from 25% to 0% at about 104.18 EUR/wet t delivered or 951.77 loaded km for separate fees. The 100% share still exceeds the example's capital budget even when its whole stream fits.

In the separate growth test, the first shortfall occurs in 2033 and the peak occurs in 2036. Revising the second limit from 60 to 75 wet t/year moves the first shortfall to 2035. Inspecting a single year could miss the later bottleneck.

## Review, save and verify

The displayed present cost difference compares **separate fees minus delivery** for the selected share within each scenario. It excludes reservation fees and the investment cost of adding capacity. Ineligible shares receive no savings estimate. Declared limits do not establish a valid contract, route availability, permit, treatment performance or emissions.

**Save comparison** creates a private JSON containing inputs and calculated values. Reopen the file inside this panel after calculating the same range study on the original project copy. The project identity, revision, settings, focus, outlet, tariffs and ranges must match. Review the two restored proposal fields and calculate again. Imported annual values, totals and rankings are ignored. The approved project, history, municipal report and prior quotes stay unchanged.

The [independent audit](../../tools/science/studio/outlet_needs_audit.py) compares annual balances and exact fractions against the model's physical outputs. The [browser test](../../tools/science/studio/verify_outlet_needs.mjs) covers three languages, three widths, keyboard operation, delayed replies, integrity of the city archive and isolated downloads. Use a new evidence directory outside the checkout and a freshly built local module.

```sh
python -B tools/science/studio/outlet_needs_audit.py --out ../checks/needs-audit.json
node tools/science/studio/verify_outlet_needs.mjs "$(command -v python)" ../checks/needs-browser "$PWD/../checks/modules"
```

Field validation, independent archive review and the [LandGEM reference discrepancy](../models/landgem-reference.md) remain open.
