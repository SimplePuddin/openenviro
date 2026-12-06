# SDK readiness, engineering validation and distribution gate (M21–M28)

This stage builds on the existing M14.07 numerical verification, M14.08 Python archive verifier, and M19–M20 production browser/offline gate. It does not replace engineering formulas, the Pages deployment workflow or the installed Python package's public API. Package versions are independent of web release tags.

## One quality command

Run from the repository in a dedicated Python 3.11–3.13 environment with Node 24 and a supported Chromium browser. Use a new output directory outside the Git tree:

```sh
python tools/sdk/quality.py --mode all --out ../openenviro-quality-candidate
```

The gate builds web output, captures Node coverage output, checks every offline manifest file by SHA-256, verifies the worker version/template and HTML asset paths, runs the existing browser gate, compiles and packs a TypeScript SDK, installs it offline in a separate consumer and validates runtime and declarations. Existing cross-language parity and source/installed Python regression are mandatory. Missing build/twine tooling is installed into the invoked Python environment; no registry publication occurs. A source copy is built in a temporary location. The output folder must be new; repeat with a different output path.

CI uses `python`, `parity` and `web-sdk` modes to separate jobs. The existing web CI owns production browser verification and Pages deployment. The new workflow adds a Python 3.11/3.12/3.13 matrix and packaging/parity checks; it has read-only repository permissions and does not deploy or publish. Major action versions match the repository's Node 24-era actions; review and pin verified immutable SHAs before final release. Required-check branch rules remain a repository-owner setting.

## Scientific evidence

`independentEngineering.test.ts` adds 19 test groups, including 128 seeded annual waste cases and 128 seeded gas scenarios. Expected mass flows use exclusive final destinations. The gas reference independently sums all ten age increments for every historical cohort (a discrete first-order LandGEM-style convention, not a continuous integral or an external measurement). Other checks use closed-form geometric series, population endpoints, waste units and zero/full allocation limits. The existing M14.07 verifier supplies multi-module TypeScript/Python parity and conservation checks. These are numerical verification, not independent empirical calibration or regulatory approval. No new EPA external benchmark has been verified here.

Coverage output is retained, with no newly imposed percentage threshold. Dependency inventory and `npm audit --omit=dev` output are informative; an unavailable audit or a vulnerability must not be described as a clean security audit. Full WCAG compliance, Firefox/WebKit and actual Excel recalculation require additional testing.

## Artifacts and publication boundaries

- Web candidate ZIP with PWA assets and manifest; serve at `/openenviro/` with a local HTTP server or HTTPS.
- ESM npm tarball candidate `@simplepuddin/openenviro-core@0.1.0-alpha.1`, checked with a fresh offline consumer. The root API exposes population/waste helpers, module subpaths expose the compiled scientific dependency closure. API.json inventories runtime exports, declaration files specify types.
- Python wheel and source distribution, exact metadata/license/RECORD verification using the existing tool and fresh installed-package tests.
- `numerical-parity.json`, `quality-report.json`, `SHA256SUMS.txt`, API metadata and dependency inventory. Logs are local troubleshooting evidence, not intended for public publication.

The report's `base_commit` is the checkout before installer edits; the installer adds a final `verified_commit` after committing those exact changes and checks the source tree before push. CI reports identify their actual checkout. A failed report is never a release certificate. The installer checks both public CI workflows for the exact pushed commit, then verifies live Pages manifest assets and the embedded worker manifest. A self-consistent live build that differs from local bytes (for example because of Windows/Linux line endings) is explicitly labeled as an unmatched local build, not exact byte parity. Existing tags are not changed. No npm/PyPI/TestPyPI upload is performed, and a package name being absent from a registry is not proof of ownership. Registry credentials, MFA, Trusted Publishing configuration, release tags, name ownership and final approval are separate steps.

## Scope remaining

A final API stability review, independent external scientific benchmark, full cross-browser/assistive-technology audit, registry publication, professional model cards and a final release acceptance review are still required before a stable v1.0.0. No claim of acceptance to an external open-source support program is made.

## Windows UTF-8 and M29 alpha candidate assembly

All Python subprocess output uses explicit UTF-8 and the console/log bridge tolerates legacy encodings. The exact-commit CI gate accepts full 40- or 64-character lowercase hexadecimal IDs; abbreviated IDs are never accepted. A transient network failure is retried within the existing bounded CI polling window. The browser gate must report at least ten checks and zero responsive warnings in full local mode.

After the full gate, source commit and push, the installer assembles a `release-candidate` directory from only the verified web, npm and Python archives. It checks each artifact against the original verification digest before copying, then writes a sanitized `acceptance.json`, release notes and checksums. Logs, local paths, private data and raw diagnostic reports are not bundled. A candidate is marked `VERIFIED_ALPHA_CANDIDATE` only when both exact-commit CI workflows succeed, the live web build matches the verified local bytes, and the runtime dependency audit reports zero findings. Otherwise it is `REVIEW_REQUIRED`, with reasons. This is deliberately not a stable v1.0.0 certification and does not automatically create tags or publish to any registry. Source and installed Python tests are duplicate coverage, not additive totals.

## Git preflight and release-artifact verification

The FIX2 installer writes exactly one terminal newline in its README addition. Before expensive tests, it checks tracked whitespace and stages only planned changes, checks staged whitespace (including new files), verifies paths and records the Git tree identifier. After the full local gate it validates the report against the original checkout and rehearses candidate assembly in a temporary directory, including artifact digests, without publishing a candidate. The staged tree and committed tree must match the verified identifier before push. The final acceptance report records that identifier. No whitespace checks, scientific tests or browser gates are disabled.

## Clean CI preparation and failure diagnostics

The SDK Readiness Python and numerical parity jobs install the project as an editable, dependency-free SDK in their selected interpreter before source regressions. An isolated interpreter (`python -I`) must resolve the exact repository source and matching installed version metadata. The parity job also installs locked web dependencies before the complete TypeScript regression. The release verification still installs and tests the built wheel in its own fresh virtual environment. Failure diagnostics are retained separately from successful distribution artifacts. A failed remote gate never certifies a release candidate.
