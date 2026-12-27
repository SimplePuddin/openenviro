"""Buswell potential and LandGEM-style annual methane generation.

Volume basis must be consistent: Buswell uses dry gas at 0 C and 1 atm.
Waste is in wet metric tonnes; gas volume is m3, rates m3/year.
"""
from dataclasses import dataclass
from collections.abc import Sequence
from math import exp
from .compost import CompostMaterial, calculate_compost_mix, sakarya_compost_feed
from ._validation import nonnegative as nn, fraction, finite_number as finite, year
from .errors import ValidationError
from .landfill import _years, _get

NORMAL_MOLAR_VOLUME=22.414

@dataclass(frozen=True)
class BuswellMaterial(CompostMaterial):
    hydrogen_fraction: float
    oxygen_fraction: float
    biodegradation_fraction: float


def calculate_buswell(materials: Sequence[BuswellMaterial]) -> dict:
    mix=calculate_compost_mix(materials); rows=[]
    for m,comp in zip(materials,mix.components):
        hf=fraction(m.hydrogen_fraction,'Hydrogen'); of=fraction(m.oxygen_fraction,'Oxygen'); bf=fraction(m.biodegradation_fraction,'Biodegradation')
        if m.carbon_fraction+hf+of+m.nitrogen_fraction>1+1e-12: raise ValidationError('CHON fractions exceed dry mass')
        proxy=comp.dry_mass*bf; cm=proxy*m.carbon_fraction; hm=proxy*hf; om=proxy*of; nm=proxy*m.nitrogen_fraction
        a,b,c,d=cm/12.01*1000,hm/1.008*1000,om/16*1000,nm/14.01*1000
        ch=a/2+b/8-c/4-3*d/8; co=a/2-b/8+c/4+3*d/8; water=a-b/4-c/2+3*d/4
        for v in (a,b,c,d,ch,co,water): finite(v,'Buswell stoichiometry')
        tol=1e-12*max(a,b,c,d)
        if ch< -tol or co< -tol: raise ValidationError(f'Negative gas yield for {m.name}')
        ch=max(0,ch); co=max(0,co); mv=ch*NORMAL_MOLAR_VOLUME; cv=co*NORMAL_MOLAR_VOLUME
        mm=ch*(12.01+4*1.008)/1000; cd=co*(12.01+2*16)/1000; am=d*(14.01+3*1.008)/1000; wd=water*(2*1.008+16)/1000; chon=cm+hm+om+nm
        row=dict(name=comp.name,wet_mass=m.wet_mass,dry_mass=comp.dry_mass,biodegradation_fraction=bf,biodegradable_dry_mass_proxy=proxy,biodegradable_chon_mass=chon,carbon_mass=cm,hydrogen_mass=hm,oxygen_mass=om,nitrogen_mass=nm,carbon_kmol=a,hydrogen_kmol=b,oxygen_kmol=c,nitrogen_kmol=d,methane_kmol=ch,carbon_dioxide_kmol=co,ammonia_kmol=d,water_kmol=water,methane_volume=mv,carbon_dioxide_volume=cv,total_gas_volume=mv+cv,methane_mass=mm,carbon_dioxide_mass=cd,ammonia_mass=am,net_water_demand=wd,reaction_mass_balance_error=chon+wd-mm-cd-am)
        for k,v in row.items():
            if k!='name': finite(v,k)
        rows.append(row)
    keys=('biodegradable_dry_mass_proxy','biodegradable_chon_mass','carbon_kmol','hydrogen_kmol','oxygen_kmol','nitrogen_kmol','methane_kmol','carbon_dioxide_kmol','ammonia_kmol','methane_volume','carbon_dioxide_volume','methane_mass','carbon_dioxide_mass','ammonia_mass','net_water_demand')
    result={k:finite(sum(r[k] for r in rows),k) for k in keys}; wet=mix.total_wet_mass; gas=result['methane_volume']+result['carbon_dioxide_volume']; error=result['biodegradable_chon_mass']+result['net_water_demand']-result['methane_mass']-result['carbon_dioxide_mass']-result['ammonia_mass']
    result.update(total_wet_mass=wet,total_dry_mass=mix.total_dry_mass,total_gas_volume=finite(gas,'Gas volume'),reaction_mass_balance_error=finite(error,'Reaction mass balance'),methane_potential=finite(result['methane_volume']/wet,'Methane potential') if wet else None,carbon_dioxide_potential=finite(result['carbon_dioxide_volume']/wet,'CO2 potential') if wet else None,total_gas_potential=finite(gas/wet,'Gas potential') if wet else None,methane_fraction=result['methane_volume']/gas if gas else None,components=rows)
    return result


