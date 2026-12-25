# Scientific model register

Scope: implementation baseline `4ce9a24d5d1abb1cf66c279c66fc3cca6c5428c5c8bd6e964cd887b24a9044bb` (web v0.5.0-alpha.2). This register describes the implementation, not a new standard or a certification. Source links refer to the actual engineering modules. [References](references.md) distinguish direct checks, context and unresolved source provenance.

PR12 adds the explicitly identified [E01 conceptual water/leachate model](leachate-water-balance.md) below. Its assumptions and evidence are separate from the original baseline; existing numerical solvers are unchanged.

PR13 adds the explicitly identified [E02 conceptual serial MRF model](mrf-material-recovery.md), with declared component routing, time/capacity bounds and separate potential product value. Its evidence does not replace the assumptions or identities of existing models.

PR33A adds a candidate [project-bound connected material network](connected-material-network.md), composing accepted routing and serial MRF engines without chemical transformations, annualization or archive mutation.

PR43N adds the [oe-life-cycle/1 model record](../development/PR43N_INVENTORY.md) for the reviewed city inventory, regional coefficients and conditional climate contributions.

PR43O adds the [oe-residual-investment/1 model record](../development/PR43O_DISPATCH.md) for common residuals, dated investment, competing objectives and fixed dispatch policies.

PR43P adds the [oe-regional-haul/1 model record](../development/PR43P_REGIONAL.md) for offline regional profiles, siting exclusions, directed return trips and separate fleet requirements.

PR43Q adds the [oe-cell-report/1 model record](../development/PR43Q_REPORT.md) for a dated terrain grid, cell quantities and selected investment with independent annual and geometric checks.

## Evidence vocabulary

- **Regression:** code matches recorded software expectations.
- **Parity:** two language implementations agree; shared assumptions may be wrong.
- **Analytical:** dimensional/stoichiometric derivation or a conservation identity is checked.
- **Published comparison:** an explicitly named external value was compared; agreement or discrepancy is recorded separately.
- **Field/independent review:** measured data or a named independent reviewer with documented scope; not yet established for these models.

| Model group | Implementation | Evidence status / important limitation |
| --- | --- | --- |
| Population | [population](../../packages/core/src/population.ts) | Regression; two-point extrapolation, no demographic forecast validation |
| Waste and allocation | [waste](../../packages/core/src/waste.ts), [allocation](../../packages/core/src/wasteAllocation.ts), [annual landfill waste](../../packages/core/src/landfillWaste.ts) | Analytical balances/parity; observed local rates and reject assumptions need provenance |
| Composition | [characterization](../../packages/core/src/wasteCharacterization.ts), [elemental](../../packages/core/src/elementalComposition.ts), [biodegradability](../../packages/core/src/biodegradability.ts) | Analytical balances; default material table permissions and representative measurements open |
| Fleet | [HCS](../../packages/core/src/hcs.ts), [SCS](../../packages/core/src/scs.ts), [transfer](../../packages/core/src/transfer.ts), [economics](../../packages/core/src/fleetEconomics.ts) | Regression/parity, published diesel constant check; course equations and route/time parameters need review |
| Compost | [mix](../../packages/core/src/compostMix.ts), [conditioning](../../packages/core/src/compostConditioning.ts), [aeration](../../packages/core/src/compostAeration.ts), [facility](../../packages/core/src/compostFacility.ts), [windrow](../../packages/core/src/windrowGeometry.ts) | Analytical/parity; no process kinetics, microbiology calibration, site layout approval or fan design |
| Landfill | [capacity](../../packages/core/src/landfillCapacity.ts), [geometry](../../packages/core/src/landfillGeometry.ts), [sizing](../../packages/core/src/landfillSizing.ts), [phases](../../packages/core/src/landfillPhases.ts) | Analytical/parity; no geotechnical, liner, settlement, drainage or permit validation |
| Gas potential | [Buswell](../../packages/core/src/buswell.ts) | CHON stoichiometric balance; no measured BMP/yield or substrate suitability validation |
| Gas generation | [LandGEM-style](../../packages/core/src/landfillGas.ts) | Published comparison **open discrepancy**, see [example](landgem-reference.md); no EPA certification |
| Methane and energy | [management](../../packages/core/src/methaneManagement.ts), [CHP](../../packages/core/src/energyRecovery.ts) | Analytical/parity; no site measurements, equipment curves or regulatory compliance |
| Climate | [climate](../../packages/core/src/climateImpact.ts) | Published corrected GWP constants checked; no verified inventory or carbon credit |
| E01 water and leachate | [TypeScript](../../packages/core/src/leachate.ts), [Python](../../packages/python/src/openenviro/leachate.py), [equations and primary sources](leachate-water-balance.md) | Independent hand calculations, conservation and parity; explicit period bucket, not HELP; no inferred treatment efficiencies, field calibration or discharge approval |
| E02 material recovery | [TypeScript](../../packages/core/src/mrf.ts), [Python](../../packages/python/src/openenviro/mrf.py), [equations and primary source](mrf-material-recovery.md) | Independent hand calculations, complete parallel material balances and parity; explicit serial routes and capacity bypass; no inferred separation performance, recirculation, market eligibility or current prices |
| E04 waste-to-energy | [TypeScript](../../packages/core/src/wasteToEnergy.ts), [Python](../../packages/python/src/openenviro/waste_to_energy.py), [scope and equations](waste-to-energy.md) | Synthetic hand cases, parity, conservation and detached replay; no field/permit validation or plant integration |
| Integrated city | [scenario](../../packages/core/src/cityScenario.ts), [comparison](../../packages/core/src/scenarioComparison.ts) | Composition of these models; inherits every input and model limitation |

