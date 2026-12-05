"""Longitudinal phase allocation and fixed-plan stress testing.

One shared mound, with external slopes only; no internal berms or losses.
"""
from dataclasses import dataclass
from collections.abc import Sequence
from .landfill import LandfillGeometryInput, calculate_landfill_geometry, _years, _get, EPS
from ._validation import nonnegative as nn, finite_number as finite, year, safe_integer
from .errors import ValidationError

@dataclass(frozen=True)
class LandfillPhaseYear:
    year: int
    occupied_volume: float


def _slice(g,start,end):
    start=nn(start,'Start position'); end=nn(end,'End position'); L=g['base_length']; W=g['base_width']; H=g['height']; d=g['setback']
    if end<start or end>L: raise ValidationError('Longitudinal interval outside mound')
    if start==end: return 0.
    if start==0 and end==L: return g['gross_volume']
    cuts=[0.,1.]
    if d>0:
        for p in (start,end,L-start,L-end):
            t=p/d
            if 0<t<1: cuts.append(t)
    cuts.sort()
    def area(t):
        inset=d*t; span=max(0,min(end,L-inset)-max(start,inset)); width=(1-t)*W+t*g['top_width']
        return nn(span*width,'Clipped section area')
    v=0.
    for a,b in zip(cuts,cuts[1:]):
        if a==b: continue
        mean=area(a)/6+area(a+(b-a)/2)*(2/3)+area(b)/6
        v=nn(v+mean*(H*(b-a)),'Longitudinal airspace')
    return v


def landfill_longitudinal_volume(data: LandfillGeometryInput,start: float,end: float) -> float:
    return _slice(calculate_landfill_geometry(data),start,end)


def _position(g,volume):
    v=nn(volume,'Target cumulative volume'); gross=g['gross_volume']; L=g['base_length']
    if v>gross: raise ValidationError('Volume exceeds mound airspace')
    if v==0: return 0.
    if v==gross: return L
    reverse=v>gross/2; target=gross-v if reverse else v; lo=0.; hi=L/2
    for _ in range(110):
        mid=lo+(hi-lo)/2
        if mid==lo or mid==hi: break
        if _slice(g,0,mid)<target: lo=mid
        else: hi=mid
    best=lo if abs(_slice(g,0,lo)-target)<abs(_slice(g,0,hi)-target) else hi
    return L-best if reverse else best


def landfill_position_at_volume(data: LandfillGeometryInput,volume: float) -> float:
    return _position(calculate_landfill_geometry(data),volume)


def landfill_phase_end_years(start_year: int,end_year: int,years_per_phase: int) -> list[int]:
    start=year(start_year); end=year(end_year); n=safe_integer(years_per_phase,'Phase duration',minimum=1)
    if end<start: raise ValidationError('End precedes start')
    return [min(y+n-1,end) for y in range(start,end+1,n)]


def _groups(annual,ends):
    years=_years(annual); masses=[nn(_get(r,'occupied_volume'),'Annual occupied volume') for r in annual]; total=nn(sum(masses),'Total occupied volume')
    if not 1<=len(ends)<=len(years) or ends[-1]!=years[-1]: raise ValidationError('Phase end years must cover full schedule')
    groups=[]; index=0
    for end in ends:
        end=year(end)
        if index>=len(years) or not years[index]<=end<=years[-1]: raise ValidationError('Phase end years must increase within schedule')
        stop=end-years[0]+1
        groups.append((years[index],end,masses[index:stop],nn(sum(masses[index:stop]),'Phase volume'))); index=stop
    return years,total,groups


def _meets(a,b): return a>=b or b-a<=64*EPS*max(a,b)
def _target(v,r): return nn(v+v*r,'Target phase airspace')
def _ratio(a,b): return None if b==0 else finite((a-b)/b,'Reserve ratio')


