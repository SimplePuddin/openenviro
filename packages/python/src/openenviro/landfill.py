"""Planning-level landfill airspace and geometry, ported from the TS core.

Mass in metric tonnes, volume in m3, area in m2. Results are fresh dictionaries
with snake_case keys; optional or undefined ratios use None.
"""
from dataclasses import dataclass, asdict, replace
from math import atan2, ceil, degrees, hypot, sqrt
from sys import float_info
from collections.abc import Sequence
from ._validation import nonnegative as nn, positive, finite_number as finite, safe_integer, year, MAX_SAFE_INTEGER
from .errors import ValidationError

EPS = float_info.epsilon


def _product(a, b, label):
    v = nn(a*b, label)
    if a > 0 and b > 0 and v == 0:
        raise ValidationError(f'{label} is below numerical resolution')
    return v


def _get(row, key):
    return row[key] if isinstance(row, dict) else getattr(row, key)


def _years(rows):
    if not 1 <= len(rows) <= 9999:
        raise ValidationError('Provide a non-empty annual schedule')
    years = [year(_get(r, 'year')) for r in rows]
    if any(b != a+1 for a,b in zip(years, years[1:])):
        raise ValidationError('Years must be consecutive and chronological')
    return years


@dataclass(frozen=True)
class LandfillCapacityInput:
    annual_landfill: float
    compacted_density: float
    cover_fraction_of_waste_volume: float


@dataclass(frozen=True)
class LandfillCapacityYear(LandfillCapacityInput):
    year: int


def calculate_landfill_capacity(data: LandfillCapacityInput) -> dict:
    m = nn(data.annual_landfill, 'Accepted waste mass')
    d = positive(data.compacted_density, 'Compacted waste density')
    c = nn(data.cover_fraction_of_waste_volume, 'Cover-to-waste volume ratio')
    w = nn(m/d, 'Compacted waste volume')
    if m > 0 and w == 0:
        raise ValidationError('Waste volume is below numerical resolution')
    cover = _product(w,c,'Cover soil volume')
    occupied = nn(w+cover,'Occupied airspace')
    return dict(annual_landfill=m, compacted_density=d, cover_fraction_of_waste_volume=c,
                waste_volume=w, cover_volume=cover, occupied_volume=occupied,
                cover_fraction_of_occupied_volume=cover/occupied if occupied else None)


def calculate_landfill_capacity_schedule(inputs: Sequence[LandfillCapacityYear], reserve_fraction: float=0, available_airspace: float|None=None) -> dict:
    years = _years(inputs)
    reserve = nn(reserve_fraction,'Design reserve ratio')
    available = None if available_airspace is None else nn(available_airspace,'Available airspace')
    m=w=c=0.0; rows=[]
    for y, inp in zip(years, inputs):
        r=calculate_landfill_capacity(inp)
        m=nn(m+r['annual_landfill'],'Cumulative mass'); w=nn(w+r['waste_volume'],'Cumulative waste volume'); c=nn(c+r['cover_volume'],'Cumulative cover volume')
        rows.append(dict(year=y,**r,cumulative_mass=m,cumulative_waste_volume=w,cumulative_cover_volume=c,cumulative_occupied_volume=nn(w+c,'Cumulative occupied volume')))
    occupied=rows[-1]['cumulative_occupied_volume']; rv=_product(occupied,reserve,'Reserve volume'); target=nn(occupied+rv,'Target airspace')
    om=None if available is None else available-occupied; tm=None if available is None else available-target
    return dict(start_year=years[0],end_year=years[-1],rows=rows,total_landfill_mass=m,waste_volume=w,cover_volume=c,occupied_volume=occupied,reserve_fraction=reserve,reserve_volume=rv,target_airspace=target,available_airspace=available,occupied_airspace_margin=om,target_airspace_margin=tm,capacity_adequate=None if om is None else om>=0,target_adequate=None if tm is None else tm>=0,actual_reserve_fraction=None if available is None or occupied==0 else finite((available-occupied)/occupied,'Actual reserve fraction'))


@dataclass(frozen=True)
class LandfillGeometryInput:
    base_length: float=1040
    base_width: float=720
    height: float=20
    side_slope: float=3
    support_area_fraction: float=.25


