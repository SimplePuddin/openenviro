"""Conceptual windrow geometry, capacity, steady-state sizing and yield.
Volumes m3, areas m2, bulk density wet t/m3, flows wet t/day.
No equipment clearance, stability or marketable product certification.
"""
from dataclasses import dataclass
from math import atan2, pi
from ._validation import finite_number, nonnegative, positive, fraction, safe_integer
from .errors import ValidationError
from .fleet import _ceil


def _finite(*values):
    for value in values:
        finite_number(value,'Calculated result')


@dataclass(frozen=True)
class WindrowGeometryInput:
    base_width:float=4.5
    top_width:float=1.5
    height:float=2
    length:float=50
    aisle_width:float=3
    end_clearance:float=6


@dataclass(frozen=True)
class WindrowGeometryResult:
    shape:str
    cross_section_area:float
    volume:float
    pitch:float
    module_length:float
    module_area:float
    footprint_area:float
    side_angle_degrees:float
    footprint_fraction:float


def calculate_windrow_geometry(p:WindrowGeometryInput=WindrowGeometryInput()) -> WindrowGeometryResult:
    b=positive(p.base_width,'Base width'); t=nonnegative(p.top_width,'Top width'); h=positive(p.height,'Height'); l=positive(p.length,'Length'); a=nonnegative(p.aisle_width,'Aisle'); e=nonnegative(p.end_clearance,'End clearance')
    if t>b: raise ValidationError('Top width exceeds base width')
    shape='triangular' if t==0 else 'rectangular' if t==b else 'trapezoidal'
    cross=(b/2+t/2)*h; volume=cross*l; pitch=b+a; ml=l+2*e; area=pitch*ml; footprint=b*l
    for v in (cross,volume,pitch,ml,area,footprint): positive(v,'Geometry result')
    angle=atan2(h,(b-t)/2)*180/pi; ff=footprint/area
    positive(ff,'Footprint fraction')
    return WindrowGeometryResult(shape,cross,volume,pitch,ml,area,footprint,angle,ff)


@dataclass(frozen=True)
class WindrowCapacityInput:
    geometry:WindrowGeometryInput
    bulk_density:float
    required_volume:float


@dataclass(frozen=True)
class WindrowCapacityResult:
    geometry:WindrowGeometryResult
    bulk_density:float
    required_volume:float
    required_mass:float
    mass_per_windrow:float
    count:int
    provided_volume:float
    provided_mass:float
    spare_volume:float
    pad_area:float
    total_footprint_area:float
    pad_area_ha:float
    utilization:float|None


def calculate_windrow_capacity(p:WindrowCapacityInput) -> WindrowCapacityResult:
    d=positive(p.bulk_density,'Bulk density'); v=nonnegative(p.required_volume,'Required volume'); g=calculate_windrow_geometry(p.geometry)
    mp=g.volume*d; rm=v*d; count=0 if v==0 else max(1,_ceil(v/g.volume))
    positive(mp,'Mass per windrow'); _finite(rm)
    if v>0: positive(rm,'Required mass')
    pv=count*g.volume; pm=count*mp; area=count*g.module_area; fp=count*g.footprint_area; spare=max(0,pv-v)
    _finite(pv,pm,area,fp,spare)
    if count>0:
        for x in (pv,pm,area): positive(x,'Capacity result')
    return WindrowCapacityResult(g,d,v,rm,mp,count,pv,pm,spare,area,fp,area/10000,None if count==0 else min(1,v/pv))


@dataclass(frozen=True)
class CompostYieldInput:
    conditioned_wet_mass:float
    initial_moisture_fraction:float=.55
    dry_solids_loss_fraction:float=.4
    product_moisture_fraction:float=.4


@dataclass(frozen=True)
class CompostYieldResult:
    initial_dry_solids:float
    initial_water:float
    remaining_dry_solids:float
    apparent_dry_solids_loss:float
    gross_wet_product:float
    product_water:float
    net_water_removal:float
    net_water_addition:float
    apparent_water_removal:float
    total_input:float
    total_output:float
    mass_balance_error:float
    gross_product_yield:float|None
    achieved_product_moisture:float|None


