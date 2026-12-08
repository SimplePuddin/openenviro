# PR05A — Sourced municipal reference: Milton Keynes, 2024/25

PR05B provides a [separate verified workbook record](municipal-observed.md) with reported annual tonnes. This document describes the preserved PR05A version-1 rounded-indicator record; its null fields and calculation semantics remain unchanged for reproducibility.

## Data and reuse

Department for Environment, Food & Rural Affairs (Defra), WasteDataFlow, [Local authority collected waste management annual results 2024/25](https://www.gov.uk/government/statistics/local-authority-collected-waste-management-annual-results/local-authority-collected-waste-management-annual-results-202425), updated 31 March 2026, Table 6, row South East / Milton Keynes Council. Period: 1 April 2024 to 31 March 2025. Two rounded published indicators: 63.2% household recycling and 51.6% organic share of that recycling. The household waste definition (ex-NI 192) is distinct from the narrower waste-from-households measure and all local-authority collected waste. It includes additional collected streams; see the source section 7.1.

Contains public sector information from Defra (WasteDataFlow), licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Source landing page: [annual results](https://www.gov.uk/government/statistics/local-authority-collected-waste-management-annual-results). The two values were transcribed from the official HTML table. At the PR05A checkpoint the original ODS row was not downloaded/inspected; the frozen version-1 record therefore asserts neither a raw-data checksum nor annual tonnes. PR05B records its subsequent workbook verification under a different record kind and source identity. Do not treat the repository MIT code licence as the licence of the source data; no official endorsement is implied.

## Exact calculation on rounded inputs

For an illustrative 100 t basis, recycled/reused (including organics) = 63.2 t. Organic recycling = 63.2 × 0.516 = 32.6112 t. Non-organic remainder within recycling = 30.5888 t. Not recycled = 36.8 t. This is a normalized allocation, not Milton Keynes annual mass or measured composition. Display rounding is two decimals; calculations use the published rounded inputs, not greater source accuracy. Organic recycling is not finished compost or compost feed. Non-recycled does not mean landfilled.

The annual total and landfill tonnes remain null in the preserved PR05A record. Optional explicitly enabled hypothetical scenario uses user assumptions: annual mass T, assumed landfill share f of non-recycled, density d, cover/waste c, reserve/occupied r. L=T(1−0.632)f; O=L/d(1+c); target=O(1+r), evaluated by the unchanged landfill capacity engine. Default hypothetical values (100000 t, f=0.10, d=0.8, c=0.2, r=0.2) yield L=3680 t, O=5520 m³, target=6624 m³. No site decision is possible: actual geometry and available airspace are not provided. FY label is ending 2025; no calendar-year projection or real facility allocation is implied.

## Boundaries and acceptance

Read-only fixed source, optional independent local hypothetical calculation, EN/TR/DE panel, sourced JSON with null observations, explicit assumption block and solver source-set fingerprint. No network fetch required to calculate; no local storage, application to city labs, or automatic import of assumptions. Existing PR03/PR04 V1/V2 records unchanged. Invalid hypothetical inputs remove derived results and block download. Tests cover numerical conservation, source scope, bounds, real local JSON downloads, responsive targets and offline use. Source-level verification is not field validation or independent scientific acceptance.

PR05B subsequently adds exact published annual masses in two distinct source scopes. Household landfill is still not separately identified, so the wider all-local-authority landfill figure must not populate the PR05A household record. A real external user pilot and independent scientific acceptance remain open. The LandGEM external benchmark remains unresolved.
