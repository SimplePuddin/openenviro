# V9 portable waste-to-energy project replay

Status: conceptual screening, not an operating design or independent scientific certification.

The V9 wrapper (`openenviro-wte-project`, `connected-city-wte-v1`) contains exactly one existing V7 MRF project or V8 AD project. It is a separate immutable snapshot, not a city scenario edit. No old archive is converted on opening. The unchanged previous document and scientific identities are checked first; a non-ready base blocks WtE. The WtE settings are either an independent explicit `WteInput`, a single MRF terminal attachment, or null for an explicit missing-input draft. No default heating value, elemental composition, chlorine amount, fossil share, plant availability, reagent or efficiency is supplied.

## Single-stream ledger

All MRF amounts are tonnes per explicitly represented period. For each ordered component, available daily wet mass is `wetMass * 1000 / periodDays`. The selected terminal key is the stable MRF key, not a human label. The fresh replay is the only mass authority. Moisture is the actual water/wet fraction; zero wet inventory uses zero mass and a zero moisture convention, not a measured moisture observation. Each component has an explicit WtE routing fraction, dry CHONSCl/inert composition, heating-value basis and value, fossil-carbon fraction and source declaration. There are no supplied feed masses or cached MRF results in linked settings.

For nonzero dry mass, the declared C/H/O/N/S fractions must match the existing dry ledger. Explicit Cl plus inert ash must account for P plus uncharacterized dry material; ash must include at least the P inventory. The dimensionless composition comparison tolerance is 1e-10. This is a conservative bookkeeping assumption: phosphorus is treated as part of inert ash for this conceptual screening. Neither its mineral species nor chlorine speciation is predicted. The caller must explicitly declare an appropriate characterization; this does not establish that uncharacterized real material is truly inert. Inconsistent declarations stop the calculation. No energy or fossil share is inferred from those balances.

If the V8 base already routes the same terminal to AD, the per-component AD and WtE fractions may not sum above one for a nonzero wet inventory. Prior V7 landfill destination or positive sale of the terminal prevents any positive WtE reservation. The rule is intentionally conservative: it does not infer which marketed subfraction was sold or change the existing annual landfill alternative. Independent manual AD and WtE inputs are separate screenings, not represented municipal mass.

The linked result reports available mass, AD reserved mass, WtE reserved mass, WtE processed mass, WtE unprocessed reserved mass and unassigned mass in kg/day. WtE capacity limits the actual processing, not the reservation. Unprocessed reserved mass is not silently made available for another route. The daily accounting equation is available = AD reserved + WtE processed + WtE unprocessed + unassigned. The full WtE result remains separate from all upstream results. There is no annual diversion, no digestate or ash downstream destination, no combined plant energy, climate or financial credit.

## File contract and CLI

The archive reuses the existing strict STORE ZIP envelope with exactly `manifest.json`, `project.json` and `results.json`; 1 MiB total, 512 KiB per part, bounded JSON depth and nodes, no extraction or network. SHA-256 covers exact stored bytes; numerical replay uses the unchanged 1e-7 absolute plus 1e-10 relative policy. An internally rehashed false result is rejected by recalculation. Integrity is not authenticity. An over-complex project is explicitly refused rather than widening the old bounds. V1–V8 remain readable through the new dispatcher; existing readers remain unchanged.

Both local CLIs accept `inspect`, `replay`, `validate`, `pack` and `attach`. Use `node tools/projects/wte_project_cli.mjs` (Node 24+) or `python tools/projects/wte_archive.py` (installed local OpenEnviro SDK). For example, from the repository root:

```text
node tools/projects/wte_project_cli.mjs attach data/mrf/mrf-teaching.openenviro --settings wte-attachment.json --out new-v9.openenviro
node tools/projects/wte_project_cli.mjs inspect new-v9.openenviro
```

The attachment JSON contains exactly `wte` and `provenance`. A synthetic manual attachment can use the actual fields from [the carbon example](../../data/wte/carbon-synthetic.json) as `wte: {kind: "manual", input: ...}` and `provenance: {wte: {status: "SYNTHETIC", note: "Teaching only"}}`. `--allow-draft` is an explicit opt-in to `MISSING_INPUT`; an invalid document cannot be exported by these CLIs. Outputs are newly created files only, and previous input bytes are preserved. Inspection is not application.

## Verification and limitations

The V9 model source identity is pinned in `tools/projects/wte_contract.json`. The independent [V9 TypeScript implementation](../../packages/core/src/wteProject.ts) and [Python implementation](../../tools/projects/wte_archive.py) share neither a numerical engine nor a result cache. `tools/projects/verify_wte_project.py` requires exact case identities, both archive directions, real process CLI calls, independent component ledger equations, and earlier version compatibility tests. A synthetic 7,500 kg/day case reserves 3,000 for AD and 3,750 for WtE, of which capacity may process only 1,000. The unprocessed reservation is 2,750, with 750 unassigned. This is a teaching balance, not a plant recommendation.

PR19 adds portable replay and local CLIs only. Main WtE web controls, general live city integration, WtE Connect/Skill tools, pyrolysis, gasification, combustion kinetics, waste-specific emissions and residual destination management remain outside this package. See [the WtE scientific scope](../models/waste-to-energy.md).

## Main PWA workspace (PR21 candidate)

The WtE navigation route (`#wte-lab`) works in all-labs and focused modes and in the keyboard launcher. It loads only on an explicit open action. The independent editor starts blank; the carbon teaching example is an explicit opt-in, and is not measured fuel data. All required feed and plant fields are labeled with units, with localized decimal input and independent optional auxiliary fuel. Adding a feed never copies numerical assumptions. Blank, malformed, zero and physically invalid inputs remain distinct. The result shows processed/unprocessed mass, signed net electricity, useful heat, fossil/biogenic CO2 and residues; the detailed record retains every accepted core result.

V7/V8 files must have a ready upstream result. V9 files are replayed before the detached copy is offered; a valid missing-WtE draft can be opened without inferring parameters. Standalone WtE JSON is independently replayed. A corrupt or incompatible file cannot change the current draft. Explicitly selecting a real MRF terminal exposes its component IDs and CHONS from the positive dry mass inventory, with no implicit Cl/ash partition, heating value, fossil share, allocation or process assumptions. Existing AD reservations are retained from an imported V8/V9 base. Live city capture reads an optional-water V7 snapshot through the same revision/token/cancellation guard as AD; it does not capture an unsaved AD draft, and never applies city data. Replacement undo restores the previous draft once; manual edits invalidate undo and calculated exports. All exported results must be READY and use the unchanged record or V9 archive writer. Nothing is written to saved city scenarios or sent to a server.

EN/TR/DE copy and large model code are lazy; original startup, chunk and offline budgets remain mandatory. PR21 adds real online/offline browser checks to the previous 216 checks. Local controller tests are not browser acceptance. Annual integrated facility routing, residue destination, combined finance/climate, pyrolysis/gasification, LLM integration and global UI redesign remain separate work.
