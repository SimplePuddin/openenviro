# M14.01 - Python SDK foundation

## Architecture

`packages/core` remains the TypeScript reference implementation. `packages/python` is a separate Python distribution using the `src` layout and PEP 517 build metadata. No existing TypeScript or workflow files are modified.

The package is locally installable, includes a type marker, exports a version and common exception hierarchy, and includes internal numerical validation utilities. A public simulation API will be added only once the associated calculation engines have been ported and verified. In particular `CityScenario` is not implemented yet.

Python >=3.11 is the declared minimum; the initial artifact is tested on the Python version available in the preparation environment. A full interpreter/platform CI matrix is a later release task.

## Porting contract

1. Read the exact TypeScript implementation and tests for each model before porting it.
2. Preserve units, input bounds, numerical evaluation order where relevant, and reference scenario assumptions. Use explicit conversion at Python/JSON boundaries.
3. Distinguish observed data from design assumptions and keep physical modelling separate from display formatting.
4. Compare Python and TypeScript outputs with explicit tolerances; include zero, invalid inputs, boundary and large-number cases. Do not claim equivalence before executing both engines.
5. Keep release metadata and packaging independent from the web app. Confirm the root license and distribution rights before publication.

## Acceptance

- Local editable installation succeeds.
- `python -m openenviro --version` prints `OpenEnviro SDK 0.1.0`.
- All SDK unit tests pass in the virtual environment.
- A wheel can be built and installed in a fresh environment without runtime dependencies.
- The existing web source and core tests remain unchanged.

See `packages/python/README.md` for Windows and POSIX commands. Do not commit virtual environments or build artifacts.
