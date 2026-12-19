# External reference comparison: EPA LandGEM 3.02, Example 2

[Follow-up static review](landgem-evidence.md) covers the 3.03 and 3.1 workbooks. Original 3.02 workbook verification remains open.

**Status: OPEN_REFERENCE_DISCREPANCY.** This is not a failed software installation; it is a scientific comparison that prevents an unqualified external-validation claim.

Source: EPA-600/R-05/047, May 2005, [public guide](https://portal.ct.gov/-/media/deep/air/permits/landgemv302guidepdf.pdf#page=22), printed page 14, Example 2. Sections 1.2 and 3 and Tables 2–3 provide the model equation and default parameters. The example does not restate k, L0 or output unit beside the numerical result. For this reproduction we infer the documented conventional CAA defaults (k=0.05 year^-1, L0=170 m3/Mg) and interpret the results as annual m3 CH4. This interpretation is supported by the magnitude and diagnostic result but requires workbook confirmation.

The fixed public example has two runs: 1940–2019 (100,000 Mg/year through 2000, 200,000 thereafter; 9.9 million Mg total), and 2020 onward (200,000 Mg for the first year). The comparison year is 2021, so only the accepted 2020 cohort contributes in the second run. Future acceptance does not affect this comparison. The published final capacity is 12 million Mg; the OpenEnviro comparison supplies acceptance schedules rather than testing EPA's closure-year inference.

| 2021 methane | Published value (interpreted m3/year) | Existing OpenEnviro output | Signed difference |
| --- | ---: | ---: | ---: |
| Run 1 | 25,860,000 | 25,727,244.12295 | -0.51336% |
| Run 2 | 1,662,000 | 1,654,057.52264 | -0.47789% |
| Combined | 27,520,000 | 27,381,301.64559 | -0.50399% |

Rounding comparison uses half the last published digit (5,000; 500; 5,000 m3/year respectively). All three existing values are outside those intervals. A separate diagnostic using ages 0.0..0.9 instead of 0.1..1.0 produces 25,856,202.47; 1,662,348.52; 27,518,550.99 respectively, all within the inferred rounding intervals. A one-tenth-year shift explains the discrepancy under the chosen assumptions; it does not by itself prove how EPA's spreadsheet defines t_ij. No parameter was fitted to the published result. The OpenEnviro solver and public SDKs were not changed.

The [machine-readable baseline](reference-baseline.json) records the observed values from the exact GitHub CI npm and Python artifacts, their SHA-256 digests and source commit.

## Reproduce

```bash
python tools/science/reference_report.py --out reference-report.json
python tools/science/reference_report.py --out reference-report.json --strict-reference
```

Run from the repository root with Node 24 and Python available. The first command checks TS/Python agreement, records the discrepancy and tests the direct published constant checks. The second returns nonzero while any of the three published-example comparisons are outside their rounding intervals. A successful audit report is not an external-model pass. Regression tests preserve the observed baseline pending reconciliation; if the solver is scientifically corrected, update the recorded baseline explicitly and rerun the strict comparison. Do not hide a discrepancy by increasing the tolerance.

## Next evidence

Obtain the official workbook, record its exact version/hash, establish the input defaults and time convention, and compare complete annual output for multiple k/L0 values. Test the 2024 EPA v3.1 tool separately. A documented choice of legacy and verified convention, if needed, must include a versioned API and saved-scenario migration policy. Neither this case nor a perfect workbook match establishes site validity, gas collection efficiency or legal applicability.
