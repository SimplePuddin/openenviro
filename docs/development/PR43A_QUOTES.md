# Which outlet quote costs less?

In the local Scientific Studio, calculate [a second digestate outlet](PR42Z_OUTLET.md). Open **Compare an itemised haulage quote** below its results. The calculation holds the destination, treatment, annual capacity and selected wet stream fixed. It compares two mutually exclusive price bases. It does not change the city, the municipal study or the original offer.

## Try the teaching city

1. Use the example investment settings with a 400 wet t/year cake limit, 25% digestion and ten years at 5%. Enter a second facility with 100 wet t/year capacity at 15 EUR/wet t including transport. Give a treatment and a source. Compare the five plans.
2. Enter 9 EUR/wet t at the gate, 30 km of loaded travel and 0.10 EUR per wet tonne-kilometre. Record a tariff source and date, for example “Teaching tariff, 2031”. Compare the quotes.
3. The gate and transport charges total 12 EUR/wet t. The 2031 transfer of 71.878826 wet t produces 2,156.365 wet tonne-kilometres. The gate costs 646.91 EUR and transport costs 215.64 EUR. Their sum replaces the delivered charge of 1,078.18 EUR. The ten-year present cost falls by 1,665.09 EUR. Base cost still favors 25% digestion. Stress cost and worst regret still favor 0%.
4. Try 60 km for a tie, then 90 km for a higher itemised price. Lower the secondary capacity to 50 wet t/year to see the exclusion. The annual ledger still shows conditional transfers. An excluded plan has no admissible ranked cost.

## How the comparison works

Let P be the delivered price, G the gate fee, D the one-way loaded distance and R the freight rate per wet tonne-kilometre. Each year, only the overflow actually assigned to the second facility is priced. Original quantities, primary charges and all other cost assumptions stay fixed. The two prices are P and G + D × R. Never add haulage to P. Empty returns, fixed truck costs, route availability, emissions and contract validation are outside this comparison.

For transferred mass M in year i starting at 1, the difference in present cost is M × (G + D × R − P) / (1 + r)^i at real discount rate r. Negative values favor the itemised charge. No transferred mass means no charge, even when unit prices differ. Recalculate both electricity cases and worst regret across the eligible plans under each offer. The break-even distance is a price comparison. It does not identify where a different plan becomes preferable.

For positive R and P at least G, the two prices meet at (P − G) / R. When the gate fee alone exceeds P, the delivered price is always lower at nonnegative distances. A zero freight rate gives a constant comparison. A mathematical crossing may lie outside the distance input range. Prices use real EUR of the first study year. Enter zero explicitly where applicable. Allow up to six decimal places, at most 100,000 km and at most 1,000,000 for each rate and the combined unit price.

## Save and check the result

**Save both quotes** writes a private JSON file containing project identifiers, settings, source descriptions, both offers and calculated values. To reopen it, use **Reopen inputs** on the same project copy, investment settings and share. Check the inputs, compare the five plans, then compare the quotes. Imported costs and rankings are ignored. The original single-offer file still opens in the same field. Changing the project, language, settings or selected share clears the comparison.

The [independent audit](../../tools/science/studio/outlet_quotes_audit.py) checks rational annual balances, exclusions and ranks against the solver. The [browser checks](../../tools/science/studio/quote_browser_checks.mjs) run in the existing outlet session and verify actual exports, keyboard layouts, altered results, late replies and unchanged city bytes. The example is synthetic. External scientific review remains open.