## Calculation conventions

### Population and daily waste

For historical observations $(t_0,P_0)$ and $(t_b,P_b)$, $K=(P_b-P_0)/(t_b-t_0)$ persons/year, $r=(P_b/P_0)^{1/(t_b-t_0)}-1$ per year. At $t\ge t_b$, the arithmetic result is $P_b+K(t-t_b)$; geometric is $P_b(1+r)^{t-t_b}$. Years and historical populations must be safe integers; the model rejects negative arithmetic and non-finite results. Waste $Q=Pq/1000$ metric tonnes/day with $q$ kg/person/day. A year is a model calendar label; gas hourly equivalents use 8,760 h/year. Avoid conflating daily averages, operating-day loads and annual totals.

### Material flow and composition

With wet input $Q$, recycling fraction $r$, compost fraction of residual $c$, and compost reject fraction $j$: $R=Qr$, $F=(Q-R)c$, $J=Fj$, $D=Q-R-F$, $L=D+J$, $C=F-J$. The integrated route balance is $Q=R+C+L$; retained compost-route mass is not finished compost product mass. The simple `allocateWaste` model does not model rejects. For a component mass $m$ and wet-basis moisture $w$, water $mw$, dry matter $m(1-w)$; elemental mass is dry mass times dry-basis elemental fraction. Moles use consistent atomic masses (tonnes to kg, kg/kmol). Biodegradable dry fraction is an input proxy, not a kinetic constant.

### Fleet

HCS: one loaded container per trip. SCS: one bin per location and planned uniform trip loads, with a potentially partial final trip. Time coefficients, payload utilization, shift and off-route fractions are explicit inputs; trips and vehicles are whole counts. Do not interpret these algorithms as road-network optimization. Annual fuel combines route distance, consumption per 100 km and extra per-trip consumption. Annual costs include straight-line capital allowance, crew, fuel and maintenance; no discounting, financing or lifecycle analysis. EPA 2025 diesel CO2 factor is 10.21 kg/US gal (converted with 3.785411784 L/US gal), not full lifecycle CO2e.

### Composting

Wet mixture moisture is total water/total wet mass; elemental C/N is total carbon/total nitrogen (not average of feedstock ratios). For target moisture $w_t$ and amendment moisture $w_a$, solve the no-reaction balance $x(w_a-w_t)=w_t M-W$ for nonnegative wet amendment $x$, with original wet and water masses $M,W$. The conditioning solver also supports C/N and joint targets within feasible bounds. The theoretical oxygen requirement for oxidized CHON moles $a,b,c,d$ is $a+(b-3d)/4-c/2$ mol O2, assuming nitrogen becomes NH3. Air demand divides oxygen mass by dry-air oxygen mass fraction and then density; practical aeration requires separate engineering data. Windrow cross section, length, bulk density, retention periods, lane spacing and support allowances determine conceptual volume/area; no surveyed footprint, losses or field process calibration is implied by the 3D view.

### Landfill capacity and geometry

Waste airspace is accepted tonnes divided by compacted density (t/m3); cover is a fraction of waste volume. Occupied airspace is waste plus cover; design reserve is a separate allowance, not consumed material. For a conceptual rectangular mound with base length $L$, width $W$, height $H$, and H:V slope $s$, the horizontal area at $z$ is $(L-2sz)(W-2sz)$. Integrating from 0 to $H$ gives $LWH-s(L+W)H^2+4s^2H^3/3$, when sections remain nonnegative. The implementation uses exact quadratic integration via Simpson's rule. Annual geometry is an equivalent occupied volume/elevation; no survey terrain or settlement. Zero slope is mathematical only, not a stable landfill wall design.

