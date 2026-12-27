"""Independent check of methane generation. No Excel execution or field validation.

With --replay, recompute one exported oe-methane/1 record using the supplied
effective parameters and planned wet masses. Provenance is declared, not attested.
"""
import argparse
from decimal import Decimal as D, localcontext
import json
import math
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'packages/python/src'))
from openenviro.landfill_gas import LandfillGasWasteYear, project_landfill_gas

REL, ABS = 1e-12, 1e-8
REFERENCE = 'OPEN_REFERENCE_DISCREPANCY'
NODE = """
import {readFileSync} from 'node:fs'
import {projectLandfillGas} from './packages/core/src/landfillGasV2.ts'
import {methaneTrace} from './apps/web/src/methaneTrace.ts'
const rows = JSON.parse(readFileSync(0,'utf8')).map(({intake,k,l0,fraction,year})=>{
  const gas=projectLandfillGas({legacy_R10:true,
    waste:intake.map(([year,annualLandfill])=>({year,annualLandfill})),
    decayRate:k,methanePotential:l0,methaneFraction:fraction??.5,
    endYear:Math.max(year,intake.at(-1)[0])
  })
  return methaneTrace(gas,year)
})
console.log(JSON.stringify(rows))
"""


def need(ok, field):
    if not ok:
        raise ValueError('Methane trace mismatch: '+field)


def number(value):
    return type(value) in (int,float) and math.isfinite(value)


def cases():
    # name, wet Mg from 2020, k, L0, fraction, selected calendar year
    data = [
        ('intake', [200000], .05, 170, .5, 2020),
        ('first', [200000], .05, 170, .5, 2021),
        ('second', [200000], .05, 170, .5, 2022),
        ('no-decay', [200000], 0, 170, .5, 2021),
        ('no-potential', [200000], .05, 0, .5, 2021),
        ('no-feed', [0,0,0], .05, 170, .5, 2026),
        ('delayed', [0,200000,0], .05, 170, .5, 2022),
        ('pulses', [200000,0,100000], .05, 170, .45, 2023),
        ('future', [200000,0,100000,500000], .05, 170, .45, 2022),
        ('fast', [400000], .30, 85, 1, 2021),
        ('tail', [200000], .02, 170, .5, 2220),
        ('full', [i*1.25 for i in range(200)], .05, 90, .52, 2419)
    ]
    return {name:dict(intake=list(map(list,enumerate(masses,2020))),k=k,l0=l0,fraction=f,year=y)
            for name,masses,k,l0,f,y in data}


def inputs(r):
    intake=r['intake']
    need(type(intake) is list and 1<=len(intake)<=200,'schedule length')
    for i,pair in enumerate(intake):
        need(type(pair) is list and len(pair)==2,'intake pair')
        a,m=pair
        need(type(a) is int and 1<=a<=9999 and (i==0 or a==intake[i-1][0]+1),'calendar')
        need(number(m) and m>=0,'mass in wet Mg')
    y=r['year']
    need(type(y) is int and intake[0][0]<=y<=min(9999,intake[-1][0]+200),'year')
    need(all(number(r[q]) and r[q]>=0 for q in ('k','l0')),'parameters')
    f=r['fraction']
    need((f is None and r['l0']==0 and r.get('potential')=='buswell') or
         (number(f) and 0<f<=1),'volume fraction')
    return {key:r[key] for key in ('year','k','l0','fraction','intake')}


def reference(params):
    """Direct decimal age nodes, independent of the production annual recurrence."""
    with localcontext() as ctx:
        ctx.prec=70
        k,l0=D(str(params['k'])),D(str(params['l0']))
        # Cache unit yields by age, independent of which cohorts are present.
        age=params['year']-params['intake'][0][0]
        yields=[D(0)]
        for i in range(age):
            yields.append(k*l0/10*sum((-k*(D(i)+D(j)/10)).exp() for j in range(1,11)))
        annual=cumulative=D(0)
        contributions=[]
        for a,m in params['intake']:
            n=params['year']-a
            if n<=0:
                break
            mass=D(str(m))
            q=mass*yields[n]
            annual+=q
            cumulative+=mass*sum(yields[:n+1])
            contributions.append(dict(year=a,mass=m,methane=float(q)))
        return float(annual),float(cumulative),contributions


