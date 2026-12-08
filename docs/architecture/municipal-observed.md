# PR05B — Verified municipal workbook: Milton Keynes, 2024/25

The original Defra local-authority workbook supplies published annual tonnes for Milton Keynes Council. The application keeps household collection and all-local-authority management in separate scopes. Source verification establishes which values the publication contains; it does not establish field measurements, facility capacity or scientific acceptance of OpenEnviro's engineering models.

## Source, identity and reuse

- Publisher: Department for Environment, Food & Rural Affairs (Defra), WasteDataFlow.
- Authority: Milton Keynes Council, England; financial year 1 April 2024 to 31 March 2025.
- [Official results](https://www.gov.uk/government/statistics/local-authority-collected-waste-management-annual-results/local-authority-collected-waste-management-annual-results-202425), updated 31 March 2026; the publication describes 2024/25 results as final.
- [Original ODS](https://assets.publishing.service.gov.uk/media/69c68a6578ca1aa5a63609c3/LA_and_Regional_Spreadsheet_2024-25.ods), retrieved 8 December 2026. Exact byte copy: [versioned workbook](../../data/municipal/defra-la-regional-2024-25.ods).
- File length: 2,141,218 bytes. SHA-256: `81884b926434a1064f127b93aec466b9bb1017c892e5ddafb2f951dd8a36bf86`.
- [Canonical extraction and cell provenance](../../data/municipal/defra-milton-keynes-2024-25.json), [offline verification tool](../../tools/municipal/verify_defra_source.py) and [verification tests](../../tools/municipal/test_verify_defra_source.py).

Contains public sector information from Defra (WasteDataFlow), licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). The repository's MIT licence applies to the code; source data retains this OGL attribution. No official endorsement is implied.

The [methodological summary](https://www.gov.uk/government/statistics/local-authority-collected-waste-management-annual-results/local-authority-collected-waste-management-in-england-methodological-summary-202425) distinguishes primary weighbridge records from later treatment fractions that may be apportioned among authorities. The interface therefore calls these published reported tonnes, rather than claiming that every downstream quantity was directly measured. The source's own notes remain part of the extraction evidence.

## Household collection scope

`Table_1`, row 3582, describes household waste using the broader household definition associated with ex-NI192. It is distinct from the narrower harmonised waste-from-households indicator and from all local-authority waste.

| Published category | Tonnes | Original cell |
|---|---:|---|
| Household total | 116,098 | H3582 |
| Sent for recycling, composting or reuse | 73,375 | I3582 |
| Dry recycling and reuse, part of recycling | 35,515 | J3582 |
| Green/organic recycling, part of recycling | 37,860 | K3582 |
| Not sent for recycling | 42,723 | L3582 |
| Household landfill | Unknown | Not separately provided by these rows |

For this row, dry plus organic recycling equals the published recycling total, and recycling plus not-recycled equals household total. Subcategories are not additional terminal flows. These equalities do not establish a universal contract for every authority or year. Organic recycling is not finished compost or a compost-plant feed estimate.

## All-local-authority management scope

`Table_2`, row 1305, includes household and non-household waste within the local authority's remit. The accompanying collection total in `Table_1!G3582` happens to equal the managed total for this case; collection and management are still different source concepts.

| Published category | Tonnes | Original cell |
|---|---:|---|
| Landfilled | 488 | H1305 |
| Incineration with energy from waste | 42,563 | I1305 |
| Incineration without energy from waste | 12 | J1305 |
| Recycled or composted | 77,981 | K1305 |
| Other treatment/disposal and process loss | 1,497 | L1305 |
| Published managed total | 122,540 | M1305 |
| Input to intermediate treatment, shown separately | 60,941 | N1305 |

The five management categories add to 122,541 tonnes, one tonne more than the published total. This is compatible with whole-tonne rounding and the publication's rounding qualification; the exact cause for this individual row is not independently established. The record preserves both source values and the signed difference. It neither changes the published total nor silently adjusts a category to force conservation.

Intermediate-treatment input is a process-stage quantity that overlaps the later destinations. It must not be added to the final category sum. The source's Other category includes unspecified treatment/disposal as well as process and moisture loss; it is not relabelled as landfill or recoverable material. The 488 tonnes of landfill belongs to this wider scope and must not be combined with the 116,098 tonne household denominator as though they described the same measure.

The workbook's collection headers explicitly identify tonnes. Management units are corroborated by the official management publication and cross-table totals, not by inventing a unit label in `Table_2!H4:M4`.

## Reproduction and application behavior

Run these commands from the repository root using Python 3.11 or later:

```console
python -B tools/municipal/verify_defra_source.py --root . --out municipal-source-evidence.json
python -B -m unittest discover -s tools/municipal -p "test_*.py"
node --test packages/core/tests/municipalObserved.test.ts
```

The source verifier uses the versioned local workbook and canonical extraction. It checks file identity, source cell locations and values, authority and period, supporting headers/notes, and the unadjusted relationships. It does not download a newer release, evaluate workbook formulas or refresh source data during application use. A future source revision requires a reviewed new identity.

The read-only UI appears inside the existing lazy municipal panel with localized whole-tonne values, two explicitly named scopes, source details and a separate actual JSON download. Its data is available after a real offline reload. The original workbook remains outside the web distribution; the application includes only the small fixed case record. No city, scenario library, local storage or engineering assumptions are changed.

The [PR05A version-1 record](municipal-reference.md) and its original 100-tonne normalized example remain reproducible. That historical Table 6 extraction retains `rawWorkbookVerified: false` and null annual masses because those fields describe the preserved extraction, not the new PR05B record. The new record supplies its own source hash, verification status and scope. The old hypothetical 100,000 tonne example is still hypothetical and is not automatically replaced with observed annual statistics.

## Acceptance boundary

Acceptance includes original-source verification, adversarial source tests, core record/provenance tests, strict types, lint, production budgets, actual browser JSON downloads, localized responsive layouts and offline use. Existing scientific parity, browser checks and SDK packaging gates remain in force. Installation is accepted only after the tested source tree, exact-commit CI and published Pages assets pass the normal installer gates.

PR05B does not provide household-only landfill, measured geometry, density, available capacity, material-specific chemistry, emissions, costs, permits, a completed external-user pilot or independent scientific approval. LandGEM remains `OPEN_REFERENCE_DISCREPANCY`; stable release remains `BLOCKED_EXTERNAL_ACCEPTANCE`. No package registry publication or release tag is part of this change.
