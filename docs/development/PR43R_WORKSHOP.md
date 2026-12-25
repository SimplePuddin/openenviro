# A compost contract in the classroom

From the local Scientific Studio, open the city desk and choose **Download the compost workshop**. Open the HTML in a browser. The file contains the exercises in English, Turkish and German and works with the network disconnected. For the current project workflow, use the [city and buyer comparison](PR42S_WORKSPACE.md) instead. The workshop uses an isolated synthetic teaching desk with no reference to your projects.

## Start with a prediction

1. Choose a contract. For the first operating year of the contract, estimate what returns to the common site when sales stop. Include the screen rejects. Enter wet tonnes, without grouping separators.
2. Identify lost revenue, additional transport and disposal. Calculate the change in net cost in constant 2031 EUR. An amount in thousands needs conversion. The source panel lists the terms and price basis.
3. Find the first year with an unavailable difference. Compare the design reserve with physical volume. Locate the first warning and the first year without enough space.
4. Select a ledger year. Review withdrawal for the whole contract. Cancel it or approve it in the exercise, inspect the comparison and undo. Changing the case, language, task, question or year invalidates an outstanding proposal. The year controls the ledger. The question retains its specified year.
5. Save answers before closing. Open the downloaded JSON in the same edition. Check how many answers will be replaced before approving. Regrading uses the built-in examples. Changing controls while a read is pending discards the late result.

The local assistant offers fixed questions with numbers from the selected case and year. It cannot edit the city, call external services or supply field validation. There is no language model or API key. All calculations come from the existing TypeScript model and independent Python replay. The standalone page contains the numerical rows, source identifier and edition fingerprint. It is for practice. Anyone with the file can inspect the solutions.

## Independent check

The synthetic [plant](../../tools/science/studio/plant_example.mjs) runs for 2031–2050. Each case starts with no stock. A second contract changes the storage bound. A third delays pickup, so stock from the previous year can be sold. The no-buyer scenario removes pickup for the full horizon. The table gives the first contract year for each exercise.

| Storage (t) | Pickup ceiling (t/y) | EUR/t | Period | No-buyer return (t) | Additional cost (EUR) |
| ---: | ---: | ---: | --- | ---: | ---: |
| 100 | 2,200 | 20 | 2031–2050 | 2,525 | 92,400 |
| 400 | 2,200 | 15 | 2031–2050 | 2,225 | 76,175 |
| 350 | 3,000 | 31 | 2033–2042 | 2,625 | 136,062.50 |

The [rational reference](../../tools/science/studio/workshop_gate.py) starts with 4,500 t of wet feed and a dry fraction of 0.5. Of the dry mass, 75% is biodegradable and 40% of that portion is lost. The final dry fraction is 0.6. Gross output is 2,625 t. Screening separates 262.5 t from 2,362.5 t of product. The reference subtracts all pickups and the closing stock from cumulative gross output and differences successive totals. This counts screen rejects once.

Each tonne returned adds a 20 km haul at 0.10 EUR per tonne-kilometre and 20 EUR disposal. The unchanged cost before returns and sales is 1,027,175 EUR, obtained from the published [first year](PR42S_WORKSPACE.md) by reversing the 44,000 EUR revenue and the charge on 325 t. Compare full net costs by subtraction in the reference and changed components in the production calculation. The absolute cost intercept is shared evidence. This check isolates the effect of contract terms.

Add 23,240 t of other inflows per year. Each tonne uses 1.375 m³ of 500,000 m³. Reserve requires 110% of used space. In the first case the no-buyer reserve first falls short in 2043. Physical space falls short in 2045. From that year a complete difference is unavailable. Keep blocked entries missing. Compare all 60 pairs and both material ledgers exactly, including stock carryover, expired pickup, each component and missing amounts. The retained rational fractions are represented exactly in these examples.

## Private progress and verification

Progress format `oe-compost-progress/1` keeps the first and five most recent attempts per exercise. A check mark means a retained attempt is correct. A progress export contains the edition, case, task, numerical answer, unit or reason and a SHA-256 checksum. No names, free text, contract changes, project identifiers or scores travel with it. The reader accepts only the canonical bounded representation up to 8 KiB. The checksum detects changes and cannot establish authorship or academic integrity. Keep answers private. There is no shared gradebook or automatic browser storage.

Use `python -B tools/science/studio/workshop_gate.py <new-private-folder>` in the prepared solver environment. The unified gate repeats verification from the raw files, including three completed downloads. The browser uses real keyboard activation, verifies 48 combinations of view, language, width and color scheme and exercises damaged files, delayed reads and explicit replacement. See [Windows file evidence](windows-browser-downloads.md).

PR43Q's initial Linux and Windows verification jobs stopped inside V8 during different parity batches. Each passed on a retry with the same commit. On Node 24 the two short-lived TypeScript parity processes now retain WebAssembly code until exit. The cause has not been established conclusively. Keep both batches, all fixtures, native and installed tests, subprocess limits and failure reporting. Ordinary CLI and MCP invocations retain their original runtime options.

These are automated checks on synthetic cases. The [consent-based pilot](APEX_V2.md#pilot-protocol), independent accessibility assessment, matched external scientific comparisons, rights review and certification remain open. Use the original unassisted pilot task separately from this guided exercise. No participant outcomes have been submitted. Delivery 12 retains migration, recovery and release rehearsal.