def _dimensions(data):
    L=positive(data.base_length,'Base length'); W=positive(data.base_width,'Base width'); H=positive(data.height,'Height'); s=nn(data.side_slope,'Slope'); support=nn(data.support_area_fraction,'Support area fraction')
    limit=positive(min(L,W)/2,'Half base span'); raw=_product(s,H,'Setback')
    if raw-limit>4*EPS*limit:
        raise ValidationError('Height and slope exceed base span')
    d=min(raw,limit)
    return dict(base_length=L,base_width=W,height=H,side_slope=s,support_area_fraction=support,setback=d,top_length=nn(L-2*d,'Top length'),top_width=nn(W-2*d,'Top width'))


def _section(d,z):
    z=nn(z,'Elevation'); H=d['height']
    if z>H: raise ValidationError('Elevation exceeds mound height')
    f=z/H; L=(1-f)*d['base_length']+f*d['top_length']; W=(1-f)*d['base_width']+f*d['top_width']
    return dict(elevation=z,length=L,width=W,area=_product(L,W,'Horizontal section area'))


def landfill_section_at_height(data: LandfillGeometryInput,elevation: float) -> dict:
    return _section(_dimensions(data),elevation)


def _integrate(d,lower,upper):
    a0=_section(d,lower)['area']; a1=_section(d,upper)['area']
    if upper<lower: raise ValidationError('Upper elevation precedes lower elevation')
    if upper==lower: return 0.0
    h=upper-lower; am=_section(d,lower+h/2)['area']
    mean=positive(a0/6+am*(2/3)+a1/6,'Mean section area')
    return _product(h,mean,'Integrated airspace')


def landfill_volume_between_heights(data: LandfillGeometryInput,lower: float,upper: float) -> float:
    return _integrate(_dimensions(data),lower,upper)


def landfill_volume_below_height(data: LandfillGeometryInput,elevation: float) -> float:
    return landfill_volume_between_heights(data,0,elevation)


def calculate_landfill_geometry(data: LandfillGeometryInput) -> dict:
    d=_dimensions(data); H=d['height']; base=_section(d,0)['area']; top=_section(d,H)['area']; mid=_section(d,H/2)['area']; gross=_integrate(d,0,H)
    support=_product(base,d['support_area_fraction'],'Support area'); slant=positive(hypot(H,d['setback']),'Slant height')
    lateral=nn(sum(_product(d[k],slant,'Lateral area') for k in ('base_length','top_length','base_width','top_width')),'Lateral area')
    return dict(**d,base_area=base,top_area=top,mid_area=mid,gross_volume=gross,support_area=support,total_site_area=nn(base+support,'Site area'),slant_height=slant,lateral_area=lateral,exposed_surface_area=nn(lateral+top,'Exposed area'),slope_angle_degrees=degrees(atan2(1,d['side_slope'])))


def calculate_landfill_lifts(data: LandfillGeometryInput,lift_height: float) -> dict:
    d=_dimensions(data); h=positive(lift_height,'Nominal lift height'); q=finite(d['height']/h,'Lift count')
    nearest=round(q); snapped=nearest if nearest>0 and abs(q-nearest)<=4*EPS*max(1,q) else q
    count=max(1,ceil(snapped))
    if count>10000: raise ValidationError('Maximum supported lift count is 10000')
    rows=[]
    for i in range(count):
        lo=i*h; hi=d['height'] if i==count-1 else min(d['height'],(i+1)*h)
        rows.append(dict(lift=i+1,lower_elevation=lo,upper_elevation=hi,thickness=positive(hi-lo,'Lift thickness'),lower_area=_section(d,lo)['area'],upper_area=_section(d,hi)['area'],volume=_integrate(d,lo,hi),cumulative_volume=_integrate(d,0,hi)))
    return dict(nominal_lift_height=h,count=count,rows=rows,gross_volume=_integrate(d,0,d['height']))


@dataclass(frozen=True)
class LandfillSizingInput:
    occupied_volume: float
    height: float=20
    side_slope: float=3
    aspect_ratio: float=1040/720
    reserve_fraction: float=0
    support_area_fraction: float=0
    dimension_increment: float=0
    max_site_area: float|None=None


def _round_up(value,increment,snap):
    q=finite(value/increment,'Dimension grid')
    if q>MAX_SAFE_INTEGER: raise ValidationError('Dimension grid exceeds limits')
    nearest=round(q); on_grid=snap and nearest>0 and abs(q-nearest)<=4*EPS*max(1,q)
    units=max(1,nearest if on_grid else ceil(q))
    if not snap and units*increment<value: units+=1
    safe_integer(units,'Dimension grid',minimum=1)
    return positive(units*increment,'Rounded dimension')


