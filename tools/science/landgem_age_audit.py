#!/usr/bin/env python3
"""Independent high-precision time-grid diagnostic; never changes the production solver."""
import argparse
import json
import math
from decimal import Decimal, localcontext
from pathlib import Path

D = Decimal
SOURCE = 'EPA-600/R-05/047, May 2005, Example 2, printed page 14'
SOURCE_URL = 'https://nepis.epa.gov/Exe/ZyPURL.cgi?Dockey=P1009C8L.TXT'
NEWER_SOURCE = 'https://www.epa.gov/land-research/landfill-gas-emissions-model-landgem'
CASES = (('run1',1940,2019,25860000,5000),('run2',2020,2020,1662000,500),('combined',1940,2020,27520000,5000))


def check(condition, message):
    if not condition:
        raise ValueError(message)


def compare_grid(waste, year, k, l0):
    """Independent direct 10-node sums and continuous integral, in m3/year for a one-year interval.

    `waste` is an iterable of (acceptance year, Mg). No same/future-year
    contribution is included. The three results use identical cohorts.
    """
    k, l0 = D(str(k)), D(str(l0))
    check(k.is_finite() and l0.is_finite() and k >= 0 and l0 >= 0, 'Invalid parameters')
    check(type(year) is int, 'Invalid calculation year')
    with localcontext() as ctx:
        ctx.prec = 50
        right = left = integral = D(0)
        seen = set()
        for accepted, mass in waste:
            check(type(accepted) is int and accepted not in seen, 'Invalid or duplicate acceptance year')
            seen.add(accepted)
            mass = D(str(mass))
            check(mass.is_finite() and mass >= 0, 'Invalid waste mass')
            if accepted >= year:
                continue
            base = D(year - accepted - 1)
            right += k*l0*mass/10*sum(((-k*(base+D(j)/10)).exp() for j in range(1,11)), D(0))
            left += k*l0*mass/10*sum(((-k*(base+D(j)/10)).exp() for j in range(10)), D(0))
            integral += l0*mass*((-k*base).exp()-(-k*(base+1)).exp())
        multiplier = (k/10).exp()
        check(abs(left-right*multiplier) <= D('1e-42')*max(D(1),abs(left)), 'Age-shift identity failed')
        check(right <= integral + D('1e-42')*max(D(1),abs(integral)) and integral <= left + D('1e-42')*max(D(1),abs(left)), 'Quadrature ordering failed')
        return {'right':float(right),'left':float(left),'continuous':float(integral),'left_over_right_theoretical':float(multiplier),'relative_increase_percent':float(100*(multiplier-1))}


def known_case(start,end):
    return [(y,100000 if y<=2000 else 200000) for y in range(start,end+1)]


def analyze(reference):
    check(reference.get('status')=='OPEN_REFERENCE_DISCREPANCY', 'Reference status changed; independent review needed')
    check(reference.get('workbook_execution')=='NOT_PERFORMED', 'Unexpected workbook evidence status')
    check(reference.get('parameters',{}).get('k')==.05 and reference['parameters'].get('L0')==170 and reference['parameters'].get('year')==2021, 'Reference assumptions changed')
    raw=reference.get('rows',[])
    check(isinstance(raw,list) and len(raw)==3 and [r.get('id') for r in raw]==[c[0] for c in CASES], 'Missing or reordered reference cases')
    rows=[]
    for (id,start,end,published,rounding), observed in zip(CASES,raw):
        check((observed.get('start'),observed.get('end'),observed.get('published'),observed.get('rounding'))==(start,end,published,rounding), 'Published fixture changed')
        v=compare_grid(known_case(start,end),2021,.05,170)
        for key,expected in (('typescript',v['right']),('python',v['right']),('alternative_age_diagnostic',v['left'])):
            value=observed.get(key)
            check(type(value) in (int,float) and math.isfinite(value) and math.isclose(value,expected,rel_tol=1e-12,abs_tol=1e-6), 'Engine/diagnostic mismatch: '+id+' '+key)
        right_match=abs(v['right']-published)<=rounding
        left_match=abs(v['left']-published)<=rounding
        check(not right_match and left_match and observed.get('published_rounding_match') is False and observed.get('diagnostic_rounding_match') is True,'Reference comparison changed')
        rows.append(dict(id=id,published=published,rounding_half_width=rounding,**v,right_rounding_match=right_match,left_rounding_match=left_match))
    for name in ('right','left','continuous'):
        check(math.isclose(rows[0][name]+rows[1][name],rows[2][name],rel_tol=1e-12,abs_tol=1e-6),'Combined result is not additive')
    sensitivity=[dict(k=k,**compare_grid([(2020,200000)],2021,k,170)) for k in (0,.02,.04,.05,.1,.3,.7)]
    return dict(schema_version=1,status='AGE_SHIFT_EXPLAINS_PUBLISHED_ROUNDING_UNDER_ASSUMPTIONS',scientific_reference_status='OPEN_REFERENCE_DISCREPANCY',source=SOURCE,source_url=SOURCE_URL,newer_source_url=NEWER_SOURCE,assumptions={'k':.05,'L0':170,'output_year':2021,'units':'inferred m3 CH4/year; conventional CAA defaults inferred, not restated in example'},rows=rows,sensitivity=sensitivity,independent_method='50-digit Decimal direct quadrature and analytic integral; no fitted parameter',workbook_execution='NOT_PERFORMED',field_validation='NOT_ESTABLISHED',solver_change='NONE')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--reference',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    a=parser.parse_args()
    check(a.reference.stat().st_size<=1024*1024,'Reference file exceeds 1 MiB')
    result=analyze(json.loads(a.reference.read_text(encoding='utf-8')))
    a.out.parent.mkdir(parents=True,exist_ok=True)
    with a.out.open('x',encoding='utf-8') as f:
        json.dump(result,f,indent=2,allow_nan=False);f.write('\n')
    print('LANDGEM AGE AUDIT PASS:',result['status'],'; reference remains open')

if __name__=='__main__':
    main()
