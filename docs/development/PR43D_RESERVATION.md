# What is extra outlet capacity worth?

Use this comparison when a second facility asks for a fixed annual fee to reserve more capacity. A charge per wet tonne still applies to material sent there. The comparison answers two questions for each electricity scenario. Does the best plan with the offer cost less than the best plan available today? At what annual fee would those two plans cost the same?

## Try the example in the local Scientific Studio

1. Approve the teaching city, open the investment study and load the teaching inputs. Set the primary cake limit to 400 wet t/year, calculate and select the 25% digestion share.
2. Use the [second outlet](PR42Z_OUTLET.md) with a 50 wet t/year cake limit and delivery at 15 €/wet t. For the [separate quote](PR43A_QUOTES.md), enter a gate fee of 9 €/wet t, 30 loaded km and 0.10 €/wet t·km. Provide the destination, treatment and sources.
3. Calculate [ranges](PR43B_RANGES.md) for prices of 12.50 to 120 €/wet t and distances of 10 to 1,000 km. Review [annual capacity](PR43C_NEEDS.md) and use the minimum total for 25%, 71.878827 wet t/year. Enter its source and compare. A strictly higher total opens the reservation form.
4. Enter **6,500.00** without a thousands separator, the date 2031-02-28 and a synthetic offer source. Compare costs. Expand the individual tariff and annual payment rows.

| Synthetic example in real 2031 EUR | Base electricity price | Lower export price |
| --- | ---: | ---: |
| Best current share | 0% | 0% |
| Best share with the reservation | 25% | 0% |
| Current present cost | 4,516,369.89 | 4,516,369.89 |
| Present cost including reservation | 4,515,400.10 | 4,566,561.17 |
| Present saving | 969.79 | −50,191.28 |
| Highest non-loss fee in whole cents per year | 6,625.59 | 0.00 |

At the base price the separate tariff costs 12 €/wet t. Restricting both alternatives to delivery at 15 €/wet t lowers the annual limit to 6,409.95 €. The same 6,500 € offer would then cost more than keeping the original limit. Try 6,625.59 € and 6,625.60 € with both tariffs available to see the switch.

## How the comparison works

The [calculation](../../tools/science/studio/reservation.py) replays both capacity studies for the same city, stream, receiver, prices and horizon. It checks all five shares. The selected share identifies the study and does not constrain the cost minimum. An infeasible plan cannot win. The two offer prices are alternatives. Each applies to actual secondary deliveries only. Price and distance ranges identify the source study. This calculation uses the quoted points.

For an annual fee F in real first-year euros, discount rate r as a fraction and N operating years, let A be the sum of (1 + r) to the power −t for t from 1 through N. At zero discount A equals N. The full fee is due at every year-end, even in a year without deliveries. The offer date records provenance. Payments follow the study years.

For each market and allowed set of tariffs, let C be the cheapest eligible current present cost and P the cheapest eligible proposed present cost before fees. Exact ties use the smaller share, then the delivered tariff.

- Present fee cost is F × A. Initial capital and its budget test stay unchanged.
- Present saving is C − P − F × A. A negative saving favors keeping the current limit.
- Break-even annual fee is (C − P) / A. The displayed cent limit rounds down. Decisions use unrounded fractions, including at equality.
- Without an eligible current plan there is no break-even benchmark. Without an eligible proposal there is no cost to rank. Zero is a valid explicit offer. A blank fee is missing.

## Reopen and verify

The private JSON includes the assumptions, offered amount, date, source, annual payments and decision. Reopen it on the same approved copy with matching study inputs, including the proposed capacity and its source. Only the three offer inputs return. Calculate again. Changing any input removes the previous result. No project edit, approval, reservation or network purchase takes place.

The [independent audit](../../tools/science/studio/reservation_audit.py) rebuilds annual cash flows from a receiver-unconstrained control and tests adjacent cent amounts. The [browser checks](../../tools/science/studio/verify_reservation.mjs) use the same verified downloads and input selection procedure as [capacity review](windows-browser-downloads.md). Run both commands from the checkout with the scientific environment, built module and fresh output paths.

```sh
python -B tools/science/studio/reservation_audit.py --out ../checks/reservation-audit.json
node tools/science/studio/verify_outlet_needs.mjs "$(command -v python)" ../checks/reservation-browser "$PWD/../checks/modules" --reservation
```

This screening assumes the same real payment throughout the study. It excludes provision costs, deposits, escalation, early termination, daily peaks, field acceptance, permits and the effects of downstream treatment. Electricity cases have no assigned probabilities. Independent scientific review remains open.