def compare(expected, actual, label):
    if type(expected) is dict:
        need(type(actual) is dict and actual.keys()==expected.keys(),label+' keys')
        for k,v in expected.items():
            compare(v,actual[k],label+'.'+k)
    elif type(expected) is list:
        need(type(actual) is list and len(actual)==len(expected),label+' length')
        for i,v in enumerate(expected):
            compare(v,actual[i],label+'['+str(i)+']')
    elif type(expected) is float:
        need(number(actual) and math.isclose(actual,expected,abs_tol=ABS,rel_tol=REL),label)
    else:
        need(type(actual) is type(expected) and actual==expected,label)


def audit(items, replay=False):
    validated=[inputs(case) for case in items.values()]
    ts=json.loads(subprocess.check_output(['node','--input-type=module','-e',NODE],
        cwd=ROOT,input=json.dumps(validated,allow_nan=False).encode(),timeout=60))
    rows=[]
    for (name,case),p,t in zip(items.items(),validated,ts,strict=True):
        y=p['year']
        py=project_landfill_gas([LandfillGasWasteYear(year=a,annual_landfill=m) for a,m in p['intake']],
            p['k'],p['l0'],p['fraction'] if p['fraction'] is not None else .5,max(y,p['intake'][-1][0]), legacy_R10=True)
        row=py['rows'][y-p['intake'][0][0]]
        annual,cumulative,contributions=reference(p)
        need(row['year']==t['year']==y and t['method']=='FOD-R10/1' and t['reference']==REFERENCE,'method')
        compare(annual,t['annual'],'ts.annual')
        compare(annual,t['sum'],'ts.sum')
        compare(annual,row['methane_volume'],'python.annual')
        compare(cumulative,t['cumulative'],'ts.cumulative')
        compare(cumulative,row['cumulative_methane_volume'],'python.cumulative')
        compare(contributions,t['cohorts'],'ts.cohorts')
        try:
            gap=math.expm1(p['k']/10) if t['annual'] else None
        except OverflowError:
            gap=None
        compare(gap,t['leftGridRelativeGap'],'gap')
        need(t['residual']==t['annual']-t['sum'] and abs(t['residual'])<=max(ABS,REL*annual),'residual')
        if replay:
            meta={'source','assumptions','potential','capacity','project','fraction'}
            need(case['source'] in ('manual','landfill-builder') and case['potential'] in ('manual','buswell'),'source')
            need(case['assumptions'] in ('EDITED_ASSUMPTIONS','SYNTHETIC','HISTORICAL_REFERENCE'),'assumptions')
            project=case['project']
            if case['source']=='manual':
                need(project is None and case['capacity'] is None,'manual source')
            else:
                need(type(case['capacity']) is bool,'linked capacity')
                if project is not None:
                    need(type(project) is dict and set(project)=={'id','revision','session'} and
                         type(project['id']) is str and re.fullmatch('[A-Za-z0-9_-]{1,80}',project['id']) and
                         all(type(project[k]) is int and project[k]>=1 for k in ('revision','session')),'project')
            need(set(case)==set(t)|meta,'snapshot fields')
            # Numeric JSON may encode 5 and 5.0 identically. Recompare every result.
            compare(t,{k:case[k] for k in t},'snapshot')
            need(case['residual']==case['annual']-case['sum'],'reported residual')
        rows.append(dict(case=name,year=y,cohorts=len(contributions),decimalAnnual=annual,
                         decimalCumulative=cumulative,typescript=t['annual'],python=row['methane_volume'],
                         residual=t['residual'],leftGridRelativeGap=t['leftGridRelativeGap']))
    return dict(status='PASS',scope='METHANE_TRACE_NUMERICAL_REPLAY',cases=len(rows),reference=REFERENCE,
                externalValidation='NOT_PERFORMED',inputAuthenticity='NOT_ASSERTED',results=rows,
                tolerance=dict(relative=REL,absolute=ABS),decimalPrecision=70)


def unique(pairs):
    need(len(pairs)==len(dict(pairs)),'duplicate field')
    return dict(pairs)


def replay(path):
    with path.open('rb') as stream:
        data=stream.read(262145)
    need(0<len(data)<=262144,'record size')
    return audit({'download':json.loads(data,object_pairs_hook=unique)},True)


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--replay',type=Path)
    ap.add_argument('--out',type=Path)
    args=ap.parse_args()
    try:
        result=replay(args.replay) if args.replay else audit(cases())
        text=json.dumps(result,indent=2,allow_nan=False)+'\n'
        if args.out:
            with args.out.open('x',encoding='utf-8',newline='\n') as f:
                f.write(text)
        else:
            print(text,end='')
    except (OSError,TypeError,KeyError,ValueError,ArithmeticError,RecursionError,subprocess.SubprocessError) as exc:
        ap.error(str(exc))
