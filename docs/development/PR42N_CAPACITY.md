# Compare city demand and facility capacity

## One revision for two linked decisions

1. Open or recover a project in the local Scientific Studio. Choose **Edit city and facilities**. In Turkish the action is **Şehir ve tesisleri düzenle**.
2. Check population, kg/person/day, both annual growth rates, design year and operating days. Supply the reason for a city change.
3. Enter capacities in wet tonnes/day, capital in EUR, annual fixed costs, variable costs in EUR/t and distances in km for direct disposal and sorting. Enter the freight rate, product yield, unit sale price, capital ceiling, total landfill limit, cost horizon and real discount rate. Cite the facility source. Each zero must be explicit. A blank profile carries no suggested values. The optional teaching profile retains its synthetic label after edits.
4. Review the changes together. Inspect rejected splits and the first year with a capacity deficit. Approval creates a single revision. Undo and redo recalculate from the matching inputs. A change to the underlying revision invalidates a pending review. In-memory drafts are specific to the current revision and are lost on reload.
5. Keep the approved city archive, facility profile and recovery file. Download the allocation and capacity CSVs for a separate audit. The hosted and downloaded **Project files** page compares all 17 raw facility inputs and source against a selected revision, including missing facility states. Calculations require the local workspace. Keep files private.

## Reading the results

The existing grid uses **all generated wet waste** on the design day. City recycling and compost shares describe a separate balance. Applying them again would change the feed boundary. Each of 20 equal lots goes to direct landfill or sorting. The 21 combinations include both endpoints. The solver reports the first blocking condition or a feasible cost. Rejected rows have empty cost cells. With no feasible option there is no selected split or annual projection.

Cost is in design-year EUR. The present cost accounts for activated capital, annual fixed and variable costs, inbound freight and product sales at the stated price and yield. Flows repeat over the stated cost period. This is a fixed-price screen. Use the investment review for capped sales, price scenarios and lifecycle cash flows. The comparison suppresses cost differences across incompatible price years, horizons or discount rates.

The annual view keeps the selected fractions fixed across city forecast years. Direct load plus sorting residue uses the combined landfill limit. Each margin is its limit less requested tonnes per day. A negative margin gives the shortfall. Overloaded rows retain all demand. They neither redesign facilities nor estimate a new cash flow. Check out-of-range years separately. A feasible design day alone cannot guarantee sufficient capacity over the forecast.

Both CSVs include the city revision, design year, cost horizon, discount percentage and SHA-256 digests of the companion archive and profile. The digests bind the bytes without authenticating the source. A recovery file carries project inputs and history. Reopen and recalculate before relying on a result.

## Regression example

A synthetic case with 13.125 t/day in 2031 has six feasible splits. The minimum uses seven direct lots and thirteen sorting lots. Sorting yield is 50%. Landfill demand starts at 8.859375 t/day. At 5% growth the following year it reaches 9.30234375 t/day against 9 t/day available. The first gap is 0.30234375 t/day. The independent verifier replays the downloaded archive and facility profile and checks every design split and all twenty annual rows. This fixture supplies no field validation or waste acceptance approval.

## Windows verification

One fresh Chromium profile is allowed if the Scientific Studio process never advertises its DevTools port on Windows and the launcher records that it stopped the child. This is restricted to the single pre-session WebSocket port timeout. Retain the original startup JSON and stderr in the evidence directory. A second startup failure, an unexpected exit or any failed test stops the gate. All existing native and hosted tests still apply.
