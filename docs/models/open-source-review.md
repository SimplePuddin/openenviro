# Open-source review and reproducible participation

OpenEnviro welcomes independent scientific reviewers, students and software contributors. See the [contribution guide](../../CONTRIBUTING.md), [security policy](../../SECURITY.md), [code of conduct](../../CODE_OF_CONDUCT.md), [citation file](../../CITATION.cff), and [scientific acceptance checklist](review-and-archive.md).

## Useful first contributions

| Review task | Evidence to provide |
| --- | --- |
| Independent equation check | Model/source version, equation, units, independent expected value, reproducible inputs, tolerance and limitations |
| LandGEM time-grid review | Workbook version/hash, mode, age convention, annual acceptance, k/L0, exact output and independently generated schedule |
| Teaching trial | Synthetic exercise identifier, learning goal, unclear step and anonymized feedback; no grade or student personal data |
| Accessibility/localization | Version, language, theme, viewport, keyboard or assistive technology, exact reproduction and expected behavior |
| Import compatibility | Minimal synthetic data, file type, expected result and actual result; report security issues privately |

Use the GitHub issue chooser for structured scientific review or classroom/UX feedback. Include a commit or tag. Do not post actual confidential scenario links, course handouts, credentials, student records or personal reviewer details without permission. No independent review is recorded until a real reviewer supplies evidence and consents to attribution. No claim about future job/scholarship outcomes is made.

## Release and archive policy

- Keep released tags and registry versions immutable. Web releases, TypeScript SDK and Python SDK are independently versioned.
- Distinguish source/regression parity, published-example comparisons, independent workbook reproduction, and field validation. Do not treat a count of matching values as scientific certification.
- Run the complete local quality gate, and verify both CI workflows for the exact commit. Preserve evidence without exposing local paths, raw private logs or tokens.
- Author identity, external source rights, independent reviewers and Zenodo authorization are outstanding human decisions. Do not create a DOI or author attribution automatically.

## Deterministic public shell assets

Two copied build assets (`favicon.svg`, `templates/population.csv`) previously differed only by Windows/Linux line endings. The build now canonicalizes CRLF to LF for exactly those generated copies before calculating the manifest; the worker template is canonicalized before hashing and rendering. Source inputs and all other generated assets (including XLSX, JavaScript, images) are unchanged. Invalid UTF-8 and unsafe or missing copies fail closed. Permanent regression tests verify byte-identical manifests for both line-ending forms, and ensure changed CSV content still changes the cache version. The release gate requires actual local/live shell equality rather than treating this known difference as an exception. Full cross-platform reproducibility is accepted only when CI and live deployment verify the new build.
