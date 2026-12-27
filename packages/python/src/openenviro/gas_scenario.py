"""Integrated landfill gas scenario, mirroring gasScenario.ts."""
from dataclasses import dataclass, field, replace
from collections.abc import Sequence
from ._validation import nonnegative, safe_integer
from .errors import ValidationError
from .landfill import _get
from .landfill_gas import BuswellMaterial, LandfillGasWasteYear, calculate_buswell, sakarya_landfill_materials, project_landfill_gas
from .methane import MethaneManagementAssumptions, EnergyRecoveryAssumptions, project_methane_management, project_energy_recovery
from .climate import ClimateAssumptions, ClimateAnnualOverride, ClimateScenario, project_climate_impact, compare_climate_scenarios

@dataclass(frozen=True)
class GasScenarioInput:
    waste: Sequence[LandfillGasWasteYear]
    materials: Sequence[BuswellMaterial]=field(default_factory=lambda:sakarya_landfill_materials(1))
    potential_mode: str='manual'
    methane_potential: float=100
    methane_fraction: float=.5
    decay_rate: float=.05
    post_closure_years: int=50
    management: MethaneManagementAssumptions=MethaneManagementAssumptions()
    collection_start_year: int=2035
    collection_end_year: int=2080
    energy: EnergyRecoveryAssumptions=EnergyRecoveryAssumptions()
    climate: ClimateAssumptions=ClimateAssumptions()
    additional_project_tco2e_per_year: float=0
    additional_baseline_tco2e_per_year: float=0


def calculate_gas_scenario(data: GasScenarioInput) -> dict:
    if data.potential_mode not in ('manual','buswell'): raise ValidationError('Unknown potential source')
    if not 1<=len(data.waste)<=200: raise ValidationError('Provide 1 to 200 annual waste rows')
    post=safe_integer(data.post_closure_years,'Post-closure years',minimum=0,maximum=200)
    ap=nonnegative(data.additional_project_tco2e_per_year,'Additional project emissions'); ab=nonnegative(data.additional_baseline_tco2e_per_year,'Additional baseline emissions')
    potential=calculate_buswell(data.materials)
    if potential['total_wet_mass']<=0: raise ValidationError('Positive representative wet sample required')
    l0=potential['methane_potential'] if data.potential_mode=='buswell' else data.methane_potential
    if data.potential_mode=='buswell' and l0==0 and potential['carbon_dioxide_volume']>0: raise ValidationError('CO2-only Buswell yield cannot be represented by methane-based FOD')
    f=(potential['methane_fraction'] if potential['methane_fraction'] is not None else .5) if data.potential_mode=='buswell' else data.methane_fraction
    gas=project_landfill_gas(data.waste,data.decay_rate,l0,f,_get(data.waste[-1],'year')+post, legacy_R10=True)
    density=data.climate.methane_density_kg_per_m3
    management=project_methane_management(gas['rows'],data.management,data.collection_start_year,data.collection_end_year,methane_density_kg_per_m3=density)
    energy=project_energy_recovery(management['rows'],data.energy,density)
    overrides=tuple(ClimateAnnualOverride(r['year'],additional_project_tco2e=ap,additional_baseline_tco2e=ab) for r in energy['rows'])
    climate=project_climate_impact(energy['rows'],data.climate,overrides)
    sensitivities=compare_climate_scenarios(energy['rows'],tuple(ClimateScenario(name,a,overrides) for name,a in [('Selected GWP',data.climate),('AR6 corrected 2025 GWP100',replace(data.climate,methane_gwp=25.3)),('AR6 corrected 2025 GWP20',replace(data.climate,methane_gwp=74.7)),('No avoided energy emissions',replace(data.climate,electricity_displacement_tco2e_per_mwh=0,heat_displacement_tco2e_per_mwh=0))]))
    rows=[dict(year=g['year'],gas=g,management=e['adjusted_management']['volumes'],energy=e['energy'],climate=c,methane_rerouted_to_flare=e['methane_rerouted_to_flare']) for g,e,c in zip(gas['rows'],energy['rows'],climate['rows'])]
    warnings=[]
    if data.potential_mode=='manual' and l0>potential['methane_potential']+1e-8: warnings.append('Manual L0 exceeds the selected Buswell sample potential on an assumed common gas-volume basis. Review composition and volume conditions.')
    if data.collection_start_year>gas['end_year'] or data.collection_end_year<gas['start_year']: warnings.append('Collection period does not overlap the modeled years.')
    if gas['end_year']==gas['closure_year']: warnings.append('No post-closure years included; the last accepted cohort has not yet contributed to LandGEM generation.')
    if potential['methane_fraction'] is None and data.potential_mode=='buswell': warnings.append('No theoretical CH4/CO2 yield; the FOD output is zero.')
    return dict(potential=potential,gas=gas,energy=energy,climate=climate,rows=rows,sensitivities=sensitivities,warnings=warnings)
