"""Annual methane management, CHP energy and emissions accounting.

The generator consumes only processed methane. Unused candidate feed is
rerouted to an assumed adequate flare. All gas uses one reference basis.
"""
from dataclasses import dataclass, asdict, replace, fields
from collections.abc import Sequence, Mapping
from ._validation import nonnegative as nn, positive, fraction, finite_number as finite, year, safe_integer
from .errors import ValidationError
from .landfill import _years, _get

@dataclass(frozen=True)
class MethaneManagementAssumptions:
    collection_fraction: float=.75
    cover_oxidation_fraction: float=.1
    energy_fraction_of_collected: float=.8
    flare_destruction_fraction: float=.99
    energy_destruction_fraction: float=.98


def _management(a):
    for k,v in asdict(a).items(): fraction(v,k)


def _density(d):
    if d is not None: positive(d,'Methane density')


def _mass(flows,density):
    return None if density is None else {k:finite(v/1000*density,k) for k,v in flows.items()}


def calculate_methane_management(methane_volume: float, assumptions: MethaneManagementAssumptions=MethaneManagementAssumptions(), methane_density_kg_per_m3: float|None=None) -> dict:
    q=nn(methane_volume,'Generated methane'); a=assumptions; _management(a); _density(methane_density_kg_per_m3)
    col=q*a.collection_fraction; unc=q-col; ox=unc*a.cover_oxidation_fraction; fug=unc-ox; en=col*a.energy_fraction_of_collected; fl=col-en
    ed=en*a.energy_destruction_fraction; fd=fl*a.flare_destruction_fraction; es=en-ed; fs=fl-fd; destroyed=finite(ed+fd,'Destroyed methane'); slip=finite(es+fs,'Collected slip'); emitted=finite(fug+slip,'Emitted methane'); base=q-q*a.cover_oxidation_fraction; avoided=base-emitted
    volumes=dict(generated_methane=q,collected_methane=col,uncollected_methane=unc,oxidized_methane=ox,fugitive_methane=fug,energy_feed_methane=en,flare_feed_methane=fl,energy_destroyed_methane=ed,flare_destroyed_methane=fd,energy_slip_methane=es,flare_slip_methane=fs,destroyed_methane=destroyed,collected_slip_methane=slip,emitted_methane=emitted,baseline_emitted_methane=base,avoided_methane=avoided)
    return dict(volumes=volumes,mass_tonnes=_mass(volumes,methane_density_kg_per_m3),emitted_fraction=emitted/q if q else None,avoided_fraction_of_baseline=avoided/base if base else None)


@dataclass(frozen=True)
class MethaneManagementChange:
    year: int
    assumptions: Mapping[str,float]


def project_methane_management(gas: Sequence, assumptions: MethaneManagementAssumptions=MethaneManagementAssumptions(), collection_start_year: int|None=None, collection_end_year: int|None=None, changes: Sequence[MethaneManagementChange]=(), methane_density_kg_per_m3: float|None=None) -> dict:
    years=_years(gas); _management(assumptions); _density(methane_density_kg_per_m3)
    start=None if collection_start_year is None else year(collection_start_year); end=None if collection_end_year is None else year(collection_end_year)
    if start is not None and end is not None and end<start: raise ValidationError('Collection end cannot precede start')
    active=assumptions; previous=0; allowed={f.name for f in fields(assumptions)}
    for c in changes:
        y=year(c.year)
        if y<=previous or y>years[-1]: raise ValidationError('Changes must be unique, chronological and not after projection end')
        if set(c.assumptions)-allowed: raise ValidationError('Unknown management assumption')
        active=replace(active,**c.assumptions); _management(active); previous=y
    active=assumptions; idx=0; rows=[]; totals=calculate_methane_management(0,assumptions)['volumes']
    for y,g in zip(years,gas):
        while idx<len(changes) and changes[idx].year<=y:
            active=replace(active,**changes[idx].assumptions); idx+=1
        enabled=(start is None or y>=start) and (end is None or y<=end)
        eff=replace(active,collection_fraction=active.collection_fraction if enabled else 0)
        r=calculate_methane_management(_get(g,'methane_volume'),eff,methane_density_kg_per_m3); v=r['volumes']
        for k in totals: totals[k]=finite(totals[k]+v[k],k)
        rows.append(dict(year=y,collection_active=enabled,effective_assumptions=asdict(eff),**r,collected_methane_per_hour=v['collected_methane']/8760,energy_feed_methane_per_hour=v['energy_feed_methane']/8760,emitted_methane_per_hour=v['emitted_methane']/8760,cumulative_emitted_methane=totals['emitted_methane']))
    peak=max(rows,key=lambda r:r['volumes']['emitted_methane']); base=totals['baseline_emitted_methane']
    return dict(start_year=years[0],end_year=years[-1],rows=rows,totals=totals,total_mass_tonnes=_mass(totals,methane_density_kg_per_m3),peak_emissions=peak if peak['volumes']['emitted_methane']>0 else None,avoided_fraction_of_baseline=totals['avoided_methane']/base if base else None)


@dataclass(frozen=True)
class EnergyRecoveryAssumptions:
    methane_lhv_mj_per_m3: float=35.9
    electrical_efficiency: float=.35
    thermal_recovery_efficiency: float=.40
    useful_heat_fraction: float=.50
    parasitic_fraction: float=.05
    availability_fraction: float=.90
    methane_destruction_fraction: float=.98
    installed_capacity_kw: float|None=4000
    electricity_price_per_mwh: float|None=80
    useful_heat_price_per_mwh: float|None=20
    variable_cost_per_gross_mwh: float|None=15
    fixed_annual_cost: float|None=200000


