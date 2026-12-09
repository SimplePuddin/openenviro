# Connected material characterization project v1

PR10 captures the actual physical characterization, six-element composition/reference and biodegradability panels. The new `openenviro-material-project` document uses schema version `1`, numerical model `connected-material-v1` and scope `connected-city-material-v1`. Its `transport` field contains the complete, unchanged PR09 TransportProject; the archive manifest version is **5**.

The wrapper adds a composition study for one explicitly selected source. It does not distribute raw-waste composition among downstream destinations, alter landfill gas or compost inputs, or implement a general material graph. Previous city, engineering, operations and transport contracts, solvers, identities, public SDK interfaces and archive readers remain unchanged.

## Actual panel state and source basis

The connected physical panel already receives the committed city's design-year `dailyGenerated` value. Independent mode receives the local Waste Lab's daily waste. The new connected default is therefore the explicit reference `municipal.generated` with share `1`; it reproduces the existing connected panel. Independent mode retains its original local calculation behavior and is not silently substituted into a connected archive.

The three settings are:

```ts
physical: {
  load: {kind: 'stream'; stream: MaterialLoadStream; share: number};
  components: {name: string; fraction: number; moistureFraction: number}[];
};
elemental: {
  reference: 'C' | 'H' | 'O' | 'N' | 'S' | 'P';
  components: {name: string; fractions: {C: number; H: number; O: number;
    N: number; S: number; P: number}}[];
};
biodegradability: {
  components: {name: string; biodegradableFraction: number}[];
};
```

The physical component `fraction` is a share of the selected **wet** mass; moisture is also a wet-mass fraction. Elemental and biodegradable fractions use the derived component **dry** mass. UI percentages are converted explicitly to fractions, with full-precision numerical values archived. There is no independent dry-mass input that can disagree with the physical calculation.

Every array contains one to thirty rows. All three arrays must have exactly the same names in the same order. Missing chemistry, missing biodegradability, reordered rows and name-only near matches are rejected instead of inferred. Imported custom names remain ordinary strings; prototype-like labels such as `__proto__` and `constructor` are not object instructions.

Each panel has a separate bounded provenance declaration with status `SYNTHETIC`, `HISTORICAL_REFERENCE` or `EDITED_ASSUMPTIONS`. These statuses are declarations, not measured-data certification or independent verification. UI capture/apply/reversal preserves the actual raw controls and source declarations; canonical project values and local raw text remain distinct.

## Explicit source selection

The allowed source references are the existing six transport references:

| Reference | Operations source | Interpretation |
| --- | --- | --- |
| `municipal.generated` | `generated` | Generated municipal waste |
| `municipal.residual` | `residual` | Remaining after recycling |
| `municipal.compostAllocated` | `compostAllocated` | Compost allocation before rejects |
| `municipal.directLandfill` | `directLandfill` | Direct landfill allocation |
| `municipal.landfill` | `landfill` | Total municipal landfill intake, including compost rejects |
| `fleet.transferLoad` | `fleetTransferLoad` | Actual connected network transfer service load |

The share is finite and belongs to `[0, 1]`. Effective selected wet mass is available source mass multiplied by the share. Changing the selected source applies the user-supplied composition to that one source as a declared study assumption. It does not claim that recycling, sorting or compost rejection preserves the raw composition.

`result.source` exposes `stream`, `share`, `availableWetMass`, `effectiveWetMass` and `unit: 't/day'`. `designYear` and `representedDays` are copied from the nested transport result. No source is annualized implicitly. An all-direct network can have a calculated zero transfer load; absent, null, negative or nonfinite source values fail, even with share zero.

The transfer source is a handling quantity that overlaps municipal waste. It must not be added to municipal generation or interpreted as an additional disposal destination.

## Three calculations and the component ledger

The TypeScript wrapper calls the existing `characterizeWaste`, `analyzeElementalComposition` and `analyzeBiodegradability` functions. It preserves their outputs and assumptions. Each component's dry mass from physical characterization is the input to both remaining calculations.

For component wet share `f`, moisture `m`, total selected wet mass `W`, dry elemental fraction `e` and biodegradable fraction `b`:

```text
component wet mass = W × f
water mass = component wet mass × m
dry mass = component wet mass − water mass
element mass = dry mass × e
element kmol/day = element tonnes/day × 1000 / atomic mass (kg/kmol)
biodegradable dry mass = dry mass × b
remaining dry mass = dry mass − biodegradable dry mass
```

