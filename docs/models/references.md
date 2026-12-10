# References and input provenance

Accessed for this evidence update on 7 December 2026. These links are not a license grant for other parties' tables, diagrams or teaching material. No source PDF or proprietary spreadsheet is redistributed by this update.

| ID | Reference | How used |
| --- | --- | --- |
| EPA-LG302 | Alexander, A.; Burklin, C.; Singleton, A. (2005). *Landfill Gas Emissions Model (LandGEM) Version 3.02 User's Guide*. EPA-600/R-05/047. [EPA text](https://nepis.epa.gov/Exe/ZyPURL.cgi?Dockey=P1009C8L.TXT), [public agency PDF mirror](https://portal.ct.gov/-/media/deep/air/permits/landgemv302guidepdf.pdf). Sec. 1.2, Example 2 p. 14, Tables 2–3 pp. 16–17. | Direct published-output comparison; age convention remains open. |
| EPA-LG31 | Krause, M.; Thorneloe, S. (2024). *LandGEM Version 3.1 User Manual and Tool*. EPA/600/B-24/160. [EPA model page](https://www.epa.gov/land-research/landfill-gas-emissions-model-landgem). | Newer comparison target; no claim of compatibility or execution. |
| EPA-DIESEL25 | US EPA (2025-01-15). *Emission Factors for Greenhouse Gas Inventories*, Table 2, mobile combustion CO2. [PDF](https://www.epa.gov/system/files/documents/2025-01/ghg-emission-factors-hub-2025.pdf#page=2). | Direct diesel constant check, combustion only. |
| IPCC-AR6-ERR | IPCC, AR6 WGI, *Errata*, version 7 October 2025, p. 3, corrected Table 7.15. [PDF](https://www.ipcc.ch/report/ar6/wg1/downloads/report/IPCC_AR6_WGI_Errata.pdf#page=3). | Direct non-fossil CH4 GWP point-value checks. |
| IPCC-WASTE06 | IPCC (2006). *Guidelines for National Greenhouse Gas Inventories*, Vol. 5 Waste. [Volume and chapters](https://www.ipcc-nggip.iges.or.jp/guidelines/2006gl/vol5). | Context for disposal/biological treatment; not an inventory-method conformance check. |
| EPA-COMPOST | US EPA, [Approaches to Composting](https://www.epa.gov/sustainable-management-food/approaches-composting). | Process context and C/N, moisture and aeration rationale, not a facility-sizing benchmark. |
| BUSWELL52 | Buswell, A. M.; Mueller, H. F. (1952). *Mechanism of Methane Fermentation*. Industrial & Engineering Chemistry 44(3), 550–552. [DOI](https://doi.org/10.1021/ie50507a033). | Historical bibliographic reference; publisher full text was not accessible for this update. Nitrogen-inclusive balance is described from the implementation and checked algebraically, not attributed to a verified page of this paper. |
| EPA-LMOP | US EPA, *Landfill Gas Energy Project Development Handbook*, Chapter 3, technology options. [Handbook](https://www.epa.gov/lmop/landfill-gas-energy-project-development-handbook). | Context for energy scenarios; equipment-specific assumptions not independently validated. |
| WB-WASTE | World Bank, *What a Waste 2.0: A Global Snapshot of Solid Waste Management to 2050*. [Report DOI](https://doi.org/10.1596/978-1-4648-1329-0), [data catalog](https://datacatalog.worldbank.org/infrastructure-data/search/dataset/0039597/what-a-waste-global-database). | Candidate public datasets and waste context, not the origin of the Sakarya defaults. |

## Unresolved provenance register

| Data / assumption | Current status | Required action |
| --- | --- | --- |
| ENVE307 Sakarya course references and numbered sections | Mentioned in source; complete bibliographic record and redistribution permission not established | Identify instructor, institution, year, document edition and pages. Obtain permission where necessary; otherwise replace derived examples with original/openly licensed equivalents after review. |
| Historical population and reference waste rate | Illustrative preset; not verified as a particular official census and year | Record original table, year, geography, revision and data terms. Separate measured observations from projections. |
| Moisture, elemental and biodegradability material tables | Scenario defaults; source notes do not prove representativeness or permission | Trace every row and column, wet/dry basis, test method and license. Replace untraceable defaults before a stable release. |
| HCS/SCS, haul coefficients and costs | Course/illustrative assumptions, not local measurement | Locate original method and public reference; check against independent route observations. |
| Methane LHV 35.9 MJ/Nm3 | Source comment cites JRC EUR 25595 EN (2012), Appendix 1; exact source page not verified here | Resolve original document and reference conditions before a source-verified claim. |
| CHP efficiencies, oxidation, collection, fuel and electricity factors | Editable illustrative assumptions, not measured facility values | Record date, units, reference basis, geography, measurement/benchmark and uncertainty. |
| Landfill geometry and design assumptions | Conceptual formulas and user inputs | Independent review, applicable jurisdiction, survey and design criteria required. |

Previously granted MIT rights remain in force for the material to which they applied. New protected project-owned material follows the [interim rights notice](../../LICENSE). Neither can confer third-party data rights. Do not copy additional course tables during the academic phase until the source/permission review is resolved. Use `tools/science/source_inventory.py` to list existing source annotations for review. It intentionally labels findings as leads, not permission or infringement conclusions.
