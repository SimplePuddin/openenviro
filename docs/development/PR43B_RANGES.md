# When does a different outlet quote or investment plan win?

In the local Scientific Studio, calculate [a second digestate outlet](PR42Z_OUTLET.md) and [two alternative quotes](PR43A_QUOTES.md). Open **When does the choice change?** below the comparison. Enter the lower and upper delivered prices in real EUR per wet tonne, the two one-way loaded distances in km, and a source with its date. Select **Compare ranges**. Equal bounds hold one input fixed. Each combination within the bounds is considered possible. No probability is assigned.

## Read the teaching example

Use the synthetic 2031–2040 study at 5% real discount, with 25% digestion selected, a 400 wet t/year cake limit and another 100 wet t/year available. The first offer includes freight at 15 EUR/wet t. The other charges 9 EUR/wet t plus 0.10 EUR per wet tonne-km over 30 km.

| Question | Result under these assumptions |
| --- | --- |
| At which distance does the second price reach 15 EUR/t? | 60 km. The two unit prices agree. The same plan can still lead. |
| What happens if delivery costs 12.50–120 EUR/t and the journey is 10–1,000 km? | Separate fees total 10–109 EUR/t. For distances from 35 to 1,000 km the two prices can match at some delivery price in the range. |
| What is the effect on the selected plan? | The 71.878826 wet t sent annually have a discounted weight of about 555.029243 wet t over the study. Separate charges minus delivery range from −61,053.22 to +53,560.32 EUR in present cost. |
| When does the leading plan change? | Under base electricity prices, 25% gives way to 0% at about 104.177239 EUR/t for delivery or 951.772390 km for the separate tariff. In this example 0% remains the stress and worst-regret choice throughout. |
| What if the second outlet can take only 50 wet t/year? | At 25%, about 21.878826 wet t remain unserved in 2031. That plan receives neither a ranked cost nor a saving. |

The chart compares **unit prices**. Each point corresponds to one delivered price and one loaded distance. The two plan tables use separate one-dimensional sweeps. Each sweep compares all eligible plans under a common price basis. It does not let individual plans choose their own tariff or treat the two axes as two charges on the same load.

## Reproduce the result

The [range calculation](../../tools/science/studio/quote_ranges.py) receives the annual cash and overflow trace from the existing [second-outlet calculation](../../tools/science/studio/secondary_outlet.py). For each plan, let Mᵢ be wet tonnes actually dispatched to the second facility in year i, starting with i = 1. Let r be the real discount rate as a fraction. The exposure W is the sum of Mᵢ / (1 + r)ⁱ. Physical dispatch remains Mᵢ. A transferred tonne incurs one replacement fee.

For a gate fee G, freight rate R, distance D and delivered price P, the change in present cost is W × (G + R × D − P). The lower bound uses minimum distance and maximum price. The upper bound uses maximum distance and minimum price. Negative values favor separate charges. An idle outlet has zero exposure. A fixed charge can tie over the entire distance interval. Bounds must be ordered and nonnegative, with at most six decimals, at most 100,000 km and at most 1,000,000 for each unit rate and the total.

For each market the cost is affine in the swept variable. Between crossings the cheapest benchmark is fixed. The maximum of the two excess costs gives each plan's worst regret. The solver examines intersections of these differences within each segment, including changes hidden between equal endpoint winners. It evaluates the open segments and the exact crossings separately. At equality the smaller digestion share wins. Missing neighbors at a boundary are left blank. The export preserves rational coordinates relative to the modeled inputs. Extra digits do not improve the precision of a field measurement.

## Save and review

**Save ranges** downloads a private JSON with the inputs, both original quotes, annual records and thresholds. Use **Reopen inputs** on the same project copy, revision, settings and share. Review and recalculate the outlet, both quotes and the ranges in order. Imported totals never supply a new answer. Existing single and paired quote files still work. Editing a parent input clears the dependent result. The city, investment draft and municipal report remain unchanged.

For a fresh verification directory outside the checkout, run the [independent annual audit](../../tools/science/studio/quote_ranges_audit.py) and [Chromium tasks](../../tools/science/studio/verify_quote_ranges.mjs) with the production module and scientific environment.

~~~sh
python -B tools/science/studio/quote_ranges_audit.py --out ../checks/range-audit.json
node tools/science/studio/verify_quote_ranges.mjs "$(command -v python)" ../checks/range-browser "$PWD/../checks/modules"
~~~

The audit conditions on the model's physical outputs. Five fixed shares and two electricity scenarios do not establish a global optimum. The declared limits do not verify route availability, return trips, permits, treatment performance, emissions or contracts. The independent field pilot, external archive review and [LandGEM discrepancy](../models/landgem-reference.md) remain open.
