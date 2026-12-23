# Check a saved annual ledger

Use the original JSON from [a private decision brief](PR43H_BRIEF.md) in the local Scientific Studio. The check compares the file with a fresh calculation on the approved project. It leaves the project, form, export consent and selected export plan unchanged.

## Verify a decision

1. Open the same city recovery file, approve the project and reproduce the investment inputs, focus share, receiving outlet, freight tariff, ranges, proposed capacity and annual offer. A new teaching city has a different ID.
2. Enter the same period quote. To recover the six period fields from the JSON instead, use **Reopen contract inputs** and review them first. That action ignores saved results. It cannot establish that the file is correct.
3. Choose **Compare four options**, then **Compare fixed plans**. Under **Check a saved ledger**, choose the original annual JSON. Selecting it alone starts no calculation.
4. Optionally paste the SHA-256 shown at the end of the matching HTML or printout. Choose **Recalculate and check**. The file goes only to this local Studio. You do not need to select an export plan or grant permission to prepare files.
5. Read the contract, share, tariff, start, checked and reserved years and both discounted costs. With no printed digest, compare the displayed digest yourself if you need to identify a particular copy. **Clear file** removes the selection, digest and result.

The teaching example uses a full annual reservation, 25% digestion and separate gate and haulage rates. For 2031–2040 the check covers ten years, with ten years reserved. Discounted costs are EUR 4,515,400.10 and EUR 4,695,992.78. The six-year alternative leaves four years outside that alternative's coverage. Selecting an alternative does not imply it has the smallest worst-case extra cost.

## If a check fails

| Message | What to check |
| --- | --- |
| Different project or offer | Use the original city version and the exact declared inputs, including source text, dates and decimal precision. |
| Plan or start | Verify the contract, fixed share and tariff. A shorter contract needs an eligible tied start. |
| Annual difference | Inspect the first reported year in the original file. Its quantities, capacity, fee, discount, net costs or order differ. |
| Plan, totals or summary | Recheck the two prices and compare the unedited export. Never adjust a payment to make the result pass. |
| File or digest | Select the original JSON up to 1 MiB. Editing whitespace or resaving a number can change its bytes. Check the digest on the matching printout. |

The local host uses the comparison inputs and the approved city's current revision, basis and recovery identity. Only the proposed choice and valid language come from the file. It recomputes both markets and all eligible alternatives, then compares every ordered record, tied date, winner, ranking, total and the exact issued bytes. It never treats a supplied checksum alone as evidence of correctness. A different internally valid plan can pass for the same inputs. The printed digest distinguishes a specific copy. Neither check authenticates a supplier, proves authorship or establishes scientific acceptance.

## Reproducible checks

The [brief audit and Chromium commands](PR43H_BRIEF.md#reproduce-the-checks) now include reopening. They verify independent cash flow examples, invalid requests, single-file selection, malformed and changed data, keyboard operation, delayed responses, private outputs and unchanged city bytes. Use new evidence directories. Keep real projects and quotations outside public source and test artifacts.
