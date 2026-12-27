#!/usr/bin/env python3
"""Compare actual engines with fixed public references. Report gaps without hiding them."""
import argparse
import json
import math
import os
from pathlib import Path
import subprocess
import sys

CASES = [dict(id='run1', start=1940, end=2019, published=25860000, rounding=5000),
         dict(id='run2', start=2020, end=2020, published=1662000, rounding=500),
         dict(id='combined', start=1940, end=2020, published=27520000, rounding=5000)]
ROOT = Path(__file__).resolve().parents[2]


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def assess(case, ts, py):
    require(all(math.isfinite(v) and v >= 0 for v in (ts, py)), 'Invalid engine output')
    require(math.isclose(ts, py, rel_tol=1e-12, abs_tol=1e-6), 'TS/Python mismatch')
    diagnostic = math.fsum(.05 * 170 * ((100000 if year <= 2000 else 200000) / 10) * math.exp(-.05 * (2021-year-1+j/10))
                           for year in range(case['start'], case['end']+1) for j in range(10))
    published, rounding = case['published'], case['rounding']
    return {**case, 'typescript':ts, 'python':py, 'signed_relative_percent':100*(ts/published-1),
            'published_rounding_match':abs(ts-published)<=rounding and abs(py-published)<=rounding,
            'alternative_age_diagnostic':diagnostic, 'diagnostic_rounding_match':abs(diagnostic-published)<=rounding}


def run_report(root, compiled=None, wheel_site=None):
    ts_dir = compiled or root/'packages/core/src'; ext = '.js' if compiled else '.ts'
    paths = [(ts_dir/(name+ext)).resolve().as_uri() for name in ('landfillGasV2','fleetEconomics','climateImpact')]
    script = '''const [g,f,c]=await Promise.all(URLS.map(p=>import(p)));const cases=CASES;
const results=cases.map(x=>{const waste=Array.from({length:x.end-x.start+1},(_,i)=>({year:x.start+i,annualLandfill:x.start+i<=2000?100000:200000}));return g.projectLandfillGas({legacy_R10:true,waste,decayRate:.05,methanePotential:170,endYear:2021}).rows.at(-1).methaneVolume});
console.log(JSON.stringify({results,diesel:f.DIESEL_CO2_KG_PER_LITRE*3.785411784,gwp:c.BIOGENIC_METHANE_GWP.ar6Corrected2025}));'''.replace('URLS',json.dumps(paths)).replace('CASES',json.dumps(CASES))
    node = ['node']
    if not compiled and int(subprocess.check_output(['node','-p','process.versions.node.split(".")[0]'],text=True).strip())<24:
        node += ['--experimental-strip-types']
    ts = json.loads(subprocess.check_output(node+['--input-type=module','-e',script],cwd=root,text=True,encoding='utf-8',timeout=60))
    py_script = '''import json
from openenviro.landfill_gas import project_landfill_gas, LandfillGasWasteYear
from openenviro.climate import BIOGENIC_METHANE_GWP
cases=CASES
out=[project_landfill_gas([LandfillGasWasteYear(y,100000 if y<=2000 else 200000) for y in range(c['start'],c['end']+1)],.05,170,end_year=2021, legacy_R10=True)['rows'][-1]['methane_volume'] for c in cases]
print(json.dumps({'results':out,'gwp':BIOGENIC_METHANE_GWP['ar6_corrected_2025']}))'''.replace('CASES',repr(CASES))
    env=os.environ.copy();env['PYTHONPATH']=str((wheel_site or root/'packages/python/src').resolve());env['PYTHONDONTWRITEBYTECODE']='1'
    py=json.loads(subprocess.check_output([sys.executable,'-B','-c',py_script],cwd=root,env=env,text=True,encoding='utf-8',timeout=60))
    require(len(ts['results'])==len(py['results'])==len(CASES),'Missing comparison')
    rows=[assess(c,t,p) for c,t,p in zip(CASES,ts['results'],py['results'])]
    constants=[dict(id='EPA-DIESEL25',expected=10.21,typescript=ts['diesel'],match=math.isclose(ts['diesel'],10.21,abs_tol=1e-12,rel_tol=0))]
    for key,value in [('years20',74.7),('years100',25.3)]:
        constants.append(dict(id='IPCC-AR6-ERR-'+key,expected=value,typescript=ts['gwp'][key],python=py['gwp'][key],match=ts['gwp'][key]==py['gwp'][key]==value))
    require(all(c['match'] for c in constants),'Published constant mismatch')
    return dict(schema_version=1,status='REFERENCE_MATCH_UNDER_STATED_ASSUMPTIONS' if all(r['published_rounding_match'] for r in rows) else 'OPEN_REFERENCE_DISCREPANCY',
                evidence_type='published numerical comparison, not field validation',
                engine_origin='compiled CI package and extracted wheel' if compiled else 'repository source',
                source='EPA-600/R-05/047, Example 2 p.14, Tables 2-3',parameters=dict(k=.05,L0=170,year=2021,assumption='CAA defaults and annual m3 interpreted; not explicitly restated in example'),
                rows=rows,published_constants=constants,field_validation='NOT_ESTABLISHED',workbook_execution='NOT_PERFORMED')


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--root',type=Path,default=ROOT);ap.add_argument('--out',type=Path,required=True);ap.add_argument('--strict-reference',action='store_true');ap.add_argument('--compiled-sdk',type=Path);ap.add_argument('--wheel-site',type=Path);a=ap.parse_args()
    require(bool(a.compiled_sdk)==bool(a.wheel_site),'Supply both artifact locations, or neither')
    result=run_report(a.root.resolve(),a.compiled_sdk,a.wheel_site)
    a.out.parent.mkdir(parents=True,exist_ok=True);a.out.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n',encoding='utf-8')
    for r in result['rows']:print(f"EPA {r['id']}: published {r['published']:,}, model {r['typescript']:,.3f}, deviation {r['signed_relative_percent']:+.5f}%; rounding match={r['published_rounding_match']}")
    print('PUBLISHED CONSTANTS: PASS; SCIENTIFIC REFERENCE:',result['status'])
    return 2 if a.strict_reference and result['status']=='OPEN_REFERENCE_DISCREPANCY' else 0

if __name__=='__main__':sys.exit(main())
