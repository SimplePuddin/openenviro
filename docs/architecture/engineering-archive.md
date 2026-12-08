# Connected engineering archive and CLI — PR07

The engineering `.openenviro` file records the **connected shared city, effective
Landfill Builder settings and effective Gas Simulator settings**. It is a separate
version-2 archive scope, `connected-city-landfill-gas-v1`. It does not reconstruct
an entire independent laboratory session. The original version-1 shared-city
archive and its twelve-parameter workflow remain unchanged.

## Format and inspection

The three STORE entries remain `manifest.json`, `project.json` and `results.json`.
The existing strict ZIP/UTF-8/JSON primitives enforce 1 MiB total, 512 KiB per part,
exact framing, CRC32, payload SHA-256, duplicate-key/depth/node limits and rejection
of unlisted entries, unsafe paths, compression, extra fields, ZIP64 and trailing
bytes. No file is extracted and no source URL is fetched. See the full primitive
contract in [the shared-city archive format](project-archive.md).

The manifest has `format: "openenviro-project-archive"`, `version: 2`, the distinct
engineering scope, explicit encoding/compression and the same numerical tolerance:

`absolute difference <= 1e-7 + 1e-10 * max(abs(actual), abs(recorded))`.

Every inspection validates the document, calls the actual supported scientific
engines and compares the complete compact result. A fabricated result still fails
when an attacker recomputes the ZIP CRC and manifest SHA. Strings, column labels,
units, booleans, nulls, warning codes and statuses must match exactly. Integrity
does not authenticate authors or certify scientific validity. Imported provenance
is a declaration, including any claimed historical reference status.

The engineering schema has its own document version and model fingerprint. The
fingerprint binds fourteen unchanged numerical source files; it is not a digital
signature. Inputs contain every effective engineering setting, including stress
parameters, representative CHON material rows, gas management, generator limits,
illustrative operating economics and climate assumptions. Fractions and kW are
canonical; the existing controls display percentages and MW. The UI's shared
running-engine destruction field must be represented by one equal value in both
management and energy settings. Automatic geometry and Buswell mode retain their
documented unused-input placeholders.

## Independent Python replay

From the repository root:

```text
python tools/projects/engineering_archive.py inspect data/engineering/connected-teaching.openenviro
python tools/projects/engineering_archive.py validate data/engineering/connected-analytic.openenviro
python tools/projects/engineering_archive.py replay data/engineering/connected-analytic.openenviro
python tools/projects/engineering_archive.py pack data/engineering/connected-analytic.json --out new-engineering.openenviro
```

`inspect` and `validate` both perform full replay. `replay` returns the portable
result. `pack` requires a new `.openenviro` output; it never overwrites an existing
path. Optional `--out` for JSON output also requires a new file. Errors return a
structured stderr record and exit code 2. The CLI uses Python's standard library
plus the existing repository SDK source; it performs no registry publication.

The Python adapter composes the existing annual-waste, capacity, geometry, sizing,
lift, phase and stress solvers, then calls `calculate_gas_scenario`. It evaluates
the same sizing alternatives as the integrated TypeScript solver so validation
behavior remains comparable. It does not replace these scientific equations.

Material names reject U+0085/NEL to avoid disagreement between language whitespace
rules. Stored accepted names remain unchanged; the Python solver receives their
ECMAScript-trimmed form, matching the existing TypeScript material solver, including
FEFF edges. Astral and non-Latin names are supported within 160 UTF-16 code units.
This narrow name rule does not change project titles or provenance notes.

## Results, boundaries and evidence

Results contain summaries, actual selected geometry and five explicit tables:
annual waste mass, annual landfill volume, fixed phase allocation, phase stress
and annual gas/energy/climate values. Every table carries ordered columns and
units. Arrays avoid repeating field names for hundreds of rows; no year is
sampled away. The supported horizon remains 200 intake years plus 200 post-closure
years. Missing shared inputs or invalid model calculations produce a fixed stage
code and `result: null`, with no previous result fallback.

Landfill capacity shortfall does not truncate the planned waste schedule supplied
to the gas model. It is an explicit planning warning. The methane destruction
column includes both engine and flare destruction, after generator constraints;
destroyed, oxidized and emitted methane retain their physical conservation check.
Shared waste uses mutually exclusive recycling, retained compost pathway and final
landfill destinations. Cover volume, design reserve and compost amendment are not
extra deposited waste mass. Gas yield, climate benefit and operating margin remain
screening assumptions, with the open LandGEM reference discrepancy visible.

```text
python tools/projects/verify_engineering_archive.py --out engineering-evidence.json
```

The gate runs 17 Python tests and 24 two-way interoperability cases: five city
scales, an independently computed two-year mass/rectangular-volume case, automatic
sizing, zero demand, manual and Buswell potential, inert chemistry, flare-only
operation, no post-closure period, missing/invalid city and model inputs, calendar
overrun, Unicode/FEFF labels, nonstandard represented days, capacity shortfall and
the full 200+200-year horizon. It checks actual TypeScript-generated archives in
Python, writes Python archives and checks those with the TypeScript inspector.
JSON number spellings may differ across languages; exact-byte hashes and semantic
numerical reproduction are separate checks.

Source and installed SDK tests, scientific parity, old archive acceptance and
the real browser gates remain required. External scientific review, field
calibration, source rights, real pilot users and archival DOI are not implied
by a passing software gate.
