# Contributing to OpenEnviro

Contributions to reproducible environmental engineering, education, documentation, localization and accessibility are welcome.

## Development

Use Node 24, Git, and Python 3.11–3.13. From a clean checkout:

```sh
npm --prefix apps/web ci
node --test "packages/core/tests/*.test.ts"
npm --prefix apps/web run lint
npm --prefix apps/web run build
python -m pip install -e packages/python
python -m unittest discover -s packages/python/tests
node tools/verify_web_release.mjs
```

See [SDK and quality gates](docs/M21_M28_SDK_QUALITY.md) for the additional local verification and packaging commands. Use a dedicated virtual environment. Do not commit generated packages, logs, private data, credentials or virtual environments.

## Scientific changes

State the units, formula, applicable domain, assumptions, reference source and exact reproduction steps. Add at least one independently derived expected value and boundary tests. If a shared engineering model changes, maintain the TypeScript and Python implementations and run numerical parity checks. Numerical agreement is not independent field validation.

## Pull requests

Keep changes focused; explain any changed numerical outputs or schema/API compatibility. Do not update reference expected values merely to make failing tests pass. CI must pass. Accessibility, documentation and translations should be included when relevant. Avoid disclosing private scenario data in issues or test fixtures.

The earlier MIT grants remain unchanged. For new contributions, do not assume a blanket MIT grant or automatic transfer of copyright. Before merging new protected material, document its origin, applicable license and permission for project use and redistribution, including the intended final licensing flexibility. Contributors retain their own rights unless a separate explicit agreement provides otherwise. Feedback and reproducible issue reports remain welcome. See the [interim rights notice](LICENSE) and [licensing procedure](docs/development/licensing.md).
