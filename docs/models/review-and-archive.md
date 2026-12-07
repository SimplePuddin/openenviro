# Independent review and archival readiness

## Reproducible review checklist

Record reviewer (with their consent), qualifications, date, software tag and commit, model/source versions and pages, all input assumptions with units, expected independent calculation or measured data, output, tolerance and limitations. A software contributor re-running existing tests is not an independent scientific review.

Suggested first checks: two-point population and waste allocation; CHON Buswell elemental balance; LandGEM age-index discrepancy; landfill geometric integration. Then fleet timing, compost facility sizing, methane management/energy and climate assumptions. Require explicit confirmation of source-data permission before a stable release. Do not publish reviewer contact details or proprietary course material without permission.

## Citation and Zenodo

[CITATION.cff](../../CITATION.cff) points to the existing verified web release. The collective author label is provisional until the maintainer confirms contributor attribution. No invented ORCID, affiliation, DOI or peer-review claim is used. GitHub supports [citation files](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-citation-files).

Before archiving: review attribution, the source rights register, release assets, and the license; exclude private logs and local data. Sign in to Zenodo, authorize the intended GitHub account and enable only the OpenEnviro repository. Follow the [official release archive instructions](https://help.zenodo.org/docs/github/archive-software/github-upload/). If the integration requires a new release, archive a future checked tag rather than modifying an existing published tag. Verify the resulting record, version, creators, code link, license and file inventory. Add the actual DOI to citation metadata only after the public record resolves. Account authorization and independent review are real external steps and cannot be fabricated by automation.

## Stable release blockers

- Unresolved external LandGEM reference discrepancy and missing independent validation of other engineering groups.
- Course-data provenance and permission decisions.
- Independent evaluation of the implemented [sensitivity workflow](gas-sensitivity.md), broader uncertainty analysis, and actual classroom feedback on [synthetic exercises](scenario-sharing.md).
- Independent parser/security review beyond the implemented [XML-level XLSX browser cases](xlsx-xml-validation.md); automated dependency updates must pass the full gate.
- Confirm the [LandGEM age-grid audit](landgem-age-audit.md) against the actual official workbook; do not treat the diagnostic match as independent validation.
- Independent accessibility/user feedback and an archival record.

The alpha can continue to be used for education and screening with explicit model limits. Stable acceptance remains separate from product feature completion.