def sakarya_landfill_materials(wet_mass: float, ash_biodegradability: float=.5) -> tuple[BuswellMaterial,...]:
    ash=fraction(ash_biodegradability,'Ash biodegradation')
    return tuple(BuswellMaterial(m.name,m.wet_mass,m.moisture_fraction,m.carbon_fraction,m.nitrogen_fraction,h,o,b) for m,(h,o,b) in zip(sakarya_compost_feed(wet_mass),((.064,.376,.82),(.06,.44,.5),(.06,.35,ash))))


@dataclass(frozen=True)
class LandfillGasWasteYear:
    year: int
    annual_landfill: float


def landgem_first_year_factor(decay_rate: float, *, legacy_R10: bool = False) -> float:
    """First contributing year at ages 0.0–0.9, or 0.1–1.0 for archived runs."""
    if type(legacy_R10) is not bool:
        raise ValidationError('Expected boolean legacy_R10')
    start = int(legacy_R10)
    k=nn(decay_rate,'Decay rate'); average=0.
    for j in range(start, start+10): average+=exp(-k*(j/10))/10
    return nn(k*average,'First-year factor')


def project_landfill_gas(waste: Sequence[LandfillGasWasteYear], decay_rate: float, methane_potential: float, methane_fraction: float=.5, end_year: int|None=None, *, legacy_R10: bool = False) -> dict:
    """Generated methane. New runs use FOD-L10/1. Replay FOD-R10/1 explicitly."""
    years=_years(waste); k=nn(decay_rate,'Decay rate'); l0=nn(methane_potential,'Methane potential'); f=fraction(methane_fraction,'Methane fraction')
    if f==0: raise ValidationError('Methane fraction must be positive')
    masses=[nn(_get(r,'annual_landfill'),'Annual mass') for r in waste]; total=nn(sum(masses),'Total accepted mass'); end=year(years[-1]+50 if end_year is None else end_year)
    if end<years[-1]: raise ValidationError('Projection end cannot precede closure')
    ultimate=nn(total*l0,'Ultimate potential'); first=landgem_first_year_factor(k, legacy_R10=legacy_R10); decay=exp(-k); q=cumulative=0.; rows=[]
    for i,y in enumerate(range(years[0],end+1)):
        accepted=masses[i] if i<len(masses) else 0.; previous=masses[i-1] if 0<i<=len(masses) else 0.
        q=nn(q*decay+previous*l0*first,'Annual methane'); gas=nn(q/f,'Total gas'); co=gas-q; cumulative=nn(cumulative+q,'Cumulative methane')
        rows.append(dict(year=y,accepted_mass=accepted,methane_volume=q,carbon_dioxide_volume=co,total_gas_volume=gas,methane_volume_per_hour=q/8760,carbon_dioxide_volume_per_hour=co/8760,total_gas_volume_per_hour=gas/8760,cumulative_methane_volume=cumulative))
    peak=max(rows,key=lambda r:r['methane_volume'])
    return dict(start_year=years[0],closure_year=years[-1],end_year=end,decay_rate=k,methane_potential=l0,methane_fraction=f,total_accepted_mass=total,ultimate_methane_potential=ultimate,first_year_factor=first,annual_decay_factor=decay,cumulative_methane_volume=cumulative,peak=peak if peak['methane_volume']>0 else None,rows=rows)