### Buswell and first-order methane

For biodegradable CHON moles $a,b,c,d$, methane $a/2+b/8-c/4-3d/8$, carbon dioxide $a/2-b/8+c/4+3d/8$, ammonia $d$, signed reaction-water demand $a-b/4-c/2+3d/4$. Default dry gas molar volume is 22.414 m3/kmol at 0 C and 1 atm. Negative gas yields are rejected beyond numerical tolerance. Biodegradable fraction uniformly scales dry elements; sulfur, biomass, dissolved gas and reaction feasibility are excluded.

The current LandGEM-style first-order recurrence is $Q_y=Q_{y-1}e^{-k}+M_{y-1}L_0 k(\sum_{j=1}^{10}e^{-kj/10}/10)$, where $M$ is wet Mg, $k$ is year^-1 and $L_0$ m3 CH4/Mg. Output is annual modeled methane in m3/year, not captured gas, actual emissions or an exact continuous integral. Methane volume fraction determines total CH4+CO2 volume, not methane production. The EPA comparison exposes an unresolved 0.1-year indexing difference, so this convention is stated explicitly rather than advertised as EPA-equivalent.

### Methane management, CHP and climate

Generation, collection, oxidation, destruction, slip and unprocessed methane must balance without counting unprocessed methane as destroyed. Fuel energy = processed methane volume times LHV, converted from MJ to kWh by dividing by 3.6. Electrical and thermal efficiencies, availability, capacity and parasitic load are scenario inputs; uniform annual supply and no storage are simplifying assumptions. Climate uses methane mass (gas volume times a consistent density), then GWP on the chosen time horizon. Direct emissions and displacement are separate quantities; the latter depends on a stated counterfactual. Biogenic CO2 is excluded from the modeled climate indicator; additional project/baseline emissions are explicit inputs. The corrected 2025 AR6 non-fossil methane values are 74.7 (20-year) and 25.3 (100-year); their uncertainty is not propagated by a point-value calculation.

### E01 water and constituent accounting

The new period bucket uses explicit precipitation, rainfall-runoff fraction, supplied ET demand limited by available water, external water, absolute storage capacity, period drainage fraction and collection fraction. Permanent surface ids preserve stored m³ when area or active/closed state changes. Monthly and annual assumptions are not rescaled; actual Gregorian days bound treatment operating duration. Constituent loads are independently calculated as mg/L × m³ / 1000 in kg, with volume-weighted aggregate concentrations. Generic treatment accounts for explicit capacity, bypass, water recovery, concentrate and residual mass partition; it does not destroy or transform pollutants. The complete contract, equations, source roles and limitations are in the [E01 model document](leachate-water-balance.md).

## Review requirement

The equations here are an implementation-oriented summary. Check the linked source for exact validation, field names and boundary conditions. Source inputs, units and applicability need independent review before use in a real engineering decision. Do not infer that every calculation in a group is validated by one published constant or case. See [review checklist](review-and-archive.md).

### E03 independent anaerobic digestion screening

See [AD model contract, equations and limitations](anaerobic-digestion.md) and [independent reference vectors](ad-reference-vectors.json). This separate conceptual model does not imply a complete connected plant or biological validation.

PR15 adds a [V8 portable AD project replay contract](../architecture/ad-project.md): explicit source attachment, conflict checks and independent TypeScript/Python replay. It does not change the AD scientific formulas or imply external validation.

### E04 V9 waste-to-energy project replay

See the [WtE model and scientific limits](waste-to-energy.md) and [V9 project contract](../architecture/wte-project.md). V9 combines detached daily screenings only; previous archive and model identities remain unchanged.

### E04.03 distinct thermal conversion screenings

See [separate pyrolysis and gasification model contracts](thermal-conversion.md) and [synthetic reference vectors](thermal-reference-vectors.json). These explicitly declared product and agent ledgers are separate from the complete-oxidation model. They do not predict yields, equipment performance or operating conditions. Detached thermal JSON replay does not add a new project archive version or annual allocation.

- [Common facility network V1](facility-network.md): detached daily gross-mass routing and explicit thermal record adapter, candidate SDK; not full material/energy network or external scientific acceptance.

- [Project-bound material routing preview](project-material-routing.md): accepted read-only V5 component allocation with separate wet/water/dry, six-element and parallel biodegradability balances; not an applied facility graph.
