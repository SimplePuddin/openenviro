"""Finite equipment menu + whole transport lots. Private, detached gate-to-gate screening."""
from itertools import product
import math
from copy import deepcopy
import json
import re
import hashlib
from pathlib import Path


def require(ok, message):
    if not ok:
        raise ValueError(message)


def exact(x, fields):
    require(type(x) is dict and set(x) == set(fields.split()), fields)


def number(x, maximum=1e12, minimum=0):
    require(type(x) in (float, int) and minimum <= x <= maximum and
            (x == 0 or abs(x) >= 1e-12), 'range or missing number')
    return x


def token(x):
    require(type(x) is str and re.fullmatch('[A-Za-z0-9_-]{1,48}',x),'identifier')


def unique(rows):
    require(type(rows) is list and len(rows)<=16,'list size')
    for row in rows:
        require(type(row) is dict and 'id' in row,'missing id')
        token(row['id'])
    require(len(set(r['id'] for r in rows))==len(rows),'duplicate id')


def validate(d):
    exact(d,'schema boundary provenance currency priceYear years days realDiscount lotTonnes capexLimit landfillExitLimitTDay gridPrice freightPrice gridKgCO2e freightKgCO2e ch4Factor loads options stress')
    require(d['schema']=='oe-network/1' and d['boundary']=='wet mixed feed, inbound freight, facility to exit gate','boundary')
    exact(d['provenance'],'kind source')
    require(d['provenance']['kind'] in ('synthetic','declared'),'source class')
    for value in [d['provenance']['source']]+[f.get('process') for f in d['options']]:
        require(type(value) is str and value.strip() and len(value)<=256,'source/process')
    require(type(d['currency']) is str and re.fullmatch('[A-Z]{3}',d['currency']),'currency')
    for k,top in [('priceYear',9999),('days',366),('years',100)]:
        require(type(d[k]) is int and 1<=d[k]<=top,k)
    number(d['realDiscount'],1)
    number(d['lotTonnes'],1e6,1e-6)
    for k in ['capexLimit','landfillExitLimitTDay','gridPrice','freightPrice','gridKgCO2e','freightKgCO2e','ch4Factor']:
        number(d[k])
    loads,opts=d['loads'],d['options']
    for rows in [loads,opts,d['stress']]:
        unique(rows)
    require(loads and opts,'empty network')
    for f in opts:
        exact(f,'id site process accepts capacity capex fixed variable product other feedKWh exportKWh lossKWh gridKWh waterM3 co2Kg ch4Kg')
        token(f['site'])
        require(type(f['accepts']) is list and 1<=len(f['accepts'])<=16,'materials')
        for m in f['accepts']:
            token(m)
        for k in 'capacity capex fixed variable product other feedKWh exportKWh lossKWh gridKWh waterM3 co2Kg ch4Kg'.split():
            number(f[k])
        require(f['capacity']>0 and f['product']+f['other']<=1,'mass fractions/capacity')
        require(math.isclose(f['feedKWh'],f['exportKWh']+f['lossKWh'],rel_tol=1e-12),'conversion energy')
    for l in loads:
        exact(l,'id material lots km')
        token(l['material'])
        require(type(l['lots']) is int and 1<=l['lots']<=10000,'lots')
        require(type(l['km']) is dict and set(l['km'])=={f['id'] for f in opts},'distance coverage')
        for km in l['km'].values():
            if km is not None:
                number(km,100000)
    for s in d['stress']:
        exact(s,'id parameter value')
        require(s['parameter'] in ['gridPrice','freightPrice','gridKgCO2e','freightKgCO2e','realDiscount','ch4Factor'],'stress')
        number(s['value'],1 if s['parameter']=='realDiscount' else 1e12)
    return d


def route(l,f):
    return l['km'][f['id']] is not None and l['material'] in f['accepts']


def assess(d,allocation):
    """Reconstruct every conservation and economic residual outside the solver."""
    loads,opts=d['loads'],d['options']
    require(len(allocation)==len(loads),'allocation rows')
    incoming=[0]*len(opts)
    q=d['lotTonnes']
    tkm=0
    for l,row in zip(loads,allocation):
        require(len(row)==len(opts) and all(type(x) is int and x>=0 for x in row) and sum(row)==l['lots'],'source conservation')
        for j,(f,x) in enumerate(zip(opts,row)):
            if not x:
                continue
            require(route(l,f),'forbidden arc')
            incoming[j]+=x
            tkm+=x*q*l['km'][f['id']]
    active=[(f,x*q) for f,x in zip(opts,incoming) if x]
    if len({f['site'] for f,_ in active})!=len(active):
        return None
    if any(m>f['capacity'] for f,m in active):
        return None
    fixed=lambda k:math.fsum(f[k] for f,_ in active)
    mass=lambda k:math.fsum(m*f[k] for f,m in active)
    total=math.fsum(m for _,m in active)
    target=q*sum(l['lots'] for l in loads)
    residual=math.fsum(m*(1-(f['product']+f['other'])) for f,m in active)
    require(math.isclose(mass('product')+mass('other')+residual,target,rel_tol=1e-11),'wet mass')
    require(math.isclose(mass('feedKWh'),mass('exportKWh')+mass('lossKWh'),rel_tol=1e-11),'energy')
    capex=fixed('capex')
    if capex>d['capexLimit'] or residual>d['landfillExitLimitTDay']:
        return None
    days=d['days']
    # Purchased electricity is consumed on site. Export is gross, with no credit.
    inventory={k:mass(k)*days for k in ['feedKWh','exportKWh','lossKWh','gridKWh','waterM3','co2Kg','ch4Kg']}
    inventory['tonneKm']=tkm*days
    ghg=math.fsum([inventory['co2Kg'],inventory['ch4Kg']*d['ch4Factor'],inventory['gridKWh']*d['gridKgCO2e'],inventory['tonneKm']*d['freightKgCO2e']])
    opex=fixed('fixed')+mass('variable')*days+inventory['tonneKm']*d['freightPrice']+inventory['gridKWh']*d['gridPrice']
    cash=[capex]+[opex/(1+d['realDiscount'])**t for t in range(1,d['years']+1)]
    return dict(lots=[list(row) for row in allocation],sites={f['id']:m for f,m in active},
                wetTDay=dict(input=total,product=mass('product'),other=mass('other'),landfill=residual),
                annualInventory=inventory,annualKgCO2e=ghg,annualNetKWh=inventory['exportKWh']-inventory['gridKWh'],
                capex=capex,annualOpex=opex,discountedOutflows=cash,npCost=math.fsum(cash))


