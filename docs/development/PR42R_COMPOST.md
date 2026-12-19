# Follow a receiver through composting

PR42R extends the [residual network](PR42Q_RESIDUALS.md) at one selected secondary receiver. Use the local Scientific Studio to open an approved network or preview the synthetic example. Confirm the receiver and source, then review conversion, area and air, storage and the optional buyer. A preview leaves the approved project intact. Approve to keep the change or cancel to discard it. Compare the no-buyer preview before committing. Undo and redo include the linked upstream inputs.

A change to the city or sorting line rebuilds the dependent accounts. Remove the compost layer before replacing its receiver or dropping the network. Keep the currency year consistent. Older documents remain usable. An OE-CITY/5 record keeps the conversion in current or recoverable history. The portable viewer shows the saved inputs. Use the local Studio for recalculation.

## Read the accounts

- The starting wet load is the accepted share at the receiver. Rejections already have a destination. The conversion consumes that share once. The residual report remains available as the delivery-only comparison.
- Enter a dry loss fraction of biodegradable dry matter. Subtract the loss from dry feed and divide retained dry mass by one minus the target moisture fraction. The difference in water inventory is removal or a required addition. Feed plus addition equals gross wet output plus dry loss plus removal. Split the gross output into screen rejects and product. Conditioning water and site leachate have separate boundaries.
- Area uses uniform incoming tonnes per open day, bulk density and residence times. Apply volume reduction to curing. Round each phase up to complete windrows, then allow for aisles, both ends and support space. Use the shared core models in `packages/core/src/compostFacility.ts`, `windrowGeometry.ts` and `compostAeration.ts`.
- Oxidize the accepted C, H, O and N in proportion to total dry loss divided by feed dry mass. Check the equivalent reaction separately, including oxygen and signed reaction water. Only the represented elements participate. The proxy gases and reaction water do not enter the wet inventory a second time. Check hourly air against fan capacity. Charge blower electricity against the receiver's existing kWh allowance once.
- Opening stock starts at zero. Add production and allow collection up to the annual limit only when the declared quality condition holds within the inclusive buyer window. Store the remainder up to capacity. Opening plus product equals sold plus closing plus overflow. Keep the final stock visible and unpriced. Uncollected stock never earns revenue.
- Send screening rejects and overflow to common disposal or leave them explicitly unresolved. Recompute transport, disposal, remaining airspace and reserve. Keep the original treatment costs and add purchased conditioning water, return transport and disposal. Subtract only pickup revenue. Ineligible or unavailable totals stay blank. A reserve warning and physical exhaustion are separate events.

## Check the synthetic case by hand

In 2031 the receiver takes 4,500 wet tonnes including 2,250 dry tonnes. A 40% loss on 1,687.5 biodegradable dry tonnes leaves 1,575 dry tonnes. At 40% moisture, gross output is 2,625 tonnes. Water removal is 1,200 tonnes. Screening removes 262.5 tonnes, leaving 2,362.5 tonnes of product. Three active rows and one curing row require 2,100 m². The separate elemental proxy consumes about 839.565 tonnes of oxygen for 621 tonnes of represented oxidized material. The air estimate is 1,679 m³/h and blower use is about 2,418 kWh within the existing 90,000 kWh allowance.

At 2,200 tonnes of pickup, 100 tonnes remain and 62.5 tonnes overflow. Together with screening, 325 tonnes return to disposal. The delivery baseline is EUR 1,027,175. Add EUR 7,150 and subtract EUR 44,000 to obtain EUR 990,325. Removing the buyer gives EUR 1,082,725. In 2032 the full opening store raises returns to 425 tonnes. The reserve becomes insufficient in 2044 and physical space runs out in 2046. Review the flagged annual rows before interpreting any savings.

## Size one constraint at a time

In the offline report, compare storage at fixed pickup with pickup at fixed storage. For storage, carry all unsold product forward without spilling and take the peak closing quantity. For pickup, examine every contiguous interval. Subtract storage from interval production and divide the positive surplus by the number of eligible years in that interval. Take the maximum bound. A positive surplus with no eligible year makes pickup alone insufficient. This follows by expanding the annual nonnegative backlog recurrence. Round requirements up to kilograms. In the example the two alternatives are 3,250 tonnes of storage at current pickup or 2,357.5 tonnes of annual pickup with the current store. Both cover 2031 through 2050. Neither resolves other site constraints.

## Reproduce the evidence

Download the approved card, process and market CSVs and offline report. The report includes the routing and sorting tables, residual accounts, optional site water, both new tables, recovery card, printable HTML and a hash manifest. Reopen the card in the Studio. The Python Decimal replay starts from the inputs and checks every year independently of the JavaScript results. Use `python -B -m unittest test_plant test_plant_report` in `tools/science/studio` for the focused suite and the repository unified gate for integration and actual browser downloads.

The annual model assumes collection at the site, uniform operating days, no degradation of stored product and no price escalation. Timing within the year, capital cost, storage construction, measured emissions, validated product quality and permit compliance remain outside scope. Buyer eligibility is a scenario input. Capacity warnings leave conditional flows visible. The example provides no external scientific acceptance or field calibration.
