# M14.08 — Python SDK distribution

This is a local alpha release candidate, version 0.1.0. No TestPyPI or PyPI
upload, tag, release, or account creation is performed by these tools.
The engineering models and existing 261 tests are unchanged.

## Windows CMD, repository root

1. Check `git status --short` and back up custom changes to Python packaging files.
2. Copy the current scoped root rights notice verbatim: `copy /Y LICENSE packages\python\LICENSE`.
3. Install development tools: `packages\python\.venv\Scripts\python.exe -m pip install build twine`.
4. Build into a new output directory: `packages\python\.venv\Scripts\python.exe -m build --outdir packages/python/dist/m1408 packages/python`.
5. Check metadata: `packages\python\.venv\Scripts\python.exe -m twine check --strict packages/python/dist/m1408/openenviro-0.1.0-py3-none-any.whl packages/python/dist/m1408/openenviro-0.1.0.tar.gz`.
6. Verify: `packages\python\.venv\Scripts\python.exe packages/python/tools/verify_m1408_release.py`.

The verifier expects a single wheel and sdist, checks archive paths, source
coverage, metadata, exact scoped rights notice, license expression and RECORD integrity; it installs the
wheel offline in a temporary virtual environment and executes the original
unit tests from outside the checkout. It generates SHA-256 hashes and the
installed test count in `packages/python/dist/m1408/m1408-release-report.json`.
The source distribution includes tests; the wheel contains the SDK only.
The six notebooks, optional notebook requirements, and TS parity tools stay
in the repository. The sdist can be built without Node or the web app.

The additional Python SDK workflow tests both Windows and Linux for Python
3.11, 3.12 and 3.13. It uploads CI artifacts only, not public index releases.
CI artifacts are temporary and are not equivalent to a public PyPI release.

Before public publication, check the exact project name on the target index,
confirm account ownership and rights to publish, review license/provenance of
all model inputs, confirm all CI jobs and the M14.07 report passed, and retain
artifact hashes. Do not install a same-named external package until its owner
is confirmed. Prefer PyPI trusted publishing for later public releases; never
commit or share API credentials. If 0.1.0 is already published by this project,
choose an unused version rather than trying to replace it.

All calculations are screening/education estimates, not certified designs,
regulatory determinations, verified inventories or site calibrations.
