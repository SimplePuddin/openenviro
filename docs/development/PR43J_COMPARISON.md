# Compare two costs and review methane generation

This candidate is [delivery 3 of 12](DELIVERY_12.md) on the accepted PR43I source. Both operations run in the local Scientific Studio. They leave the public web application, project, offer, optimizer and export consent unchanged.

## Locate a cost difference

1. Open the approved municipal study and repeat the same outlet, offer, term and price comparison used for the two original ledgers. In **Check a saved ledger**, verify the first JSON and optionally its printed SHA-256.
2. Choose **Use as plan A**. The first verified ledger stays in the open panel. Select the second JSON and separately request its verification. Each request uses the original file bytes, the current study and a fresh host recalculation. A different context, altered byte representation or wrong digest fails. A repeated choice cannot be B.
3. Read B minus A at the base and lower sales prices. Negative values mean B costs less. The nine annual columns separate generated, primary and secondary wet tonnes, delivery, annual fee, discounted fee and both discounted net costs. Add the capital and prepayment differences at year zero to the sum of each price's annual discounted differences. Delivery and annual fees are already included. The fee subtotal includes the prepayment.
4. Changing the second file or its printed digest discards the second result. Clear both plans to release A. A new study or new offer replaces the panel. Recalculating a ledger cannot authenticate the issuer or prove that a price is available.

The synthetic 2031–2040 example compares a full-term 25% split tariff to a prepaid 0% split tariff starting in 2033. B pays €42,000 upfront. The cost differences are +€42,969.79 and −€137,622.90. The conclusion changes with the selling price. Selection and ranking remain under the original decision rule.

## Review generated methane

Open **LandGEM · Compare methane generation**. Choose the EPA example, the published Alpha Ridge series, a locally exported city methane JSON, or consecutive annual wet masses. A city record must pass the original numerical replay. Specify missing years explicitly as zero. Input stops after 80 entries and the output horizon is bounded to 140 years after opening. Decimal comma is supported. Edit an input to invalidate the prior result and both downloads. The JSON includes the assumptions and annual results. The CSV contains numeric annual rows. Treat personal exports as private.

See [reference evidence](../models/landgem-evidence.md) for source data, units and limitations. The comparison only covers generated methane. Do not apply the difference as a project correction factor.

## Repeat the checks

Use the project Python environment and the existing solver and browser prerequisites. Use fresh output paths. Run the prior city methane browser gate before supplying its original 2031 file.

```sh
python -B tools/science/methane_comparison_audit.py --out methane-comparison.json
python -B tools/science/studio/alpha_ridge_audit.py --studio tools/science/studio --out annual-reference.json
node tools/science/studio/verify_methane_comparison.mjs "$SOLVER_PYTHON" fresh-browser methane-browser/first/methane-2031.json
python -B tools/science/studio/brief_audit.py --out brief-audit.json
node tools/science/studio/verify_outlet_needs.mjs "$SOLVER_PYTHON" fresh-brief-browser "$BUYER_MODULES" --brief
```

Retain the per-click download receipts and file read probes. Keep every prior branch, native, Pages and backup gate.
