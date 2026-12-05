"""Initial feed mixing, conditioning and screening-level aerobic CHON oxidation.
Wet masses: t/day; moisture wet-basis; elemental fractions dry-basis.
No reaction kinetics, evaporation or measured product-quality predictions.
"""
from dataclasses import dataclass, replace
from collections.abc import Sequence
from ._validation import finite_number, nonnegative, positive, fraction
from .errors import ValidationError


def _finite(*values: float) -> None:
    for value in values:
        finite_number(value, 'Calculated result')


@dataclass(frozen=True)
class CompostMaterial:
    name: str
    wet_mass: float
    moisture_fraction: float
    carbon_fraction: float
    nitrogen_fraction: float


@dataclass(frozen=True)
class AerobicMaterial(CompostMaterial):
    hydrogen_fraction: float
    oxygen_fraction: float
    oxidation_fraction: float


@dataclass(frozen=True)
class CompostComponent:
    name: str
    wet_mass: float
    moisture_fraction: float
    carbon_fraction: float
    nitrogen_fraction: float
    water_mass: float
    dry_mass: float
    carbon_mass: float
    nitrogen_mass: float


@dataclass(frozen=True)
class CompostMixResult:
    components: tuple[CompostComponent,...]
    total_wet_mass: float
    total_water_mass: float
    total_dry_mass: float
    total_carbon_mass: float
    total_nitrogen_mass: float
    moisture_fraction: float | None
    carbon_nitrogen_ratio: float | None
    mass_balance_error: float


def calculate_compost_mix(materials: Sequence[CompostMaterial]) -> CompostMixResult:
    if not materials:
        raise ValidationError('At least one material is required')
    names = set()
    rows = []
    for m in materials:
        if not isinstance(m.name,str) or not m.name.strip() or m.name.strip().lower() in names:
            raise ValidationError('Material names must be unique and non-empty')
        name = m.name.strip()
        names.add(name.lower())
        wet = nonnegative(m.wet_mass,'Wet mass')
        moisture = fraction(m.moisture_fraction,'Moisture')
        c = fraction(m.carbon_fraction,'Carbon')
        n = fraction(m.nitrogen_fraction,'Nitrogen')
        if c+n > 1+1e-12:
            raise ValidationError('Carbon and nitrogen cannot exceed dry mass')
        water = wet*moisture
        dry = wet-water
        rows.append(CompostComponent(name,wet,moisture,c,n,water,dry,dry*c,dry*n))
    wet,water,dry,c,n = (sum(getattr(r,k) for r in rows) for k in ('wet_mass','water_mass','dry_mass','carbon_mass','nitrogen_mass'))
    _finite(wet,water,dry,c,n)
    cn = c/n if n>0 else None
    if cn is not None:
        _finite(cn)
    return CompostMixResult(tuple(rows),wet,water,dry,c,n,water/wet if wet>0 else None,cn,wet-water-dry)


def sakarya_compost_feed(wet_mass: float) -> tuple[CompostMaterial,...]:
    w=nonnegative(wet_mass,'Feed mass')
    return (CompostMaterial('Food',w*(52/70),38/52,.48,.026),
            CompostMaterial('Residual paper',w*(4/70),1.5/14.5,.435,.003),
            CompostMaterial('Ash and others',w*(14/70),.25,.5,.02))


def sakarya_wood_chips(wet_mass: float) -> CompostMaterial:
    return CompostMaterial('Wood chips',nonnegative(wet_mass,'Wood-chip mass'),.2,.495,.002)


@dataclass(frozen=True)
class CompostAmendment:
    name: str
    moisture_fraction: float
    carbon_fraction: float
    nitrogen_fraction: float


@dataclass(frozen=True)
class ConditioningResult:
    feasible: bool
    amendment_mass: float | None = None
    water_mass: float | None = None
    mix: CompostMixResult | None = None
    reason: str | None = None


def _fail(reason: str) -> ConditioningResult:
    return ConditioningResult(False,reason=reason)


def _close(a,b):
    return abs(a-b)<=1e-12*max(abs(a),abs(b))


def _difference(a,b):
    _finite(a,b)
    return 0 if _close(a,b) else a-b


def _material(a: CompostAmendment,mass:float) -> CompostMaterial:
    return CompostMaterial(a.name,mass,a.moisture_fraction,a.carbon_fraction,a.nitrogen_fraction)


def _water_name(feed):
    names={m.name.strip().lower() for m in feed}
    name='Added water'; i=2
    while name.lower() in names:
        name=f'Added water {i}'; i+=1
    return name


