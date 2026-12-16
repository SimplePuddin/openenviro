# PR42I - fixed-design commissioning and annual allocation

## Purpose and boundaries

The optional local Scientific Studio can stage a complete declared physical
alternative from the accepted portfolio accounting comparison. Each route keeps
its material, reviewed process settings, effective capacity and receiving fates.
Original shares are not imposed on the optimized allocation. No mixing,
variable sizing, retirement, transfer or live project mutation is performed.
All outlet fates must be explicitly allocated to their declared compatible
receiving groups; the groups are screening envelopes, not permits or verified
site acceptance. The existing upstream pre-decay residual plan is unchanged.

The model supports 1-50 contiguous represented years and up to five fixed
candidate facilities. For route k and year t, x[k,t] is annual wet tonnes and
z[k,t] is binary commissioning at the start of the year. The sum of z for a
route is at most one, with zeros outside its explicit allowed year window.
Throughput cannot exceed the active route capacity times represented days;
combined material use cannot exceed its issued inventory. Raw disposal is
actual remaining residual (not an avoided upstream credit). Shared receiving
limits include declared output yields and raw residual. No unresolved outlet
mass can enter the optimizer. All mass and receiving quantities are tonnes.

Each route's explicitly reviewed existing process model supplies physical
outlet, external input and fossil WtE factors per wet tonne. Coefficients must
be consistent across positive represented years. Every positive optimized
annual allocation is independently recalculated through the original physical
SDK on its corresponding issued year; replay must satisfy capacity, material,
receiving, physical closure and cost/climate checks. No independent source
record is issued for the internal single-year replay.

## Financial and climate accounting

Use the same real EUR price year, freight factors, discount rate and declared
process/receiving factors as the staged accounting design. Initial investment
and explicitly declared periodic replacements are paid at the start of the
year. A replacement occurs at each declared interval after commissioning
within the horizon. Fixed operating charges apply every active year, even
with zero throughput. Variable, receiving and freight expenses occur at the
end of the year. Embodied initial and replacement emissions and declared
operating emissions are undiscounted; modeled fossil WtE CO2 is included once.
No sales, avoided emissions, salvage, equipment retirement, post-horizon
costs or inferred replacement data are included. A zero is an explicit
user declaration. Cost and climate are gross residual-subsystem totals, not
complete city lifecycle costs or full LCA.

Minimize gross present cost or declared climate subject to optional lifetime
cost/climate maxima and processed mass minimum. SciPy/HiGHS solves the bounded
MILP with a 30 second time limit and relative gap threshold. Nonoptimal or
infeasible results issue no plan; even an optimal solver result must pass
independent physical and monetary reconciliation. The reported relative gap
belongs to the solver objective without constant raw residual terms. This is
an optimum of the declared fixed-design model, not a global facility sizing
or real-world investment guarantee.

## Evidence and compatibility

The planner has its own bounded record storage, source and implementation
hashes (including physical and accounting inputs), exact query checksum and
settings-only reopen requiring fresh consent. Stale study and missing issued
references are refused before lookup. Read-only evidence verification works
without importing NumPy/SciPy; solving requires the pinned environment.
The old 59 Studio tests and 45 real browser tasks remain mandatory. Add 11
planner tests, six actual browser tasks, nine locale/viewport observations,
two screenshots and an independently checked actual downloaded planner record.
The browser fixture constrains all five routes to the last year and requires
18,250 wet tonnes, yielding a known commissioning, physical and financial
oracle. All earlier PWA byte, capacity, compatibility and CI gates remain.
Preparation tests do not assert native, candidate CI, field or human scientific
acceptance. Product revenue, actual variable capacity sizing, uncertainties,
licensed GIS, provider and external reference acceptance remain separate.
