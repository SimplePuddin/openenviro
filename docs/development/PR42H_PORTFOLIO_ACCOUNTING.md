# PR42H — declared gross cost and climate portfolio screening

## Scope

Compare one to five distinct physical portfolio queries using the same issued
residual inventory, plan and shared receiving capacities. A recurring technology
retains its material, design, operating capacity and process provenance. Changing
allocation fractions or declared outlet fates yields a different submitted
alternative. The existing physical evaluator recomputes every alternative; no
continuous flow search, automatic routing or change to the live project is made.

## Accounting boundary and units

Explicit common factors per technology: initial capital (EUR and embodied kg
CO2e), annual fixed cost (EUR/year), throughput cost (EUR/wet tonne), other
process climate factor (kg CO2e/wet tonne), and inbound loaded distance (km).
Explicit factors per shared receiving group: receiving fee (EUR/tonne), climate
factor (kg CO2e/tonne) and loaded distance (km). Both a source note and a site /
boundary note are required, with the issued constant real EUR price year. An
explicit zero is allowed, but a missing value is not zero. The issued freight
price and climate factor per loaded tonne-km and real discount rate are reused.
The user must declare comparable greenhouse-gas factors using a consistent
assessment basis and include all non-transport process inputs, operations and
releases except modeled fossil WtE CO2, which is included separately. Receiving
factors must cover the declared receiving boundary; no double counting between
process, receiving, freight and initial capital is intended.

For each year, loaded tonne-km is the sum of processed wet tonnes times inbound
km and assigned outlet tonnes times receiving km. Annual gross operating cost
is fixed plus throughput, receiving and freight costs. Annual declared climate
impact adds other process, modeled fossil WtE CO2, receiving and freight
impacts. Initial capital is at time zero, operating costs are discounted at
end-of-year, climate quantities are undiscounted. No revenues, salvage,
replacements, avoided impacts or baseline credits are inferred. Missing fates
remain visible as unassigned tonnes and only known subtotals are reported; such
alternatives cannot rank. Declared receiving group capacity is not a permit,
verified site acceptance or complete classification of downstream products.

The user may minimize gross present cost or declared climate impact subject to
optional gross cost/climate maxima and processed mass minimum. Only eligible
submitted alternatives participate. Ties use the other objective then submission
order. The two-objective nondominated set is shown, not an unconstrained optimum.

## Evidence and compatibility

Strict source identity, record checksum, input-only restore with fresh consent,
physical replay, accounting resource bounds and independent annual/aggregate
fixture arithmetic are required. The three-alternative teaching fixture contains
one incomplete option and two eligible options with a real cost/climate tradeoff.
Synthetic factors are explicitly labeled; no market or external scientific
validation is asserted. Retain all previous gates, add nine exact Python cases,
seven real browser tasks, nine locale/viewport observations, two screenshots and
an independent actual downloaded accounting-record verification. The accepted
main PWA production bytes remain frozen. Browser execution is mandatory on the
native and CI runners; local preparation is not deployment acceptance.