def _finish(feed,a,mass,water=0):
    nonnegative(mass,'Amendment mass'); nonnegative(water,'Water mass')
    materials=[*feed,_material(a,mass)]
    if water>0:
        materials.append(CompostMaterial(_water_name(materials),water,1,0,0))
    return ConditioningResult(True,mass,water,calculate_compost_mix(materials))


def _confirm(r,moisture=None,cn=None):
    if not r.feasible:
        return r
    m=r.mix
    if (moisture is not None and (m.moisture_fraction is None or not _close(m.moisture_fraction,moisture))) or (cn is not None and (m.carbon_nitrogen_ratio is None or not _close(m.carbon_nitrogen_ratio,cn))):
        return _fail('Target could not be resolved reliably at the given precision')
    return r


def solve_moisture_target(feed:Sequence[CompostMaterial], amendment:CompostAmendment, target:float) -> ConditioningResult:
    target=fraction(target,'Moisture target')
    initial=calculate_compost_mix([*feed,_material(amendment,0)])
    if initial.total_wet_mass==0:
        return _fail('No incoming feedstock')
    num=_difference(target*initial.total_wet_mass,initial.total_water_mass)
    if num==0:
        return _confirm(_finish(feed,amendment,0),moisture=target)
    den=_difference(amendment.moisture_fraction,target)
    if den==0 or (num>0)!=(den>0):
        return _fail('Target moisture cannot be reached by adding this material')
    return _confirm(_finish(feed,amendment,num/den),moisture=target)


def _cn_balance(initial,amendment,target):
    dry=1-amendment.moisture_fraction
    return (_difference(target*initial.total_nitrogen_mass,initial.total_carbon_mass),
            _difference(dry*amendment.carbon_fraction,target*(dry*amendment.nitrogen_fraction)))


def solve_cn_target(feed:Sequence[CompostMaterial], amendment:CompostAmendment,target:float) -> ConditioningResult:
    target=nonnegative(target,'C/N target')
    initial=calculate_compost_mix([*feed,_material(amendment,0)])
    if initial.total_wet_mass==0:
        return _fail('No incoming feedstock')
    num,den=_cn_balance(initial,amendment,target)
    if num==0:
        if initial.carbon_nitrogen_ratio is not None:
            return _confirm(_finish(feed,amendment,0),cn=target)
        if den==0 and amendment.moisture_fraction<1 and amendment.nitrogen_fraction>0:
            return _fail('C/N is undefined in the feed; any positive addition fits the ratio, so no unique minimum exists')
        return _fail('Target C/N is undefined or cannot be reached by this amendment')
    if den==0 or (num>0)!=(den>0):
        return _fail('Target C/N cannot be reached by adding this material')
    return _confirm(_finish(feed,amendment,num/den),cn=target)


def solve_water_target(feed:Sequence[CompostMaterial],target:float) -> ConditioningResult:
    result=solve_moisture_target(feed,CompostAmendment(_water_name(feed),1,0,0),target)
    return replace(result,water_mass=result.amendment_mass,amendment_mass=0) if result.feasible else result


def solve_joint_targets(feed:Sequence[CompostMaterial],amendment:CompostAmendment,target_moisture:float,target_cn:float) -> ConditioningResult:
    target_moisture=fraction(target_moisture,'Moisture target')
    target_cn=nonnegative(target_cn,'C/N target')
    initial=calculate_compost_mix([*feed,_material(amendment,0)])
    if initial.total_wet_mass==0:
        return _fail('No incoming feedstock')
    num,den=_cn_balance(initial,amendment,target_cn)
    result=solve_cn_target(feed,amendment,target_cn)
    if num==0 and den==0 and initial.moisture_fraction is not None and initial.moisture_fraction>target_moisture and not _close(initial.moisture_fraction,target_moisture):
        result=solve_moisture_target(feed,amendment,target_moisture)
    if not result.feasible:
        return result
    m=result.mix
    if m is None or m.carbon_nitrogen_ratio is None or not _close(m.carbon_nitrogen_ratio,target_cn):
        return _fail('C/N remains undefined or does not meet the target')
    gap=_difference(target_moisture*m.total_wet_mass,m.total_water_mass)
    if gap==0:
        return _confirm(result,target_moisture,target_cn)
    if gap<0:
        return _fail('C/N-corrected mixture is too wet; another dry material or water removal is needed')
    if target_moisture==1:
        return _fail('100% moisture cannot be reached by adding finite water to dry matter')
    return _confirm(_finish(feed,amendment,result.amendment_mass,gap/(1-target_moisture)),target_moisture,target_cn)


@dataclass(frozen=True)
class AerationSettings:
    oxygen_mass_fraction:float=.2315
    air_density:float=1.204
    air_factor:float=2
    delivery_hours:float=24


