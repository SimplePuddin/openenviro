# Sorting one city stream · PR42P

## Working with a revision

In the local Scientific Studio, open or create a city, assign three to six gates and mark at least one for sorting. Approve the route, then open the sorting line. Use your own declared inputs with a source or explicitly choose the synthetic example. Enter two to eight components. Specify wet feed shares, moisture, the fraction of each wet component picked into the lot and separate dry analyses. Choose a target, minimum wet purity, annual receiver limit and destination for each residual stream. Review the previous and proposed outputs before saving. Changing a gate to a non-sorting operation requires first removing or moving the linked line.

The model replaces one fixed-yield gate in an alternative network. Keep the fixed-yield comparison, two-site study and routed alternative separate. The original generated wet stream enters each case once. Each year is independent. Stock, recirculation, energy, reactions, sales, avoided burdens and optimization are outside this boundary. A receiver indicates possible physical acceptance. It establishes no actual purchase or compliance.

## Model and checks

The city kernel supplies daily generation and the year length. The existing material characterization and MRF kernels in packages/core/src/materialCharacterization.ts and mrf.ts handle the selected share and proportional mechanical sorting. The adapter city-sorter-v1 binds the MRF fingerprint to the current revision. No public core or SDK algorithm changes. All split fractions and rates are declared or explicitly synthetic. Wet shares sum to 100%. Dry C, H, O, N, S and P sum to at most 100%. Preserve the unidentified remainder. Biodegradable and remaining dry matter form a parallel partition of the same dry mass. Never add them to the elements.

Annual processed mass is the lesser of wet input and tonnes per hour times operating days, hours per day and availability. Excess input bypasses the line proportionally. Picks apply to processed components. Wet purity divides the target portion of the lot by the whole lot. Target capture divides its picked mass by the original target feed, before receiver limits. An empty denominator gives no ratio. Compare purity with integer cross products. Apply the inherited eight-epsilon capacity equality guard before rounding. A failed specification rejects the full lot. Otherwise remove only the proportional surplus above the annual acceptance limit.

Charge inbound kilometres and gate fees on requested intake, including bypass. Charge each assigned residual once for onward transport and shared disposal. Charge accepted mass for its separate receiver haul and gate fee. Prices use the route's EUR price year. Withhold totals on zero generation, a gate or common overload or an unassigned positive mass. Keep the known disposal load visible even when another outlet is missing.

## Worked synthetic case

At 100 t/day for 365 days, gate A gets 50% or 18,250 t. Four t/h for ten hours per day processes 14,600 t, leaving 3,650 t of bypass. The 60/40 wet mixture and 80/10 picks produce 7,008 t of target plus 584 t of other material. Purity is 12/13. Capture is 64%. At 90% minimum purity and 6,570 t of receiver capacity, surplus is 1,022 t. With 7,008 t of rejects the three residuals total 11,680 t. This closes the selected gate. Water is 5,840 t and dry mass 12,410 t including 5,146.5 t of carbon. The network closes at 6,570 + 2,190 + 27,740 = 36,500 t. Disposal has 1,460 t left. Annual cost in the fixture is 365 × (1,000 + 170 + 38 + 76 × 20 + 18 × 6.5) = EUR 1,038,425. The fixed-yield comparison costs EUR 980,755.

## Recovery and review

OE-CITY/3 includes line settings whenever any saved revision, undo state or redo state needs them. Files without a line keep the earlier version rules. Recalculate restored assumptions. The hosted viewer compares selected inputs only. Each annual and balance CSV row references a revision, price year and the exact recovery file SHA-256. Part numbers follow the saved component order and avoid interpreting user names as spreadsheet formulas. A separate Python calculation uses 60-digit Decimal arithmetic from project inputs and verifies both exports before transfer. The existing routing CSV describes only the fixed-yield calculation.

This is a Package 03 contribution to A01, A03 and A09. Synthetic examples and automated replay do not establish calibration or external acceptance. The LandGEM reference discrepancy remains open. Further work must preserve stream identity when residuals enter treatment, storage or landfill and must declare any transformation, energy and timing assumptions.