The six elemental fractions need not sum to one. The remaining dry mass is retained as **uncharacterized**; it is not automatically ash, inert material, biodegradable matter or a measured seventh element. A positive reference element defines the reported molar ratios. If the reference is absent, `moleRatios` remains null. If nitrogen is absent, the carbon-to-nitrogen mass ratio remains null. These are elemental mole ratios, not a molecular identity or a methane calculation.

Biodegradability is a separate dry-mass allocation. Its biodegradable and remaining fractions are null at zero total dry mass. It does not supply a decay constant, conversion time, methane yield, compost oxidation fraction or plant product yield. Elemental and biodegradability results are parallel views of the same dry mass and must not be added together.

`result.streams` is the ordered component ledger. Every row has:

| Field | Meaning |
| --- | --- |
| `name` | Exact component name |
| `source` | Selected source reference |
| `scope` | Literal `selected-material` |
| `unit` | Literal `t/day` |
| `wetMass`, `waterMass`, `dryMass` | Physical component quantities |
| `elementMasses` | Separate C, H, O, N, S and P masses |
| `uncharacterizedDryMass` | Dry mass outside the six declared elements |
| `biodegradableDryMass`, `remainingDryMass` | Parallel biodegradable allocation |

The checks are wet = water + dry, dry = six elements + uncharacterized, and dry = biodegradable + remaining, within the existing floating-point tolerances. The ledger describes only the selected source. Nested operations and transport results are retained unchanged, including their separate municipal/service/process boundaries and independent route studies.

## Strict boundary and replay states

The parser accepts exact plain data records and bounded dense ordinary arrays. Unknown or missing keys, symbols, inherited instances, getters, sparse/extended arrays, malformed UTF-16, forbidden controls, numeric strings and nonfinite values are rejected. Component names are nonblank after ECMAScript trimming, use at most 160 UTF-16 code units and exclude U+0085. Notes allow at most 2,000 UTF-16 code units. Negative zero is normalized.

Finite physically invalid inputs remain inspectable, but actual replay returns `INVALID` with a null result and the failing stage `physical`, `elemental` or `biodegradability`. Nested missing/invalid states propagate from transport. A valid infeasible transport or compost design can still be `READY`, preserving its original explicit limitations.

Every numerical result is checked recursively, including component rows, molar ratios and carbon-to-nitrogen ratio. A very small positive reference/N mass can otherwise create an infinite ratio despite finite component masses. The wrapper reports elemental calculation failure; it does not serialize infinity as null or retain an earlier successful result. Zero load does not excuse invalid fractions.

The lightweight `materialLoad.ts` and `materialCharacterization.ts` modules provide live validation and replay without importing the full transport/archive runtime. `replayMaterialCharacterization(settings, sources)` can calculate an isolated selected stream from validated live sources. `createMaterialProject(transport, settings, provenance?)` creates the complete connected record.

## Independent Python counterpart and numerical identity

The existing Python SDK has no public counterparts for these three characterization functions. PR10 therefore adds independently implemented private functions in `tools/projects/material_models.py` for archive replay. They use the same published input/output contract, explicit atomic constants and arithmetic order, with independent analytic and conservation tests. No new public SDK export or SDK version is claimed. Existing Python numerical modules remain unchanged.

`materialIdentity.ts` binds the 46 transitive TypeScript calculation/document dependencies after LF normalization. The sorted source map is hashed with SHA-256; the identity file itself is excluded to avoid a circular hash. Any intentional source change requires a coherent identity, contract, schema, fixtures and acceptance update. Python tests separately pin its element and atomic-mass constants to the contract and independently check hand results.

The analytic example uses 100 t/day, with 60% fibre at 20% moisture and 40% organics at 50% moisture. It yields 32 t/day water and 68 t/day dry mass. Declared six-element totals are C 28.2, H 4.08, O 24.4, N 1.08, S 0.34 and P 0.34 t/day: 58.44 characterized and 9.56 uncharacterized. A 50% fibre and 75% organics biodegradability assumption yields 39 biodegradable and 29 remaining dry tonnes/day. These independent balances do not change city disposal, gas or compost chemistry.

See [material-archive.md](material-archive.md) for the V5 format, compatibility and two-way acceptance commands.