def partitions(l,opts):
    slots=[j for j,f in enumerate(opts) if route(l,f)]
    if not slots:
        return
    row=[0]*len(opts)
    def visit(p,left):
        if p==len(slots)-1:
            row[slots[p]]=left
            yield tuple(row)
        else:
            for n in range(left+1):
                row[slots[p]]=n
                yield from visit(p+1,left-n)
    yield from visit(0,l['lots'])


def coordinates(x):
    return (x['npCost'],x['annualKgCO2e'],-x['annualNetKWh'])


def dominates(x,y):
    a,b=coordinates(x),coordinates(y)
    return a!=b and all(u<=v for u,v in zip(a,b))


def enumerate_plans(d):
    validate(d)
    n=1
    for l in d['loads']:
        k=sum(route(l,f) for f in d['options'])
        if not k:
            return
        n*=math.comb(l['lots']+k-1,k-1)
    require(n<=20000,'grid too large; use the optional MILP adapter')
    for allocation in product(*(partitions(l,d['options']) for l in d['loads'])):
        plan=assess(d,allocation)
        if plan is not None:
            yield plan


def network(d):
    frontier=[]
    count=0
    for plan in enumerate_plans(d):
        count+=1
        if any(dominates(old,plan) for old in frontier):
            continue
        frontier=[old for old in frontier if not dominates(plan,old)]
        frontier.append(plan)
        require(len(frontier)<=2000,'frontier too large')
    frontier.sort(key=coordinates)
    for p in frontier:
        p['stress']=[]
        for s in d['stress']:
            changed={**d,s['parameter']:s['value']}
            alt=assess(changed,p['lots'])
            p['stress'].append(dict(id=s['id'],npCost=alt['npCost'],annualKgCO2e=alt['annualKgCO2e'],
                                    deltaCost=alt['npCost']-p['npCost'],deltaKgCO2e=alt['annualKgCO2e']-p['annualKgCO2e']))
    identity=hashlib.sha256(json.dumps(d,sort_keys=True,separators=(',',':'),allow_nan=False).encode()).hexdigest()
    return dict(schema='oe-frontier/1',caseSha256=identity,status='FEASIBLE' if count else 'INFEASIBLE',feasible=count,
                assumptions=d,frontier=frontier,scope='exact integer-lot grid; synthetic or declared factors; no external validation')


def bind(d,run):
    """Counterfactual: the whole generated design day, never a second claim on a residual."""
    validate(d)
    require(len(d['loads'])==1 and d['loads'][0]['material']=='mixed','one mixed source required')
    require(run['schema']=='oe-run/1','project contract')
    doc=run['document']
    require(doc['parameters']['daysInYear']['value']==d['days'],'different annual basis')
    copy=deepcopy(d)
    copy['lotTonnes']=run['summary']['dailyGenerated']/d['loads'][0]['lots']
    require(copy['lotTonnes']>0,'zero load')
    copy['provenance']['source']+=' / generated design day '+run['digest']
    return validate(copy)


def load(path):
    def pairs(items):
        require(len(dict(items))==len(items),'duplicate key')
        return dict(items)
    def decimal(s):
        import decimal as dec
        value=float(s)
        require(math.isfinite(value) and not (value==0 and dec.Decimal(s)!=0),'numeric loss')
        return value
    path=Path(path)
    require(path.is_file() and path.stat().st_size<=65536,'file size')
    return validate(json.loads(path.read_bytes().decode('utf-8'),object_pairs_hook=pairs,parse_float=decimal,parse_constant=decimal))


if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser()
    parser.add_argument('case')
    parser.add_argument('--project')
    parser.add_argument('--milp',choices=['cost','ghg','power'])
    args=parser.parse_args()
    case=load(args.case)
    if args.project:
        import sys
        sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'unified'))
        from adapter import run
        case=bind(case,run(args.project))
    if args.milp:
        from highs_adapter import optimize
        answer=optimize(case,args.milp)
    else:
        answer=network(case)
    print(json.dumps(answer,allow_nan=False,ensure_ascii=True))
