# Which digestion share fits the city and its budget?

In the installed local Scientific Studio, choose **Follow compost to a buyer**, approve the synthetic city and select **Compare investments**. An existing approved city with a compost receiver also works. Load the synthetic example explicitly or enter every assumption. Select **Compare investments** to check five fixed digestion shares. Select a row and year to inspect the physical and monetary accounts.

## Try a change that affects the choice

The teaching city admits 4,500 wet tonnes in 2031. The default study uses its first ten operating years, 2031–2040. It prices flows in constant 2031 EUR with a 5% real discount rate. The table rounds only for display.

| Target digestion share | Initial EUR | Present cost, EUR | With export price down 80%, EUR | Largest extra cost, EUR |
| ---: | ---: | ---: | ---: | ---: |
| 0% | 0 | 4,516,369.89 | 4,516,369.89 | 125,701.48 |
| 25% | 125,000 | 4,461,323.62 | 4,641,916.30 | 125,546.42 |
| 50% | 250,000 | 4,425,996.01 | 4,790,467.17 | 274,097.28 |
| 75% | 375,000 | 4,390,668.41 | 4,939,018.03 | 422,648.15 |
| 100% | 500,000 | Excluded | Excluded | Excluded |

At EUR 0.22 per kWh, the lowest cost occurs at 75%. At EUR 0.044 per exported kWh, 0% costs least. Imports still cost EUR 0.22 per kWh. The 100% option exceeds the EUR 450,000 budget by EUR 50,000.

To measure regret, subtract the lowest feasible cost in each market from the plan's cost in that market. Take the greater of the two differences. At 25% that amount is EUR 125,546.42, just EUR 155.06 below the 0% alternative. Try changing the export price cut from 80% to 80.1%. The least-regret share moves to 0%. This narrow margin merits a closer look at the electricity contract. No probabilities are assigned to the two prices.

Try the full 20 years. All five plans then violate a site constraint. Check the first shortfalls before proposing changes. A shorter study leaves later investment needs outside the comparison.

## Accounting boundary

1. Recheck the approved city, buyer history, calendar and source inputs. Run the [exclusive feed study](PR42U_FEED_SPLIT.md) from the first year through the same final study year for each share. Carry compost stock forward within each alternative. Keep actual sales subject to the original quality, availability, buyer calendar and capacity. The study applies a separate assumed sale price.
2. Retain the annual intake cap and diverted quantities. A missed target blocks that plan even when compost could take the excess. Check annual reactor space, upstream and compost limits, cake, liquor, ammonia and sulfide equivalent outlets, digestion methane releases, landfill volume and reserve, and unresolved flows. A violation excludes the entire plan from both rankings. The first affected year is retained per condition. Conditional physical quantities remain visible. No feasible plan means no winner.
3. Multiply the largest required working volume in the study by the assumed installed cost per cubic metre. Compare this year-zero outlay with the capital budget. The reactor limit is an upper bound on buildable working volume. The cost basis assumes a new installation. Annual fixed charges apply in every study year with installed capacity, including idle years.
4. For each year, multiply each wet feed by its processing rate. These assumed rates cover process water, heat and managing the separate side streams. Add the common disposal cost, the cost of taking cake and liquor and the applicable fixed charge. Deduct only sold compost and the signed value of net electricity. Net electricity already includes the digestion auxiliaries and compost blowers. A negative balance is a purchase. The second case cuts the positive export price only.
5. Discount each year-end net cost by dividing by (1 + real rate) raised to the year index starting at one. Add capital once. Compare lower costs first. Exact ties prefer the smaller target share. Only eligible plans enter the two market minima and the minimax regret comparison. The grid covers five fixed allocations and makes no claim about intermediate shares or adaptive dispatch.

All monetary inputs are scenario assumptions independent of the city's existing cost account. Unchanged upstream operations, taxes, financing, replacement, retirement, terminal credits and residual stock value are outside this boundary. No avoided carbon, heat or digestate sales credits are granted. Direct digestion methane, compost sold, disposal mass and net power are physical indicators. A full life-cycle assessment, site-specific chemistry, network expansion, long-term service after the chosen horizon and field acceptance remain open.

## Reproduce the result

Save the approved project as `OpenEnviro_Investment.oecity` and the study as `OpenEnviro_Investment.json`. Both can contain project text. Review before sharing. Restore the city as a copy, open the same study and load the matching JSON. Only validated settings transfer. The active project identity and revision are checked separately from the physical input fingerprint. Recalculate to produce fresh results.

The read-only `oe-investment/1` report retains every year, the price basis, assumptions, input fingerprint, units, constraints, annual costs and winners. The original project and public offline assets stay unchanged. The comparison remains separate from the existing [portfolio finance study](PR42K_FINANCE.md).

Run from a clean checkout with the installed solver environment, the production distribution and the matching local module. Use a new evidence directory outside the checkout.

```sh
python -B tools/science/studio/investment_audit.py --out "$EVIDENCE/investment-audit.json"
node tools/science/studio/verify_investment.mjs "$SOLVER_PYTHON" "$EVIDENCE/investment-browser" "$MODULES"
```

The independent replay checks annual quantities, capital limits, present costs and all five alternatives across twelve cases. The browser exercises actual downloads, matching recovery, stale and modified inputs, print and three languages. Automated tests leave participant and external acceptance open.
