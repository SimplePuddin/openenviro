# LandGEM age-grid audit (diagnostic, not an EPA compatibility claim)

[Follow-up static review](landgem-evidence.md) covers the 3.03 and 3.1 workbooks. Original 3.02 workbook verification remains open.

The [published example comparison](landgem-reference.md) remains `OPEN_REFERENCE_DISCREPANCY`. The production engines are unchanged. This additional analysis is independent of their recurrence: a 50-digit decimal calculation evaluates each cohort at ten ages and independently integrates the continuous first-order decay over the same interval.

For an accepted mass M in year a, and calculation year y > a, set b = y - a - 1. Both candidate grids evaluate k L0 M / 10 multiplied by exp(-k t), with identical k and L0. The existing grid uses t = b + j/10 for j = 1..10; the alternative uses j = 0..9. Every left-grid term equals the corresponding right-grid term times exp(k/10), so the relationship is exact for any mixture of earlier cohorts at the same k. There is no fitted correction coefficient. For k = 0 both generated amounts are zero (the ratio is then undefined, but the theoretical multiplier is one).

The exact continuous one-year integral for a cohort is L0 M [exp(-k b) - exp(-k (b+1))]. For nonnegative parameters the right-grid approximation is no greater than this integral, which is no greater than the left-grid approximation. This is a numerical-method comparison, not an assertion that the integral is the EPA workbook algorithm.

At k = 0.05/year the alternative is about 0.50125% greater than the current result. Under the existing inferred CAA defaults and output units, all three alternative values round to the published 2005 example values. The printed example does not explicitly state those defaults or units. The diagnostic is not independent workbook execution or field validation. The 2005 guide is [EPA-600/R-05/047](https://nepis.epa.gov/Exe/ZyPURL.cgi?Dockey=P1009C8L.TXT), Example 2 (printed page 14). The 2024 [EPA v3.1 inventory record](https://cfpub.epa.gov/si/si_public_record_report.cfm?dirEntryId=365160) distinguishes NSPS Applicability from the revised emission-inventory method. Those modes must be examined separately. See the [official tool and manual page](https://www.epa.gov/land-research/landfill-gas-emissions-model-landgem).

## Reproduce the evidence

From the repository root using Node 24 and Python 3.11+:

```sh
python tools/science/reference_report.py --out reference-report.json
python tools/science/landgem_age_audit.py --reference reference-report.json --out age-audit.json
python -m unittest discover -s tools/sdk -p test_landgem_age_audit.py
```

The second command compares the real TS/Python outputs from the first report against the independent calculation, validates the fixed published numbers and rounding widths, and records sensitivity at several decay rates. The CI artifact contains both reports. `AGE_SHIFT_EXPLAINS_PUBLISHED_ROUNDING_UNDER_ASSUMPTIONS` is a diagnostic status only. The existing strict scientific reference gate must still fail while the discrepancy is open. No existing expected outputs or tolerances have been replaced.

## External acceptance protocol

Obtain the original official workbook, record its version and SHA-256, and have a qualified reviewer reproduce complete annual methane schedules using explicitly specified k/L0, acceptance years and units. Record earliest/last contributing years and behavior for a single cohort and different k values. Treat untrusted macro-enabled files as data; do not run them automatically. Separate the older 3.02/3.03-style time-grid comparison from v3.1 inventory methodology. A future change of convention needs an explicit versioned model and SDK compatibility decision. No DOI, workbook equivalence, field validation, or regulatory compliance claim is established by this audit.
