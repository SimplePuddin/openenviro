# When the first digestate receiver is full

Use **Compare investments → Compare a second digestate outlet** in the local Scientific Studio. Start with an approved city that has a compost receiver. Calculate a study, select a digestion share, then open the comparison below the assistant. The city, draft settings, municipal export and public app remain unchanged.

## Try a constrained case

1. In the teaching city, load the example investment settings and set the cake receiver to 400 wet t/year. Keep ten years, 5% real discount and the existing 5 EUR/wet t digestate rate. Calculate and select 25% digestion.
2. Choose dewatered cake. Enter an illustrative second facility, treatment and source such as “Example B”, “Enclosed composting” and “Teaching assumption, 2031”. Enter an additional 100 wet t/year and **15 EUR/wet t including transport**. Select **Compare five plans**.
3. In 2031 the stream contains 471.878826 wet t. The first facility takes 400 t and the second takes 71.878826 t. The new fee is 1,078.18 EUR, replacing 359.39 EUR of the original fee. The annual difference is 718.79 EUR. Its present value over ten equal years is 5,550.29 EUR. The lowest base cost moves from 0% to 25% digestion. The lower export price and worst regret still favor 0%.
4. Cut the extra capacity to 50 t/year. The 21.878826 t annual gap excludes that plan. A conditional quantity does not establish a feasible route. Open the annual table to see each year. Try the liquid stream with its own limit, destination and price in a separate comparison.

## Boundaries and replay

The investment solver rebuilds the five alternatives from the current project revision. Each alternative uses the same annual offer separately. For mass M and primary limit L, the primary amount is min(M, L). The additional facility accepts at most its annual capacity from the remainder. There is no carryover. Any uncovered mass or other active constraint excludes the plan. The initial capital budget still applies. An excluded plan has no ranked cost.

For each year i starting at 1, add transferred wet tonnes times (new all-in price minus original rate) divided by (1 + real discount rate)^i to both present costs. All prices use real EUR of the first year. The same exported electricity stress applies. Recompute worst regret using only eligible alternatives and resolve exact ties in favor of the lower share. Zero is explicit. Blank rates, missing destinations and missing sources block comparison.

The declared treatment is a destination description. Receiving permits, available capacity, transport performance, downstream yields, emissions, additional investments and treatment credits require separate evidence. These scenarios do not establish external scientific acceptance.

**Save comparison** creates a private JSON record with project identifiers, assumptions, source, annual rows and results. **Reopen inputs** requires the same city copy, settings and selected share. Inspect all fields and compare again. Saved totals and rankings are ignored. Save before changing language, study or share. These actions clear the comparison.

## Verification

The independent audit in [secondary_outlet_audit.py](../../tools/science/studio/secondary_outlet_audit.py) checks teaching-city mass and cash flows, growth, binding constraints, replacement rates and invalid requests. The [browser check](../../tools/science/studio/verify_secondary_outlet.mjs) exercises the local module, keyboard, three languages, downloaded data, changed results, late replies and project identity. The standalone module uses the existing literal compactor after bundling. The limits remain 300,000 bytes each for its JavaScript and CSS.
