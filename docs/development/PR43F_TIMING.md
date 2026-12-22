# When should an outlet reservation start?

Use the local Scientific Studio to compare the dates of a contract of known length. You need two prices for that length, one annual and one prepaid. The comparison assumes the same quotes remain available on other dates. Check that assumption with the supplier.

## Try the teaching example

1. Open the [selected period example](PR43E_TERM.md). Use the 2031–2040 study, the limit of 50 wet tonnes per year and the proposed limit of 71.878827. Keep the full annual offer at 6,500 EUR.
2. Compare 2033–2038 at 6,000 EUR per covered year or 42,000 EUR upfront. Retain the dated synthetic source. Select **Compare start years** after the four-option comparison.
3. The six-year contract can start in 2031 through 2035. In both electricity cases, the annual payment is cheapest for 2035–2040. All five starts tie for prepayment. The 25% share requires additional capacity in every year, so none of those six-year contracts can support it. Open **Compare periods and exclusions**. For a 2031 start the first uncovered year is 2037. Starting in 2032 already leaves a gap in 2031.
4. Compare the best six-year contract with the alternatives below. The qualifying 0% plan uses none of the extra capacity. The contract leaves 6 × (71.878827 − 50) = 131.272962 wet tonnes unused. A later start reduces the present cost of annual payments, but even the lowest contract cost exceeds each reference.

| Electricity case | Lower-cost reference | Reference cost | Best six-year total | Extra cost |
| --- | --- | ---: | ---: | ---: |
| Base | Full annual | 4,515,400.10 | 4,541,424.59 | 26,024.49 |
| Lower export price | Current capacity | 4,516,369.89 | 4,541,424.59 | 25,054.71 |

Amounts are synthetic present costs in real 2031 EUR. Differences use unrounded values. Choosing all ten years leaves one start. Its best contract uses 25% digestion at the base electricity price and 0% under the lower export price. These are separate scenarios. The study cannot guarantee which price will apply.

## Reconcile a result

- Count both endpoints. A horizon of H years and a duration of L years give H − L + 1 complete periods. No renewal, partial last period or carryover is allowed. The entered dates identify the comparison period and duration. They do not move the valuation date.
- Keep a single digestion share across the entire study. For each year subtract the primary limit and the original outlet capacity from the selected stream, with a floor of zero. Every positive remainder must fall inside coverage and fit the added annual capacity. Keep every other constraint. An idle year uses zero additional capacity. Sum unused additional tonnes over covered years only. Infeasible shares have no idle or unused estimate.
- Compare the delivered and itemised prices. Minimise the whole-study cost for each eligible start, with ties resolved by smaller share then delivered tariff. Charge the quoted annual fee at each covered year-end, including idle years. Use the original study clock. Charge the alternative upfront payment once at time zero. Preserve all equal starts and payment types before display rounding.
- Savings use the cheaper eligible current or full annual contract as reference. The interface labels negative savings as extra cost. Missing alternatives carry no price. A lower contract cost in one scenario does not establish a single best choice across both.

## Reopen and verify

The optional JSON file contains private inputs. Reopen it using the contract inputs picker on the identical approved study and full annual offer. Only the six term fields return. Run both comparisons again. A changed price, parent offer, study or revision invalidates results. No choice is written to the city.

Follow the [previous checks](PR43E_TERM.md) and use fresh evidence paths with the same solver and module directory.

```sh
python -B tools/science/studio/timing_audit.py --out timing-audit.json
node tools/science/studio/verify_outlet_needs.mjs "$SOLVER_PYTHON" timing-browser "$MODULES" --timing
```

Keep the zero-price regression. In the lower electricity case for the full ten-year example, the four-option comparison ties current capacity with both zero-fee terms. The timing comparison ranks only the two payment options and reports current capacity separately. Check both winner sets explicitly.
