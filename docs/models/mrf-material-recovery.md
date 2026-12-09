# E02: explicit serial material recovery and potential product value

Model ID: `conceptual-serial-mrf-v1`, model version `1.0.0`.

The implementation is a bounded conceptual mass balance for an explicitly declared material recovery facility (MRF). It calculates processing capacity, component routing, products, named other outflows, terminal capacity bypass and final reject. A separate function estimates gross potential product value from supplied market assumptions. Neither function supplies equipment performance, current prices, chemical transformations or automatic recycling eligibility.

Implementations: [TypeScript](../../packages/core/src/mrf.ts), [source identity](../../packages/core/src/mrfIdentity.ts), [Python](../../packages/python/src/openenviro/mrf.py). The TypeScript public functions are `calculateMrf` and `estimateMrfRevenue`; Python exposes `calculate_mrf` and `estimate_mrf_revenue`. Python dictionary fields use snake_case; element symbols remain literal `C`, `H`, `O`, `N`, `S`, `P` in both languages.

## Source role and evidence boundary

The primary contextual reference is the US EPA *Handbook: Material Recovery Facilities for Municipal Solid Waste*, EPA/625/6-91/031, September 1991, [EPA NEPIS full text](https://nepis.epa.gov/Exe/ZyPURL.cgi?Dockey=30004DDZ.TXT), consulted 2026-12-09. Section 2.3.2 explains component mass balances and the need to distinguish receiving and processing schedules. Sections 2.6.1–2.6.2 discuss availability and facility capacity; Section 2.7 discusses product markets. These sections support explicitly recording the corresponding assumptions. The numerical equations below are this implementation's declared conceptual contract. Historical costs, composition tables, recovery rates, availability schedules and market observations from the handbook are **not** model defaults or current evidence.

Evidence consists of independent synthetic arithmetic, conservation checks, boundary tests and agreement between two language implementations. No equipment trial, field calibration, independent engineering sign-off, regulatory approval or published equipment benchmark is claimed. Parity can reveal implementation disagreement; it does not establish that the supplied assumptions describe a real plant.

## Required input and units

Every numeric field is required, including explicit zeros. Missing, null, booleans, numeric strings and nonfinite values are rejected by the scientific engine. Additional unknown fields, including cycle/recirculation configuration, are rejected.

| Field group | Meaning and unit | Bounds |
| --- | --- | --- |
| `periodDays` | Duration represented by all input material totals, days | Greater than zero and at most 366; fractional days allowed |
| `components` | Ordered fresh-feed component material ledgers | 1–30 components, unique literal IDs |
| `stages` | Serial processing stages | 1–8 stages, unique literal IDs |
| `capacityTonnesPerHour` | Declared wet-feed processing rate, metric tonnes/hour | Finite, nonnegative |
| `operatingHours` | Scheduled processing hours in this period, before availability adjustment | 0 through `24 * periodDays` |
| `availabilityFraction` | Fraction of scheduled hours available for processing | 0–1 |
| Stage `products` | Explicit product streams | 1–8 per stage; product IDs unique across the facility |
| `targetComponentIds` | Declared target components for product metrics | Nonempty unique subset of known component IDs |
| Product and named-other `allocations` | Fraction of each **processed** component directed to that stream | Every component in exact feed order, each fraction 0–1; combined fraction at most one |

IDs are opaque, nonblank text of at most 160 UTF-16 units, with ASCII control characters rejected. Names are preserved literally, including surrounding spaces or BOM; the model does not trim, translate, normalize or match names heuristically. Ordering is part of the coefficient contract. Changing the feed ordering without updating every allocation is invalid.

All material quantities are **metric tonnes per represented period**. The `periodDays` field is a time bound, not a hidden mass multiplier. A caller converting a t/day material stream must multiply every material quantity by its explicitly chosen period days before calling the core. Calendar-year projection and selection of a municipal source are project-layer operations, not extra assumptions within this engine.

### Parallel material ledgers

Each component supplies wet mass $W$, water $H$, dry matter $D$, six dry element masses $E_e$, uncharacterized dry matter $U$, biodegradable dry matter $B$ and remaining dry matter $R$:

$$W=H+D,\qquad D=\sum_{e\in\{C,H,O,N,S,P\}}E_e+U,\qquad D=B+R.$$

The chemical symbol H within the element map is distinct from water mass. Elemental and biodegradability partitions are **parallel descriptions of the same dry matter**. Adding their totals together would double count material. Uncharacterized dry matter is not labeled ash. No elemental or biodegradability composition is inferred from a component name.

The validator allows a relative discrepancy of `1e-9` in supplied ledger identities to accommodate the existing characterized-material arithmetic. This tolerance has no absolute floor: a zero wet mass cannot hide a nonzero dry or water amount. The engine carries the supplied values; it does not silently rebalance or replace measured fields. All derived values must remain finite; a positive multiplication or ratio below binary64 resolution is rejected rather than reported as a physical zero.

## Capacity and serial routing

For stage $s$, let $q_s$ be declared capacity in tonnes/hour, $h_s$ scheduled hours and $a_s$ availability. Available hours and wet capacity are:

$$h_s^{available}=h_sa_s,\qquad K_s=q_sh_s^{available}.$$

Let $F_{s,i,k}$ be incoming amount of ledger field $k$ in component $i$, and $F_s^{wet}=\sum_i F_{s,i,wet}$. With positive feed, the processed fraction is:

$$f_s=\frac{\min(F_s^{wet},K_s)}{F_s^{wet}}.$$

Processed component amount is $T_{s,i,k}=f_sF_{s,i,k}$. Capacity bypass is $F_{s,i,k}-T_{s,i,k}$. The same share applies to every component and every material field: capacity congestion does not selectively remove moisture, metals or contaminants. With zero feed, processed material is zero and `processedFraction` is null.

For each product $p$, supplied fraction $r_{s,p,i}$ yields:

$$P_{s,p,i,k}=r_{s,p,i}T_{s,i,k}.$$

The named other outflow has its own explicit fraction $o_{s,i}$. The remaining processed residue is:

$$J_{s,i,k}=T_{s,i,k}-\sum_pP_{s,p,i,k}-o_{s,i}T_{s,i,k}.$$

Only $J_s$ becomes the next stage's feed. Every capacity bypass remains a terminal outflow. The final stage's processed residue becomes the final-reject stream. There is no storage, rework, recirculation, topology solver or implicit blending of bypass back into processing. A product with allocation zero remains explicitly present; an all-other scenario uses declared zero product allocations and an other allocation of one.

Unused capacity is capacity less actual processed wet tonnes. Capacity utilization divides processed wet tonnes by capacity; it is null when capacity is zero. Capacity is potential throughput, so additional capacity never fabricates material. Stage and facility balance errors are the signed incoming minus outgoing values for **every ledger field**, both in aggregate and per component. Only binary64 roundoff of up to `16 * Number.EPSILON` is tolerated in routing-sum and remainder arithmetic.

All terminal streams, including zeros, have stable references `JSON.stringify([kind, stageId, id])`. Within each stage their order is declared products, other outflow and capacity bypass; final reject is appended last. Downstream routing must select these exact references explicitly.

## Product metrics

For a product's explicit target-component set, let $P^t$ be target wet mass in the product, $P$ all wet product mass, $F_0^t$ corresponding target wet mass in original fresh feed, and $T_s^t$ target wet mass actually processed at that stage:

$$\text{purity}=P^t/P,\qquad\text{target recovery}=P^t/F_0^t,\qquad\text{processed recovery}=P^t/T_s^t.$$

Each is null when its denominator is zero. Purity says nothing about a purchaser's full specification; target recovery is not interchangeable with purity. `productYieldFraction` is all declared product wet tonnes divided by original feed wet tonnes. It is not automatically a recycling rate, saleable yield or avoided landfill fraction.

## Potential gross product value

`estimateMrfRevenue` takes the complete process input and recalculates its actual products. It does not accept a caller-invented product result. Pricing requires:

- An explicit three-uppercase-letter currency label; this is a declared unit, not an ISO currency database or conversion service.
- A real Gregorian `YYYY-MM-DD` observation/assumption date.
- Source kind `SYNTHETIC`, `ASSUMPTION`, `PUBLISHED` or `MEASURED`, and a nonblank citation up to 2000 UTF-16 units.
- Exactly one row for every declared product, in global product order, with marketed fraction $m_p\in[0,1]$ and finite signed price $v_p$ **per wet product tonne**.

For produced wet tonnes $P_p$:

$$M_p=m_pP_p,\qquad U_p=P_p-M_p,\qquad V_p=M_pv_p,\qquad V=\sum_pV_p.$$

Negative prices explicitly represent negative material value. Zero production, zero marketed fraction and zero price are valid, but do not excuse missing pricing inputs. The result reports produced, marketed and unmarketed wet tonnes separately. Marketed fraction affects the value calculation only: unsold product remains in the physical product stream and is not automatically sent to landfill. Gross potential value excludes operating/capital costs, financing, taxes, logistics, subsidies, disposal savings, currency conversion and future prices.

## Independent analytical example and verification

The [ten reference vectors](mrf-reference-vectors.json) are synthetic arithmetic created for this implementation. They are not the EPA handbook's numerical examples. In the main case, 60 t of paper and 40 t of plastic meet a stage with $10\times10\times0.8=80$ t capacity. Processed component masses are 48 and 32 t. Explicit product fractions 0.75 and 0.125 yield 36+4=40 t product, with purity 0.9, fresh-feed target recovery 0.6 and processed target recovery 0.75. Other outflow is 10 t, processed reject 30 t, and terminal capacity bypass 20 t.

A second stage processes only half the 30 t reject, emits 6 t plastic product and 3 t other, bypasses 15 t and retains 6 t final reject. Facility totals close as 46+13+35+6=100 t. The value vector markets 30 t of the first product at +25 and 3 t of the second at −10, for 720 declared currency units. Thirteen product tonnes remain unmarketed without changing the mass balance.

Source verification commands:

```sh
node --test packages/core/tests/mrf.test.ts
PYTHONPATH=packages/python/src python -B -m unittest discover -s packages/python/tests -p test_mrf.py
python -B tools/science/mrf_parity.py --report validation/mrf-parity.json
```

The parity tool also accepts `--python-root` and `--core-entry` to evaluate actual installed packages. It calls real language engines, adapts field naming only, compares every returned numeric field and checks agreed rejection boundaries. Canonical model identity hashes the LF-normalized TypeScript source; it is content identity, not a signature, field validation or certification. Existing PR12 model identities and numerical solvers remain unchanged.
