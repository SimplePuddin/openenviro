"""Climate screening port of climateImpact.ts, not a certified inventory.

Biogenic methane only. Energy displacement is a separate counterfactual
benefit; biogenic CO2 is excluded and additional emissions are explicit.
"""
from dataclasses import dataclass, asdict, replace
from collections.abc import Sequence
from ._validation import nonnegative as nn, positive, finite_number as finite, year
from .errors import ValidationError
from .landfill import _years, EPS

# Retain the factors used by the existing TS engine for reproducibility.
BIOGENIC_METHANE_GWP = {'ar6_corrected_2025': {'years20':74.7,'years100':25.3}, 'ar6_published_2021': {'years20':79.7,'years100':27.0}}

@dataclass(frozen=True)
class ClimateAssumptions:
    methane_density_kg_per_m3: float=.716
    methane_gwp: float=25.3
    electricity_displacement_tco2e_per_mwh: float=.4
    heat_displacement_tco2e_per_mwh: float=0

@dataclass(frozen=True)
class ClimateFlows:
    generated_methane: float
    emitted_methane: float
    baseline_emitted_methane: float
    net_electricity_mwh: float
    useful_heat_mwh: float
    additional_project_tco2e: float=0
    additional_baseline_tco2e: float=0


def _climate(a):
    positive(a.methane_density_kg_per_m3,'Methane density'); positive(a.methane_gwp,'Methane GWP')
    nn(a.electricity_displacement_tco2e_per_mwh,'Electricity displacement'); nn(a.heat_displacement_tco2e_per_mwh,'Heat displacement')


def calculate_climate_impact(flows: ClimateFlows, assumptions: ClimateAssumptions=ClimateAssumptions()) -> dict:
    a=assumptions; f=flows; _climate(a); generated=nn(f.generated_methane,'Generated methane')
    def bound(v,label):
        v=nn(v,label)
        if v>generated and v-generated>generated*(8*EPS): raise ValidationError('Methane emissions cannot exceed generation')
        return min(v,generated)
    emitted=bound(f.emitted_methane,'Emitted methane'); baseline=bound(f.baseline_emitted_methane,'Baseline methane'); elec=nn(f.net_electricity_mwh,'Net electricity'); heat=nn(f.useful_heat_mwh,'Useful heat'); ap=nn(f.additional_project_tco2e,'Other project emissions'); ab=nn(f.additional_baseline_tco2e,'Other baseline emissions')
    def mass(v): return nn(v/1000*a.methane_density_kg_per_m3,'Methane mass')
    gm,em,bm=mass(generated),mass(emitted),mass(baseline)
    direct=nn(em*a.methane_gwp,'Direct methane CO2e'); bc=nn(bm*a.methane_gwp,'Baseline methane CO2e'); e=nn(elec*a.electricity_displacement_tco2e_per_mwh,'Avoided electricity emissions'); h=nn(heat*a.heat_displacement_tco2e_per_mwh,'Avoided heat emissions'); avoided=nn(e+h,'Avoided energy'); pe=nn(direct+ap,'Project emissions'); be=nn(bc+ab,'Baseline emissions'); reduction=be-pe
    return dict(generated_methane_tonnes=gm,emitted_methane_tonnes=em,baseline_methane_tonnes=bm,avoided_methane_tonnes=bm-em,direct_methane_tco2e=direct,baseline_methane_tco2e=bc,avoided_methane_tco2e=bc-direct,electricity_avoided_tco2e=e,heat_avoided_tco2e=h,avoided_energy_tco2e=avoided,additional_project_tco2e=ap,additional_baseline_tco2e=ab,project_emissions_tco2e=pe,baseline_emissions_tco2e=be,emissions_reduction_tco2e=reduction,net_climate_benefit_tco2e=finite(reduction+avoided,'Net climate benefit'),methane_reduction_fraction=(baseline-emitted)/baseline if baseline else None)


@dataclass(frozen=True)
class ClimateAnnualOverride:
    year: int
    electricity_displacement_tco2e_per_mwh: float|None=None
    heat_displacement_tco2e_per_mwh: float|None=None
    additional_project_tco2e: float|None=None
    additional_baseline_tco2e: float|None=None


def project_climate_impact(energy: Sequence[dict], assumptions: ClimateAssumptions=ClimateAssumptions(), annual_overrides: Sequence[ClimateAnnualOverride]=()) -> dict:
    a=assumptions; _climate(a); years=_years(energy); overrides={}
    for o in annual_overrides:
        y=year(o.year)
        if y<years[0] or y>years[-1] or y in overrides: raise ValidationError('Override year must be unique and in projection')
        overrides[y]=o
    totals=calculate_climate_impact(ClimateFlows(0,0,0,0,0),a); del totals['methane_reduction_fraction']; rows=[]
    for y,r in zip(years,energy):
        o=overrides.get(y,ClimateAnnualOverride(y)); eff=replace(a,**{k:getattr(o,k) for k in ('electricity_displacement_tco2e_per_mwh','heat_displacement_tco2e_per_mwh') if getattr(o,k) is not None})
        v=r['adjusted_management']['volumes']; e=r['energy']; result=calculate_climate_impact(ClimateFlows(v['generated_methane'],v['emitted_methane'],v['baseline_emitted_methane'],e['net_electricity_mwh'],e['useful_heat_mwh'],0 if o.additional_project_tco2e is None else o.additional_project_tco2e,0 if o.additional_baseline_tco2e is None else o.additional_baseline_tco2e),eff)
        for k in totals: totals[k]=finite(totals[k]+result[k],k)
        rows.append(dict(year=y,**result,effective_assumptions=asdict(eff),cumulative_net_climate_benefit_tco2e=totals['net_climate_benefit_tco2e']))
    peak=max(rows,key=lambda r:r['net_climate_benefit_tco2e']); base=totals['baseline_methane_tonnes']; totals['methane_reduction_fraction']=totals['avoided_methane_tonnes']/base if base else None
    return dict(rows=rows,totals=totals,peak_benefit=peak if peak['net_climate_benefit_tco2e']>0 else None)

@dataclass(frozen=True)
class ClimateScenario:
    name: str
    assumptions: ClimateAssumptions
    annual_overrides: tuple[ClimateAnnualOverride,...]=()


def compare_climate_scenarios(energy: Sequence[dict], scenarios: Sequence[ClimateScenario]) -> list[dict]:
    if not 1<=len(scenarios)<=100: raise ValidationError('Provide 1 to 100 sensitivity scenarios')
    names=set(); rows=[]
    for s in scenarios:
        name=s.name.strip()
        if not name or name in names: raise ValidationError('Scenario names must be unique and nonempty')
        names.add(name); p=project_climate_impact(energy,s.assumptions,s.annual_overrides)
        rows.append(dict(name=name,assumptions=asdict(s.assumptions),totals=p['totals'],peak_benefit_year=None if p['peak_benefit'] is None else p['peak_benefit']['year']))
    return rows
