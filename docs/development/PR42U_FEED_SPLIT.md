# How much material can a digester take from the compost line?

Open `OpenEnviro_Scientific_Studio.cmd` in the installation directory and leave the console open. Choose **Follow compost to a buyer**, approve the synthetic city and open **Compare compost and digestion**. An existing approved city with a compost receiver also works. If you start from the paired web tab, review the received city and attach a network before opening this study. The comparison runs in the local Studio's React extension. The public web shell keeps its existing offline assets.

Select **Load synthetic example**, review the ten settings and calculate. Check the first year, then move the year slider or use its arrow keys. Open the balances and all-years table for the details. A blank input blocks calculation. Editing any setting clears the previous result. A changed project revision requires a fresh comparison.

## Read the result

The teaching network generates 36,500 wet tonnes in 2031. Of 18,250 t routed to line A, the downstream receiver accepts 4,500 t after sorting, mix checks and its operating limit. The 50% example sends 2,250 t to each process. The receiving gate and the split share the same 300 operating days. The project has a separate 365-day generation calendar.

| Selected 2031 result | Original compost route | 50% study |
| --- | ---: | ---: |
| Compost product before sale, t | 2,362.50 | 1,181.25 |
| Sold, t | 2,200 | 1,181.25 |
| End stock, t | 100 | 0 |
| Common disposal including screen and overflow, t | 23,565 | 23,371.25 |
| Airspace remaining, m³ | 467,598.125 | 467,864.53125 |
| Compost blower electricity, kWh | 2,417.75 | 1,208.88 |

**Check the reactor first.** The 50% route requires 1,000 m³ of working volume. With 500 m³ entered, the displayed outputs depend on adding 500 m³. Try 1,000 m³, or reduce the share to 25%. The working volume check is separate from the 10 t/day acceptance limit. Both routes first exceed the landfill volume in 2046. In this example lower disposal delays the reserve breach by one year, from 2044 to 2045.

The synthetic digestion result is about 132,258 dry Nm³ of methane and 2,153.79 t of digestate. Combined electricity after digester auxiliaries and compost blowers is about 268,186 kWh. This subtotal excludes transport, sorting, treatment of side streams and grid constraints. No electricity, avoided emission, fertilizer or sales credit is booked. The downstream treatment of cake, liquor and separate ammonia and sulfide equivalents needs independent design.

## Boundary and checks

* The [receiver](PR42Q_RESIDUALS.md) admits the blend once. Requested digestion mass equals admitted wet mass times the share. Actual allocated mass is the smaller of this request and the stated wet daily capacity times operating days. Compost receives the whole remainder, including overflow from that daily limit. The same ratio splits water, dry matter, biodegradable material and individual elements.
* The [compost model](PR42R_COMPOST.md) recalculates conversion, water exchange, required pads, fans, buyer pickup, stock and overflow on the reduced feed. Stock carries between years of the same scenario. Screens and surplus enter only the configured return or unresolved route. The common landfill receives the revised mass once. Density, cover and reserve remain on the approved basis.
* The existing [anaerobic digestion model](../models/anaerobic-digestion.md) uses the Studio's explicit synthetic substrate. Volatile solids are 80% of dry material and half are eligible. The eligible substrate contains 49% C, 7% H, 40% O, 3.5% N and 0.5% S. The entire eligible inventory must fit the actual biodegradable and elemental pools before applying the conversion factor. The daily Python and TypeScript solutions must agree. The model reports dry gas at 0 °C and 101.325 kPa. Site kinetics, storage peaks, equilibrium and digestate quality require additional evidence.
* Captured methane goes to the combined heat and power unit or flare. Uncaptured methane and destruction slip enter emissions. Electricity and heat deduct the modeled loads. The declared cake and liquid receivers take at most their annual limits. Any unplaced quantity stays explicit. There is no automatic landfill diversion, sale or carryover of digestate.
* Reconcile generated waste plus opening compost stock and added process water with other recovered materials, closing stock, sales, common and unresolved flows, apparent compost losses and removed water, gas mass, separate equivalents and digestate. Digestate equals cake plus liquid. Gas and water subledgers describe the same flows and must never be added a second time. The comparison stops at the modeled gates. The separate thermal, landfill gas and water treatment studies retain their own boundaries.

## Save and reproduce

Save the base project as `OpenEnviro_Split.oecity` and download the comparison as `OpenEnviro_Feed_Split.json`. The first preserves the approved OE-CITY/5 inputs and history. The second carries the scenario settings, inputs' fingerprint, source labels, units, model, annual rows and residuals. Both may contain user-entered text. Review before sharing. Restore the city, open the same comparison, load the JSON and calculate again. Only settings from a matching input basis are offered for reuse. The result always comes from fresh calculations. The basis excludes the copy ID, title and revision. The active ID and revision are checked separately.

On Node 24 and Python 3.11–3.13, run these commands from a clean source tree. The browser command needs the paired production build, the generated module folder and the scientific solver environment.

```sh
python -B tools/science/studio/split_audit.py --out ../split-audit.json
node tools/science/studio/verify_split.mjs "$SOLVER_PYTHON" "$EVIDENCE/split-browser" "$MODULES"
```

The audit covers twelve reference comparisons plus a growth and closure calendar. An independent hand check uses 270 t of converted substrate. Solve carbon, hydrogen, oxygen, nitrogen and sulfur balances for CH₄ and CO₂ with the model's molar masses. Reaction water is 62.70042 t and dry CH₄ plus CO₂ is 319.77579 t by mass. Digestate plus those gases and 1.43595 t of separate equivalents closes against 2,250 t of feed and 225 t of added water. The audit also refuses stale identities, invalid settings and insufficient sulfur. Numerical and scripted UI tests leave human and external acceptance open.

Before promotion, retain the accepted revision and failed candidate. After promotion, recover the failed verification step for that commit. Reverting the comparison is a reviewed forward change to the local module, host, read-only adapter and checks together. The published SDK, approved projects and existing archive formats need no migration.
