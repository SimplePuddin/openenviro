# M14.07 — Numerical equivalence regression gate

Run from the repository root using the installed OpenEnviro SDK environment.

```cmd
packages\python\.venv\Scripts\python.exe packages/python/tools/verify_m1407_all.py
```

To additionally write a machine-readable verification report, add `--report m1407-verification.json`. To re-execute the six scientific notebooks, add `--notebooks` after installing the optional notebook requirements. Notebook execution does not change the saved outputs.

## Baseline acceptance

- 942 TypeScript and 261 Python tests, all passing.
- M14.02–M14.05 parity checks plus 24 deterministic synthetic city scenarios and 12 schema rejection cases in M14.07.
- Expected totals for the current reference baseline: 856 cases, 1,069,052 matched scalar fields, 22 matching rejections.
- The extended cases independently check mass conservation and cumulative landfill mass (4,296 checks across both implementations), as well as Python scenario JSON round trips.
- A successful complete regression run prints `M14.07 overall: FULL PASS.` and exits with code 0. Failed runs return 1. Explicit partial audits return 2 and cannot establish complete repository parity.

The checks cover implemented models and sampled inputs, not all possible numerical inputs, every UI feature, independent scientific validation, or actual facility certification. The optional notebook regression is separate from the numerical baseline.

## Development verification

The accessible source subset passed 721 TypeScript tests, 261 Python tests and 850 parity cases (1,069,028 fields). This was a partial audit because the original population.ts and some earlier tests were unavailable. The optional notebook rerun did not finish in the development environment. The six notebooks were previously verified in the user's Windows environment. A full run in the complete repository is still required.
