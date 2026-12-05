# M14.02 - Population and waste Python engines

## Scope

The Python SDK adds endpoint-based arithmetic and compound population
projections, daily waste generation, three-destination allocation, annual waste
accounting including compost rejects, and consecutive-year projections.
No third-party runtime dependencies or TypeScript changes are introduced.
Physical/elemental waste characterization and biodegradability are not yet
ported; their original source and tests must be reviewed in a later milestone.

## Numerical models

For historical observations P0 and P1 separated by n years, the arithmetic
growth is (P1 - P0) / n and compound growth is (P1 / P0) ** (1/n) - 1.
For t years after the base observation, projections are P1 + K*t and
P1*(1+r)**t, respectively. Observations must be positive; a negative arithmetic
projection is invalid. Outputs are not rounded.

Daily generated waste is population * kg/person/day / 1000 (metric t/day).
Recycling is calculated first; compost is a fraction of residual waste.
Annual accounting routes a specified fraction of incoming compost feed back
to landfill. This reject fraction is not a finished-compost yield model.
Annual mass is daily mass times represented days (default 365, allowed 1-366).
A zero generation case has no defined effective landfill share (`None`).
Consecutive schedules are inclusive, with independent compound growth of
population and per-person waste rate. The annual population may be zero.

## Reference calculations

- Endpoint projection, Sakarya 2008 (851292) to 2025 (1123693), target 2060:
  arithmetic 1684518.588235294 and geometric 1990115.2307210339 persons.
- Daily calculation at the rounded design population 1990578 and rate 1.1:
  2189.6358 t/day, of which 656.89074 t/day is recycled and 766.37253 t/day
  each is composted or directly landfilled (30% recycling, 50% residual compost).
- Annual design projection uses the separately established growth input
  0.016471447950239335, base 2025, years 2031-2060, 365 days/year, no rejects.
  The final population is about 1990577.62636; total landfill waste is
  6688167.573973495 t. With 60% recycling and 70% residual composting, it is
  approximately 2293086.02536 t (65.7143% reduction).

These are existing project reference/design assumptions, not new census
verification or a site-specific certified forecast.

## Source and validation limits

`landfillWaste.ts` was available from the earlier M10/M13 working copy and
was ported preserving its annual flow fields and calculation order. The early
`waste.ts` and `wasteAllocation.ts` copies were available in the previous QA
tree; they are not independently confirmed as byte-identical to the user's
repository. The original `population.ts` was not available, so its Python
implementation follows the earlier displayed reference result and the
standard two-observation formulas. Input validation may differ from that
original file; confirm against the actual local source.

Python uses the M14.01 finite number, year and fraction contracts. The daily
waste function explicitly rejects non-finite calculated results, rather than
return infinity on overflow. The annual model preserves the TS expression
population * (wasteRate / 1000), whereas the daily function preserves the
expression (population * wasteRate) / 1000. Their normal-range floating-point
results are numerically equivalent within tolerance, not necessarily bitwise
identical. Extreme underflow and nonphysical inputs are not a calibration test.

The unit suite includes 51 additional methods (73 total with M14.01). A separate
local parity verifier compares valid cases and each result field, not every
possible input or exception contract. In preparation it matched 100 cases and
6830 scalar fields against available waste and annual TypeScript sources;
`population.ts` was explicitly excluded. With the original population file,
the full local verifier additionally compares six population cases.

## Local commands (Windows CMD)

```cmd
packages\python\.venv\Scripts\python.exe -m unittest discover -s packages/python/tests -v
packages\python\.venv\Scripts\python.exe packages/python/tools/verify_m1402_parity.py
```

The first command needs only Python and an installed SDK. The second also
requires Node and the existing TypeScript source. A mismatch exits nonzero
and reports the field; do not suppress it. Full API equivalence across all
models and interpreters is reserved for M14.07.
