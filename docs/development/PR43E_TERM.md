# Which years need extra outlet capacity?

A shorter reservation can cost less and still leave the proposed plan infeasible. Use the local Scientific Studio to compare the current arrangement, a full annual reservation, an annual fee for selected years and one upfront price for those same years. Each alternative uses the best eligible plan under that contract. Read the base and lower electricity prices separately.

## Reproduce a decision

1. Follow the [annual reservation example](PR43D_RESERVATION.md) through the 6,500.00 EUR/year offer dated 2031-02-28. Use the teaching city for 2031–2040 with a 5% real discount rate.
2. In the next panel, enter 2033 through 2038, an annual fee of 6000.00, an upfront quote of 42000.00, the date 2031-03-01 and a synthetic source. Confirm the comparison.
3. Read the capacity row for 25% digestion. It needs 71.878826 wet tonnes of cake per year at the second outlet. Capacity is 71.878827 during coverage and 50 outside it. The plan therefore lacks about 21.88 wet tonnes in each of 2031, 2032, 2039 and 2040. The original limit applies on both sides of the contract.
4. Extend the period to 2031–2040, keeping the quotes fixed. Recalculate. Raise only the upfront price to 50000.00 and recalculate again.

| Synthetic offer | Cheapest at base power price | Present cost in real 2031 EUR | Cheapest at lower export price |
| --- | --- | ---: | --- |
| 2033–2038, 42,000 upfront | Full annual, 25% | 4,515,400.10 | Current, 0% |
| 2031–2040, 42,000 upfront | Upfront, 25% | 4,507,208.82 | Current, 0% |
| 2031–2040, 50,000 upfront | Selected annual, 25% | 4,511,539.23 | Current, 0% |

The current plan costs 4,516,369.89 EUR in both cases. Extending coverage in the second row saves 9,161.06 EUR against that plan. A supplier would need to confirm any revised dates and prices. These figures are teaching inputs.

## Reconcile the ledger

- Keep one digestion share for the whole study. Each of the five shares must satisfy all annual capacities and all other investment constraints. A gap in any year excludes the plan. Unused capacity cannot move between years. An empty list of winners means no plan qualifies.
- Count both endpoints. For each covered year, include the year-end fee even if the outlet is idle. With first study year numbered 1, the factor for year t is 1/(1+r)^t. Let A be the sum of those factors over covered years. For 2033–2038, 6000 × A is 27,622.81 EUR. The equivalent annual fee for the prepaid quote is 42000 / A, or 9,122.89 EUR.
- Pay the upfront amount once at valuation time, even when coverage starts later. The quote date records provenance. It does not shift payments. Each reservation fee adds to the variable tariff and stays outside the equipment capital limit. No escalation, refunds, borrowing or renewal is assumed.
- Compare both delivered and itemised tariffs using unrounded costs. Within one contract, a tie favours the smaller digestion share, then delivery. Across contracts all cheapest options remain visible.
- Use the cheaper feasible current or full annual option as the reference. Subtract the best feasible variable plan cost for the selected period to obtain the upfront ceiling. Divide by A for the annual ceiling. Round each ceiling down to cents. A missing limit means the comparison is unavailable or even free coverage cannot match the reference. For the full example at the base price the ceilings are 50,191.27 upfront and 6,500.00 per year.

## Reopen and verify

Save the offer locally. It can contain project data and named sources. On the identical approved study and full annual offer, importing the file restores only the term inputs. Confirm again to recalculate. Edits invalidate old results. The comparison never writes to the approved city.

Use the [annual study checks](PR43D_RESERVATION.md) first. Run the additional audit and real browser check in fresh evidence directories with the same solver and local modules.

```sh
python -B tools/science/studio/term_audit.py --out term-audit.json
node tools/science/studio/verify_outlet_needs.mjs "$SOLVER_PYTHON" term-browser "$MODULES" --term
```

This comparison screens a user-selected period. It does not optimise dates or predict market probabilities. Engineering and commercial review remain open.