def _energy(a):
    positive(a.methane_lhv_mj_per_m3,'Methane LHV')
    for key in ('electrical_efficiency','thermal_recovery_efficiency','useful_heat_fraction','parasitic_fraction','availability_fraction','methane_destruction_fraction'): fraction(getattr(a,key),key)
    positive(a.electrical_efficiency,'Electrical efficiency')
    if a.electrical_efficiency+a.thermal_recovery_efficiency>a.methane_destruction_fraction+1e-12: raise ValidationError('Energy efficiencies exceed methane destruction fraction')
    for k in ('installed_capacity_kw','electricity_price_per_mwh','useful_heat_price_per_mwh','variable_cost_per_gross_mwh','fixed_annual_cost'):
        if getattr(a,k) is not None: nn(getattr(a,k),k)


def calculate_energy_recovery(energy_feed_methane: float, assumptions: EnergyRecoveryAssumptions=EnergyRecoveryAssumptions()) -> dict:
    q=nn(energy_feed_methane,'Candidate methane'); a=assumptions; _energy(a)
    lhv=nn(a.methane_lhv_mj_per_m3/3.6,'LHV'); yield_=positive(lhv*a.electrical_efficiency,'Electrical yield'); hours=8760*a.availability_fraction; online=q*a.availability_fraction
    available=nn(online*yield_,'Available electricity'); cap=available if a.installed_capacity_kw is None else nn(a.installed_capacity_kw*hours,'Annual capacity'); gross=min(available,cap); processed=min(online,gross/yield_); destroyed=processed*a.methane_destruction_fraction
    fuel=nn(processed*lhv,'Fuel energy'); gm=gross/1000; aux=gm*a.parasitic_fraction; net=gm-aux; heat=fuel/1000*a.thermal_recovery_efficiency; useful=heat*a.useful_heat_fraction
    er=nn(net*(a.electricity_price_per_mwh or 0),'Electricity revenue'); hr=nn(useful*(a.useful_heat_price_per_mwh or 0),'Heat revenue'); revenue=nn(er+hr,'Revenue'); cost=nn(gm*(a.variable_cost_per_gross_mwh or 0)+(a.fixed_annual_cost or 0),'Operating cost'); required=nn(q/8760*yield_,'Required capacity'); avg=gross/8760
    return dict(energy_feed_methane=q,online_methane=online,processed_methane=processed,offline_methane=q-online,capacity_limited_methane=online-processed,unprocessed_methane=q-processed,destroyed_methane=destroyed,methane_slip=processed-destroyed,lhv_kwh_per_m3=lhv,operating_hours=hours,required_gross_capacity_kw=required,gross_online_power_kw=nn(gross/hours,'Online power') if hours else None,gross_average_power_kw=avg,net_average_power_kw=net/8760*1000,capacity_factor=avg/a.installed_capacity_kw if a.installed_capacity_kw is not None and a.installed_capacity_kw>0 else None,fuel_energy_mwh=fuel/1000,gross_electricity_mwh=gm,parasitic_electricity_mwh=aux,net_electricity_mwh=net,recovered_heat_mwh=heat,useful_heat_mwh=useful,unutilized_heat_mwh=heat-useful,unconverted_fuel_energy_mwh=max(0,fuel/1000-gm-heat),electricity_revenue=er,heat_revenue=hr,total_revenue=revenue,operating_cost=cost,operating_margin=revenue-cost)


def calculate_integrated_energy_recovery(generated_methane: float, management: MethaneManagementAssumptions, assumptions: EnergyRecoveryAssumptions=EnergyRecoveryAssumptions(), methane_density_kg_per_m3: float|None=None) -> dict:
    original=calculate_methane_management(generated_methane,management,methane_density_kg_per_m3)['volumes']; e=calculate_energy_recovery(original['energy_feed_methane'],assumptions); collected=original['collected_methane']
    adjusted=replace(management,energy_fraction_of_collected=e['processed_methane']/collected if collected else 0,energy_destruction_fraction=assumptions.methane_destruction_fraction)
    return dict(energy=e,adjusted_assumptions=asdict(adjusted),adjusted_management=calculate_methane_management(generated_methane,adjusted,methane_density_kg_per_m3),methane_rerouted_to_flare=e['unprocessed_methane'])


def project_energy_recovery(management: Sequence[dict], assumptions: EnergyRecoveryAssumptions=EnergyRecoveryAssumptions(), methane_density_kg_per_m3: float|None=None) -> dict:
    years=_years(management); _energy(assumptions); _density(methane_density_kg_per_m3); rows=[]
    keys=('processed_methane','gross_electricity_mwh','parasitic_electricity_mwh','net_electricity_mwh','useful_heat_mwh','total_revenue','operating_cost'); totals=dict.fromkeys((*keys,'methane_rerouted_to_flare','emitted_methane','operating_margin'),0.)
    for y,m in zip(years,management):
        r=calculate_integrated_energy_recovery(m['volumes']['generated_methane'],MethaneManagementAssumptions(**m['effective_assumptions']),assumptions,methane_density_kg_per_m3)
        values={k:r['energy'][k] for k in keys}; values.update(methane_rerouted_to_flare=r['methane_rerouted_to_flare'],emitted_methane=r['adjusted_management']['volumes']['emitted_methane'])
        for k,v in values.items(): totals[k]=nn(totals[k]+v,k)
        totals['operating_margin']=totals['total_revenue']-totals['operating_cost']; rows.append(dict(year=y,**r,cumulative_net_electricity_mwh=totals['net_electricity_mwh']))
    peak=max(rows,key=lambda r:r['energy']['net_electricity_mwh'])
    return dict(rows=rows,totals=totals,peak=peak if peak['energy']['net_electricity_mwh']>0 else None)
