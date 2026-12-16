# PR42F: bounded thermal process review

Scientific Studio adds a WtE alternative to the existing one-component pre-decay residual review. It calls the existing Python `calculate_waste_to_energy` SDK; no solver or public API changes. No live write or second owner. Compost and AD remain separate alternatives, with their original code and record fingerprints unchanged.

## Physical and decision boundaries

The selected issued plan defines annual available wet component mass, moisture and dry CHONSCl. The user declares dry lower heating value (MJ/kg dry), dry ash fraction (must close dry mass to unity), fossil share of carbon, minimum wet-feed LHV, effective wet-feed capacity (t/day), excess air, recovered energy split, reagent and auxiliaries per wet tonne, and ash capture. All assumptions require explicit provenance and consent. The optional Food example is synthetic, not a measured material. Below-minimum/nonpositive wet LHV and insufficient reagent refuse the entire alternative; no auxiliary fuel model is assumed. Capacity-limited processed mass, unselected mass and bypass are exclusive. Air and reagent inputs and all wet stack gas, dust, bottom ash and dry air-pollution-control (APC) residues reconcile. Electricity, heat, auxiliary electricity and unused energy close the LHV ledger. Fossil and biogenic CO2 remain separate physical quantities, not a complete climate inventory.

Solid output fractions specify intended treatment and disposal only; the remainder is unresolved. Fractions above unity are rejected. Declared treatment is not verified recycling; declared disposal is not a receiving-site acceptance or available capacity assertion. No landfill substitution, avoided costs, energy revenue, greenhouse gas or regulatory credit is added to the accepted baseline. Pyrolysis/gasification need declared product-specific mass, element and energy yields; compost/digestate fate and integrated system credits are still open.

## Record and UI

`oe-science-wte/1` binds the exact study, plan, material, profile, archive, review, project revision, site and adapter/SDK bytes. SHA-256 detects corruption, not authenticity; import restores only query settings and requires fresh consent and calculation. No result claim from a file is trusted. The same local Studio panel displays locked material properties, editable synthetic assumptions with units, grouped lifetime totals and annual ledger in EN/TR/DE. Existing process APIs and old biological records retain their scope. The per-issued-study process limit is six (previous four), still capped at 16 per session lifetime. PWA source remains frozen.

## Verification

Preserve 29 scientific, 10 profile, 28 prior Studio tests and every prior gate. Add eight exact WtE cases, five actual browser tasks, nine additional viewport/locale layouts, one screenshot and a checked WtE download. Independent fixture equations verify the 25-year Food alternative (365,000 wet tonnes, 12,848 t bottom ash, 4,815.445111 t APC residue, 151,713,466.666667 kWh net electricity). Assert input identities, no baseline mutation, annual mass and energy closure, fate allocation, rejection and fresh replay. No independent field or human acceptance is asserted. Full locked Windows/Linux native and CI acceptance and PWA byte match remain mandatory.