@dataclass(frozen=True)
class AerationComponent:
    name:str
    wet_mass:float
    dry_mass:float
    oxidation_fraction:float
    oxidized_dry_mass_proxy:float
    carbon_mass:float
    hydrogen_mass:float
    oxygen_mass:float
    nitrogen_mass:float
    oxygen_demand_kmol:float
    oxygen_demand:float
    carbon_dioxide:float
    ammonia:float
    net_reaction_water:float


@dataclass(frozen=True)
class AerationResult:
    components:tuple[AerationComponent,...]
    total_wet_mass:float
    total_dry_mass:float
    oxidized_dry_mass_proxy:float
    oxidized_chon_mass:float
    oxygen_demand_kmol:float
    oxygen_demand:float
    carbon_dioxide:float
    ammonia:float
    net_reaction_water:float
    reaction_mass_balance_error:float
    stoichiometric_air_mass:float
    stoichiometric_air_volume:float
    design_air_mass:float
    design_air_volume:float
    equivalent_hourly_air_volume:float


def calculate_compost_aeration(materials:Sequence[AerobicMaterial],settings:AerationSettings=AerationSettings()) -> AerationResult:
    o2=positive(fraction(settings.oxygen_mass_fraction,'Oxygen fraction'),'Oxygen fraction')
    density=positive(settings.air_density,'Air density')
    factor=finite_number(settings.air_factor,'Air factor')
    hours=positive(settings.delivery_hours,'Delivery hours')
    if factor<1 or hours>24:
        raise ValidationError('Invalid air factor or delivery hours')
    mix=calculate_compost_mix(materials)
    rows=[]
    for m,component in zip(materials,mix.components):
        h=fraction(m.hydrogen_fraction,'Hydrogen'); o=fraction(m.oxygen_fraction,'Oxygen'); ox=fraction(m.oxidation_fraction,'Oxidation')
        if m.carbon_fraction+h+o+m.nitrogen_fraction>1+1e-12:
            raise ValidationError('CHON fractions cannot exceed dry mass')
        proxy=component.dry_mass*ox
        cm,hm,om,nm=(proxy*v for v in (m.carbon_fraction,h,o,m.nitrogen_fraction))
        c,h,o,n=cm/12.01*1000,hm/1.008*1000,om/16*1000,nm/14.01*1000
        raw=c+(h-3*n)/4-o/2
        _finite(c,h,o,n,raw)
        if raw < -1e-12*max(c,h,o,n):
            raise ValidationError(f'Negative oxygen demand for {m.name}: outside the CHON oxidation model')
        kmol=max(0,raw); demand=kmol*32/1000; co2=c*(12.01+2*16)/1000; nh3=n*(14.01+3*1.008)/1000; water=((h-3*n)/2)*(2*1.008+16)/1000
        _finite(demand,co2,nh3,water)
        rows.append(AerationComponent(component.name,m.wet_mass,component.dry_mass,ox,proxy,cm,hm,om,nm,kmol,demand,co2,nh3,water))
    def total(k): return sum(getattr(r,k) for r in rows)
    proxy=total('oxidized_dry_mass_proxy'); chon=sum(total(k) for k in ('carbon_mass','hydrogen_mass','oxygen_mass','nitrogen_mass'))
    kmol,demand,co2,nh3,water=(total(k) for k in ('oxygen_demand_kmol','oxygen_demand','carbon_dioxide','ammonia','net_reaction_water'))
    air=demand/o2; volume=air/density*1000; design_mass=air*factor; design_volume=volume*factor; hourly=design_volume/hours
    balance=chon+demand-co2-nh3-water
    _finite(proxy,chon,kmol,demand,co2,nh3,water,air,volume,design_mass,design_volume,hourly,balance)
    return AerationResult(tuple(rows),mix.total_wet_mass,mix.total_dry_mass,proxy,chon,kmol,demand,co2,nh3,water,balance,air,volume,design_mass,design_volume,hourly)


def sakarya_aerobic_materials(feed_mass:float,wood_mass:float,ash_oxidation:float=.5,wood_oxidation:float=1) -> tuple[AerobicMaterial,...]:
    ash=fraction(ash_oxidation,'Ash oxidation'); wood=fraction(wood_oxidation,'Wood oxidation')
    materials=(*sakarya_compost_feed(feed_mass),sakarya_wood_chips(wood_mass))
    return tuple(AerobicMaterial(m.name,m.wet_mass,m.moisture_fraction,m.carbon_fraction,m.nitrogen_fraction,*v) for m,v in zip(materials,((.064,.376,.82),(.06,.44,.5),(.06,.35,ash),(.06,.443,wood))))