def calculate_compost_yield(p:CompostYieldInput) -> CompostYieldResult:
    f=nonnegative(p.conditioned_wet_mass,'Feed'); m=fraction(p.initial_moisture_fraction,'Moisture'); loss=fraction(p.dry_solids_loss_fraction,'Solids loss'); pm=fraction(p.product_moisture_fraction,'Product moisture')
    if pm==1: raise ValidationError('Product moisture must be below 100%')
    ds=f*(1-m); iw=f-ds; remain=ds*(1-loss); lost=ds-remain; product=remain/(1-pm); pw=product-remain; removal=iw-pw; addition=max(0,-removal); removed=max(0,removal); ti=f+addition; to=product+lost+removed; balance=ti-to; yield_=product/f if f>0 else None
    _finite(ds,iw,remain,lost,product,pw,removal,ti,to,balance)
    if yield_ is not None: _finite(yield_)
    if (f>0 and m<1 and ds==0) or (ds>0 and loss<1 and remain==0): raise ValidationError('Solids mass below numeric precision')
    return CompostYieldResult(ds,iw,remain,lost,product,pw,removal,addition,removed,ti,to,balance,yield_,pm if product>0 else None)


@dataclass(frozen=True)
class CompostFacilityInput(CompostYieldInput):
    bulk_density:float=.55
    active_days:float=30
    curing_days:float=30
    volume_reduction_fraction:float=.4
    support_area_fraction:float=.3
    geometry:WindrowGeometryInput=WindrowGeometryInput()
    curing_geometry:WindrowGeometryInput|None=None


@dataclass(frozen=True)
class CompostPadResult:
    geometry:WindrowGeometryResult
    required_volume:float
    count:int
    provided_volume:float
    spare_volume:float
    pad_area:float
    pad_area_ha:float
    utilization:float|None


@dataclass(frozen=True)
class CompostFacilityResult:
    daily_active_volume:float
    daily_curing_volume:float
    active:CompostPadResult
    curing:CompostPadResult
    processing_area:float
    support_area:float
    total_area:float
    total_area_ha:float
    total_windrows:int
    total_required_volume:float
    total_provided_volume:float
    product:CompostYieldResult


def _pad(g,d,v):
    r=calculate_windrow_capacity(WindrowCapacityInput(g,d,v))
    return CompostPadResult(r.geometry,r.required_volume,r.count,r.provided_volume,r.spare_volume,r.pad_area,r.pad_area_ha,r.utilization)


def calculate_compost_facility(p:CompostFacilityInput) -> CompostFacilityResult:
    f=nonnegative(p.conditioned_wet_mass,'Feed'); d=positive(p.bulk_density,'Bulk density'); a=positive(p.active_days,'Active days'); c=nonnegative(p.curing_days,'Curing days'); r=fraction(p.volume_reduction_fraction,'Volume reduction'); s=nonnegative(p.support_area_fraction,'Support fraction')
    product=calculate_compost_yield(p)
    da=f/d; dc=da*(1-r); av=da*a; cv=dc*c
    _finite(da,dc,av,cv)
    if (f>0 and (da<=0 or av<=0)) or (da>0 and r<1 and dc<=0) or (dc>0 and c>0 and cv<=0): raise ValidationError('Volume below numeric precision')
    active=_pad(p.geometry,d,av); curing=_pad(p.curing_geometry if p.curing_geometry is not None else p.geometry,1,cv)
    pa=active.pad_area+curing.pad_area; sa=pa*s; ta=pa+sa; count=safe_integer(active.count+curing.count,'Total windrows',minimum=0); req=av+cv; provided=active.provided_volume+curing.provided_volume
    _finite(pa,sa,ta,req,provided)
    return CompostFacilityResult(da,dc,active,curing,pa,sa,ta,ta/10000,count,req,provided,product)
