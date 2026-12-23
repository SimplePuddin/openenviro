# Print a fixed outlet decision

The local Scientific Studio can prepare a private HTML brief and a matching JSON ledger. You can explain why a selected contract performs differently at the two electricity prices, even if another plan has a smaller maximum extra cost.

## Try the ten-year teaching example

1. Run the [fixed-plan comparison](PR43G_REGRET.md) for the 2031–2040 study with six years of optional coverage.
2. Under **Prepare a decision brief**, choose the full annual contract, 25% digestion and separate gate and haulage charges. The selector starts blank. For a shorter contract, explicitly select one of the lowest-cost start years listed for that row.
3. Review the selection and consent to including the project identifier, declared prices, inputs and sources. Choose **Prepare private files**. The host recalculates from the approved study. It rejects a changed project, an excluded share or an unlisted date.
4. Save **Printable HTML** and **Annual ledger · JSON** together. Open the HTML offline and use Ctrl+P or ⌘P. Use A4 portrait and turn browser headers and footers off to avoid including the local path. In the ten-year example, the decision and yearly tables fit on two pages. Longer schedules can span additional pages.
5. Check the file digest printed near the end against SHA-256 of the original JSON bytes. The digest links this pair of files. It does not certify the source or validate a supplier's offer.

### Why an alternative can be worth documenting

| Discounted real EUR, base year 2031 | Base price | Lower sales price |
| --- | ---: | ---: |
| Selected plan | 4,515,400.10 | 4,695,992.78 |
| Cheapest feasible cost for this price | 4,515,400.10 | 4,516,369.89 |
| Extra cost | 0.00 | 179,622.90 |

Only the electricity export price changes, from 0.22 to 0.044 EUR/kWh. The selected plan has the lowest base cost. Keeping existing capacity at 0% digestion limits the larger difference to 969.79 EUR. Both delivery tariffs tie at zero deliveries. The brief preserves both winners. It never treats selecting an alternative as an endorsement.

The example reserves ten years in the selected full contract. The six-year quote is an alternative. The brief counts actual covered years at the top and lists the alternative duration with its quote.

For the separate zero-fee test, change the quoted window to all ten years and set both window fees to zero. The base-price minimum drops to 4,465,208.82 EUR. Six zero-delivery choices then tie with a maximum gap of 51,161.06 EUR. Free capacity does not eliminate the difference in operating costs.

### Reconcile the ledger

- Each year, split the selected wet stream between the primary limit and the second outlet. Each receiver has its own annual limit. Unused capacity expires. The split quote costs 9 + 30 × 0.10 = 12 EUR per wet tonne sent to the second outlet. Replace the original digestate charge on those tonnes only.
- The teaching plan pays 125,000 EUR of initial capital and ten annual fees of 6,500 EUR. Annual fees are due at each covered year-end even if unused. Discounted at 5%, those fees total 50,191.28 EUR. Prepaid alternatives charge once at time zero even when coverage begins later.
- For each price, add initial capital, any prepayment and the sum of the annual discounted net costs. Annual costs already include delivery and the applicable fee. The JSON stores yearly net amounts and their discounted values. Totals use the original calculations before display rounding.
- The maximum gap uses the larger difference from the two market minima. Multiple winners and their tied dates are retained. No probability, authorization to book, site acceptance or independent scientific approval is implied.

## Handle private files

Edits, revoking consent or changing the selected plan remove access to the prepared files in the form. Files already saved remain on your computer. Opening the JSON in the same study with the same full-term offer restores period inputs only. Recompare, choose the plan and consent again. Keep both files outside the public repository.

## Reproduce the checks

Use the solver environment, a fresh browser directory and the existing buyer modules.

```sh
python -B tools/science/studio/brief_audit.py --out brief-audit.json
node tools/science/studio/verify_outlet_needs.mjs "$SOLVER_PYTHON" brief-browser "$MODULES" --brief
```