def calculate_landfill_phases(data: LandfillGeometryInput,annual: Sequence[LandfillPhaseYear],phase_end_years: Sequence[int],target_reserve_fraction: float=0) -> dict:
    years,total,groups=_groups(annual,phase_end_years); reserve=nn(target_reserve_fraction,'Target reserve'); g=calculate_landfill_geometry(data); gross=g['gross_volume']; L=g['base_length']; W=g['base_width']
    basis='demand' if total>0 else 'duration'; weights=[p[3] if total else len(p[2]) for p in groups]; total_weight=total if total else len(years); last=max(i for i,w in enumerate(weights) if w>0)
    rows=[]; cumulative_weight=previous_x=cumulative_design=0.
    for i,(p,w) in enumerate(zip(groups,weights)):
        start,end,masses,required=p; cumulative_weight=nn(cumulative_weight+w,'Cumulative weight'); cumulative_target=gross*min(1,cumulative_weight/total_weight)
        end_x=previous_x if w==0 else L if i==last else _position(g,cumulative_target); start_x=previous_x
        if end_x<start_x or (w>0 and end_x==start_x): raise ValidationError('Phase footprint below resolution')
        design=_slice(g,start_x,end_x); expected=gross*(w/total_weight)
        if w>0 and (design==0 or abs(design-expected)>max(expected*1e-8,gross*128*EPS)): raise ValidationError('Phase capacity cannot be represented accurately')
        previous_x=end_x; cumulative_design=nn(cumulative_design+design,'Cumulative design'); target=_target(required,reserve); length=end_x-start_x
        rows.append(dict(phase=i+1,start_year=start,end_year=end,years=len(masses),start_x=start_x,end_x=end_x,base_length=length,base_area=nn(length*W,'Phase footprint'),required_volume=required,design_volume=design,cumulative_design_volume=cumulative_design,target_volume=target,margin=design-required,reserve_fraction=_ratio(design,required),capacity_adequate=_meets(design,required),target_adequate=_meets(design,target)))
    return dict(geometry=g,allocation_basis=basis,target_reserve_fraction=reserve,start_year=years[0],end_year=years[-1],total_required_volume=total,total_target_volume=_target(total,reserve),total_design_volume=gross,total_base_area=g['base_area'],total_site_area=g['total_site_area'],total_margin=gross-total,actual_reserve_fraction=_ratio(gross,total),capacity_adequate=all(r['capacity_adequate'] for r in rows),target_adequate=all(r['target_adequate'] for r in rows),rows=rows)


def evaluate_landfill_phase_scenario(plan: dict,annual: Sequence[LandfillPhaseYear]) -> dict:
    years,total,groups=_groups(annual,[r['end_year'] for r in plan['rows']])
    if years[0]!=plan['start_year'] or years[-1]!=plan['end_year']: raise ValidationError('Scenario years must match fixed plan')
    rows=[]; gross=plan['total_design_volume']
    for p,phase in zip(groups,plan['rows']):
        start,end,masses,required=p; design=phase['design_volume']; used=0.; shortfall=None
        for y,m in enumerate(masses,start):
            used=nn(used+m,'Cumulative scenario demand')
            if shortfall is None and not _meets(design,used): shortfall=y
        rows.append(dict(phase=phase['phase'],start_year=start,end_year=end,required_volume=required,design_volume=design,margin=design-required,reserve_fraction=_ratio(design,required),capacity_adequate=shortfall is None,target_adequate=_meets(design,_target(required,plan['target_reserve_fraction'])),first_shortfall_year=shortfall))
    return dict(rows=rows,total_required_volume=total,total_design_volume=gross,total_margin=gross-total,actual_reserve_fraction=_ratio(gross,total),aggregate_capacity_adequate=_meets(gross,total),capacity_adequate=all(r['capacity_adequate'] for r in rows),target_adequate=all(r['target_adequate'] for r in rows),first_shortfall_year=next((r['first_shortfall_year'] for r in rows if r['first_shortfall_year'] is not None),None))