def calculate_landfill_sizing(data: LandfillSizingInput) -> dict:
    v=nn(data.occupied_volume,'Occupied volume'); h=positive(data.height,'Height'); s=nn(data.side_slope,'Slope'); r=positive(data.aspect_ratio,'Aspect ratio'); reserve=nn(data.reserve_fraction,'Reserve'); support=nn(data.support_area_fraction,'Support'); inc=nn(data.dimension_increment,'Increment'); limit=None if data.max_site_area is None else nn(data.max_site_area,'Maximum site area')
    rv=nn(v*reserve,'Reserve volume'); target=nn(v+rv,'Target airspace'); common=dict(**asdict(data),reserve_volume=rv,target_airspace=target)
    if target==0:
        return dict(**common,continuous_geometry=None,geometry=None,minimum_geometry_governs=False,gross_volume=0,total_site_area=0,achieved_aspect_ratio=None,occupied_margin=0,target_margin=0,actual_reserve_fraction=None,target_adequate=True,site_area_adequate=None if limit is None else True)
    longer=positive(r if r>=1 else 1/r,'Normalized aspect ratio'); setback=nn(s*h,'Setback')
    if s>0 and setback==0: raise ValidationError('Setback below numerical resolution')
    lo=nn(2*setback,'Minimum span')
    def at(short):
        long=positive(short*longer,'Long span')
        return calculate_landfill_geometry(LandfillGeometryInput(long if r>=1 else short,short if r>=1 else long,h,s,support))
    minimum=at(lo) if lo>0 else None
    governs=minimum is not None and minimum['gross_volume']>=target
    if governs: continuous=minimum
    else:
        high=positive(lo+positive(sqrt(target)/sqrt(h)/sqrt(longer),'Sizing span'),'Upper span'); upper=at(high)
        for _ in range(8):
            if upper['gross_volume']>=target: break
            high=positive(high*2,'Upper span'); upper=at(high)
        if upper['gross_volume']<target: raise ValidationError('Cannot bracket target airspace')
        for _ in range(100):
            mid=lo+(high-lo)/2
            if mid==lo or mid==high: break
            candidate=at(mid)
            if candidate['gross_volume']>=target: high=mid; upper=candidate
            else: lo=mid
        continuous=upper
    g=continuous
    if inc>0:
        def rounded(snap): return calculate_landfill_geometry(LandfillGeometryInput(_round_up(continuous['base_length'],inc,snap),_round_up(continuous['base_width'],inc,snap),h,s,support))
        g=rounded(True)
        if g['gross_volume']<target: g=rounded(False)
    if g['gross_volume']<target: raise ValidationError('Insufficient target airspace')
    margin=g['gross_volume']-v
    return dict(**common,continuous_geometry=continuous,geometry=g,minimum_geometry_governs=governs,gross_volume=g['gross_volume'],total_site_area=g['total_site_area'],achieved_aspect_ratio=positive(g['base_length']/g['base_width'],'Achieved aspect ratio'),occupied_margin=margin,target_margin=g['gross_volume']-target,actual_reserve_fraction=nn(margin/v,'Actual reserve'),target_adequate=True,site_area_adequate=None if limit is None else g['total_site_area']<=limit)


def compare_landfill_sizing_heights(data: LandfillSizingInput, heights: Sequence[float]) -> dict:
    if not 1<=len(heights)<=200 or len(set(heights))!=len(heights): raise ValidationError('Provide 1 to 200 distinct heights')
    rows=[calculate_landfill_sizing(replace(data,height=h)) for h in heights]
    return dict(rows=rows,smallest_site=min((r for r in rows if r['site_area_adequate'] is not False),key=lambda r:(r['total_site_area'],r['height']),default=None))


def landfill_fill_height(data: LandfillGeometryInput,volume: float) -> float:
    d=calculate_landfill_geometry(data); v=nn(volume,'Fill volume'); h=d['height']
    if v==0: return 0.0
    if v>=d['gross_volume']: return h
    lo=0.; hi=h
    for _ in range(100):
        mid=lo+(hi-lo)/2
        if mid==lo or mid==hi: break
        if _integrate(d,0,mid)<v: lo=mid
        else: hi=mid
    return hi
