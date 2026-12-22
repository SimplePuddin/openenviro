# Which outlet plan would you keep at either electricity price?

Use **Compare fixed plans** in the local Scientific Studio if you have to choose a contract before you know which electricity price will apply. The comparison measures how much more each fixed plan would cost than the cheapest feasible plan at each price. A smaller maximum extra cost means less exposure to choosing the wrong plan.

## Reproduce the teaching case

1. Follow the [selected period example](PR43E_TERM.md) for 2031–2040 at a real discount rate of 5%. Keep the separate process limit at 400 wet tonnes per year, the existing outlet limit at 50 and the proposed limit at 71.878827. Use the synthetic annual offer of 6,500 EUR for the full study.
2. Enter 2033–2038, 6,000 EUR per covered year and 42,000 EUR prepaid. Keep the dated source. After the four-option comparison select **Compare fixed plans**. You can skip the [start-year comparison](PR43F_TIMING.md).
3. Read the two cheapest costs, then open the ledger. It counts 26 feasible plans, two with existing capacity, four with a full reservation and twenty with a six-year reservation. The ten rows group dates for the same contract type, share and tariff.

| Fixed choice | Extra cost at base price | Extra cost at stress price | Largest extra cost |
| --- | ---: | ---: | ---: |
| Existing capacity, 0% share, either tariff | €969.79 | €0.00 | €969.79 |
| Full annual contract, 25% share, split tariff | €0.00 | €179,622.90 | €179,622.90 |
| Six annual payments starting in 2035, 0% share, either tariff | €26,024.49 | €25,054.71 | €26,024.49 |

The cheapest costs are €4,515,400.10 at the base price and €4,516,369.89 under stress. The full annual plan wins on base cost alone. Keeping existing capacity limits the larger shortfall to €969.79. Both tariffs tie at zero deliveries. If a reservation is required, the best available reserved plan starts in 2035. Selecting the entire decade as the duration changes the base benchmark to €4,507,208.82 and the smallest maximum extra cost to €9,161.06.

## Read the comparison

- Each plan keeps its share, tariff, contract and dates in both price cases. Each case has its own benchmark across *all* feasible plans. Subtract that benchmark from each plan's discounted cost in that case, then take the larger difference. The global minimum and the two group minima all use those same benchmarks.
- Each permitted start must meet every annual limit. Capacity cannot move between years. Existing capacity still incurs the applicable delivery tariff. Annual fees fall at the end of each covered year, even when unused. Prepayment falls at time zero. The quote must remain available across dates.
- For a fixed share, tariff and contract type, the fee affects both cases equally. Only starts with the least discounted fee can win in that group. The ledger counts every eligible start and lists all cheapest dates. Later annual payments can cost less at positive rates. Prepayment or a zero discount rate can leave several dates tied. The engine compares exact amounts before rounding.
- A missing group has no score. If nothing fits, there is no benchmark or winner. No probabilities, supplier acceptance or external scientific validation are assumed. These prices and limits are teaching inputs.
- The private JSON includes settings, quotes and results. Reopen it on the matching study and offer to restore inputs only. Review and recalculate before relying on any result. Edits invalidate the comparison and the project stays unchanged.

## Recheck locally

Use the solver environment and the built buyer modules. Give the browser an unused output directory.

```sh
python -B tools/science/studio/regret_audit.py --out regret-audit.json
node tools/science/studio/verify_outlet_needs.mjs "$SOLVER_PYTHON" regret-browser "$MODULES" --regret
```
