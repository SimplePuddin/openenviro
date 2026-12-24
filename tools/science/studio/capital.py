"""oe-residual-investment/1. Exact finite choices on a reviewed site and climate ledger."""
from base64 import b64decode, b64encode
from datetime import date
from fractions import Fraction as F
from itertools import combinations_with_replacement
from math import fsum
from pathlib import Path
import re
import subprocess

from bounds import ROOT, encode, fields, need, near, parse, sha
from bridge import digest
from life_cycle import calculate as climate, rebuild_site

SCHEMA='oe-residual-investment/1'
# A synthetic quote sheet, in constant EUR of the first planning year.
RATES=dict(discount='4',budget='900000',limit='2000000',module='10000',outside='12000',
           build='420000',fixed='4000',retire='12000',local='38',base='31',stress='112',
           check='61',embodied='120000',ownFactor='14',otherFactor='42')
PRICES=('base','stress','check')
GOALS=('base','regret','climate')
ANNUAL=('need','units','added','local','outside','short','capex','fixed','retire',
        'base','stress','check','pvBase','pvStress','pvCheck','kg')


def basis(life):
    return sha({k:life[k] for k in ('schema','siteBasis','settings')})


def physical(site,life):
    need(life['summary']['net'] is not None,'capitalGap')
    loads=[]
    for y,z in zip(site['years'],life['years'],strict=True):
        need(y['year']==z['year']==life['first']+len(loads),'capitalCalendar')
        memo,=[r['amount'] for r in z['lines'] if r['flow']=='unresolved']
        near(memo,y['allOpen'],'capitalInventory')
        near(y['blocked'],y['required']-y['placed'],'capitalDemand')
        need(0<=y['blocked']<=memo+1e-8,'capitalBoundary')
        loads.append(y['blocked'])
    return loads


def context(site,life):
    loads=physical(site,life)
    first=life['first']
    peak=first+loads.index(max(loads))
    start=next((first+i for i,a in enumerate(loads) if a>0),first)
    template=dict(opening=str(start),switch=str(start),objective='regret')
    return dict(first=first,last=life['last'],peak=peak,peakTonnes=max(loads),blocked=fsum(loads),
                other=fsum(max(0,y['allOpen']-y['blocked']) for y in site['years']),upstream=life['summary']['net'],
                blank=dict(template,source='',region='',asOf='',provenance='declared',rates=dict.fromkeys(RATES,'')),
                example=dict(template,source='OpenEnviro · synthetic contracts 01',region='DEMO',
                    asOf='2030-01-01',provenance='synthetic',rates=dict(RATES)))


def controls(s,first,last):
    fields(s,'opening switch objective source region asOf provenance rates')
    fields(s['rates'],' '.join(RATES))
    for k,n in (('source',160),('region',48)):
        a=s[k]
        need(type(a) is str and a.isprintable() and 0<len(a)<=n and a==a.strip(),'capitalInput:'+k)
    try:
        need(type(s['asOf']) is str and date.fromisoformat(s['asOf']).isoformat()==s['asOf'],'capitalInput:asOf')
    except ValueError as ex:
        raise ValueError('capitalInput:asOf') from ex
    for k in ('opening','switch'):
        need(type(s[k]) is str and re.fullmatch('[0-9]{4}',s[k]) and first<=int(s[k])<=last,'capitalInput:'+k)
    need(s['objective'] in GOALS,'capitalInput:objective')
    need(s['provenance'] in ('synthetic','declared'),'capitalInput:provenance')
    rates={}
    for k,x in s['rates'].items():
        need(type(x) is str and re.fullmatch(r'[0-9]{1,10}(?:\.[0-9]{1,3})?',x)
             and F(x)<=(100 if k=='discount' else 10**9),'capitalInput:'+k)
        rates[k]=F(x)
    need(rates['module']>0,'capitalInput:module')
    return rates


def _ticks(x,scale):
    # All incremental flows are nonnegative. Round once at the horizon.
    return int(x*scale+F(1,2))


def _dispatch(years,orders,target,c,switch):
    rows=[]
    faults=[]
    units=0
    discount=F(1)
    rate=1+c['discount']/100
    for year,load in years.items():
        added=orders.count(year)
        units+=added
        capacity=units*c['module']
        low=max(0,load-c['outside'])
        high=min(load,capacity)
        own=min(high,max(low,load*target/100))
        away=min(c['outside'],load-own)
        gap=load-own-away
        need(gap>=0 and own>=0 and away>=0,'capitalBalance')
        if gap:
            faults.append(dict(reason='capacity',year=year,excess=float(gap)))
        capex=added*c['build']
        if added and units*c['build']>c['budget']:
            faults.append(dict(reason='budget',year=year,excess=float(units*c['build']-c['budget'])))
        fixed=units*c['fixed']
        retire=units*c['retire'] if year==max(years) else 0
        kg=added*c['embodied']+own*c['ownFactor']+away*c['otherFactor']
        flow=[own*c['local']+away*c[k if year>=switch else 'base']+fixed+retire for k in PRICES]
        start=capex*discount
        discount/=rate
        costs=[start+cost*discount for cost in flow]
        rows.append([load,units,added,own,away,gap,capex,fixed,retire,*flow,*costs,kg])
    total=sum(r[-1] for r in rows)
    if total>c['limit']:
        faults.append(dict(reason='limit',year=max(years),excess=float(total-c['limit'])))
    metrics=None
    if not faults:
        metrics={k:_ticks(sum(r[j] for r in rows),100) for j,k in enumerate(PRICES,12)}
        metrics['climate']=_ticks(total,1000)
    data=[dict(year=y,**dict(zip(ANNUAL,map(float,r),strict=True))) for y,r in zip(years,rows,strict=True)]
    return dict(orders=list(orders),target=target,annual=data,violations=faults,ticks=metrics)


def _parity(loads,first,s,plans):
    child=subprocess.run(['node','--import','./tools/connect/deny_net.mjs',Path(__file__).with_suffix('.ts')],
        input=encode(dict(loads=loads,first=first,settings=s)),cwd=ROOT,stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,timeout=35)
    need(child.returncode==0,'capitalParity')
    other=parse(child.stdout,12*1024**2)
    need(len(other)==len(plans),'capitalParity')
    for p in plans:
        key=','.join(map(str,p['orders']))+'/'+str(p['target'])
        for a,b in zip(p['annual'],other[key],strict=True):
            fields(b,'year '+' '.join(ANNUAL))
            for k in b:
                near(a[k],b[k],'capitalParity:'+k,atol=1e-7)


def solve(loads,first,s):
    c=controls(s,first,first+len(loads)-1)
    years={first+i:F(str(value)) for i,value in enumerate(loads)}
    dates=sorted({first,int(s['opening']),max(years,key=years.get)})
    plans=[]
    for count in range(3):
        for orders in combinations_with_replacement(dates,count):
            for target in (0,50,100):
                p=_dispatch(years,orders,target,c,int(s['switch']))
                p.update(code='P%02d'%(len(plans)+1),front=False,metrics=None)
                plans.append(p)
    _parity(loads,first,s,plans)
    feasible=[p for p in plans if p['ticks'] is not None]
    best={}
    if feasible:
        lows={k:min(p['ticks'][k] for p in feasible) for k in PRICES}
        for p in feasible:
            t=p['ticks']
            for k in PRICES:
                t[k+'Loss']=t[k]-lows[k]
            # A separate price checks a frozen decision. It never selects one.
            t['regret']=max(t['baseLoss'],t['stressLoss'])
            p['metrics']={k:v/(1000 if k=='climate' else 100) for k,v in t.items()}
        def dominates(a,b):
            return all(a[k]<=b[k] for k in GOALS) and any(a[k]<b[k] for k in GOALS)
        for p in feasible:
            p['front']=not any(dominates(q['ticks'],p['ticks']) for q in feasible)
        for goal in GOALS:
            def rank(p):
                return (p['ticks'][goal],*(p['ticks'][k] for k in GOALS if k!=goal),p['code'])
            best[goal]=min(feasible,key=rank)['code']
    for p in plans:
        del p['ticks']
    return dict(dates=dates,plans=plans,best=best,selected=best.get(s['objective']),
                feasible=len(feasible),front=sum(p['front'] for p in feasible))


def calculate(site,life,s):
    loads=physical(site,life)
    ctx=context(site,life)
    del ctx['example'],ctx['blank']
    r=dict(schema=SCHEMA,lifeBasis=basis(life),settings=s,**ctx,**solve(loads,life['first'],s),
           kind='SYNTHETIC_SCREENING',projectWritten=False,externalAcceptance='NOT_ASSERTED')
    return dict(r,proof=sha(r))


def export(r,kind):
    data={k:r[k] for k in ('schema','lifeBasis','settings')}
    if kind=='json':
        return encode(dict(data,checksum=sha(data)))
    need(kind=='csv','capitalFile')
    # One dispatch record per plan and year. Totals appear only in the final row.
    columns=['need_t','modules','added','local_t','outside_t','short_t','start_EUR','fixed_EUR','retire_EUR',
             'endBase_EUR','endStress_EUR','endCheck_EUR','pvBase_EUR','pvStress_EUR','pvCheck_EUR','extra_kgCO2e']
    rows=[['plan','target_pct','feasible','front','selected','year',*columns,
           'budgetGap_EUR','limitGap_kgCO2e','baseTotal_EUR','stressTotal_EUR','regret_EUR',
           'extraTotal_kgCO2e','checkTotal_EUR','checkLoss_EUR','lifeBasis','settingsSha256']]
    for p in r['plans']:
        for y in p['annual']:
            gaps={x['reason']:x['excess'] for x in p['violations'] if x['year']==y['year']}
            totals=p['metrics'] if y['year']==r['last'] and p['metrics'] else {}
            rows.append([p['code'],p['target'],int(not p['violations']),int(p['front']),int(p['code']==r['selected']),
                y['year'],*(y[k] for k in ANNUAL),gaps.get('budget',0),gaps.get('limit',0),
                *(totals.get(k,'') for k in ('base','stress','regret','climate','check','checkLoss')),
                r['lifeBasis'],sha(r['settings'])])
    return ''.join(','.join(map(str,row))+'\r\n' for row in rows).encode()


def review(desk,q):
    op=q['op']
    fields(q,'op id revision basis recovery network networkProof site siteProof life lifeProof'+{
        'capital-context':'','capital-run':' settings confirm','capital-export':' settings confirm proof format',
        'capital-restore':' data'}[op])
    if op in ('capital-run','capital-export'):
        need(q['confirm'] is True,'consent')
    network,site=rebuild_site(desk,q)
    life=climate(network,site,q['life'])
    need(q['lifeProof']==life['proof'],'conflict')
    if op=='capital-context':
        return context(site,life)
    if op=='capital-restore':
        try:
            need(type(q['data']) is str and len(q['data'])<=32768,'size')
            data=parse(b64decode(q['data'],validate=True),24576)
            fields(data,'schema lifeBasis settings checksum')
            need(data.pop('checksum')==sha(data) and data['schema']==SCHEMA and data['lifeBasis']==basis(life),'basis')
            controls(data['settings'],life['first'],life['last'])
            return data['settings']
        except (ValueError,KeyError,TypeError,UnicodeError) as ex:
            raise ValueError('capitalFile') from ex
    r=calculate(site,life,q['settings'])
    if op=='capital-run':
        return r
    need(q['proof']==r['proof'],'conflict')
    raw=export(r,q['format'])
    return dict(data=b64encode(raw).decode(),sha256=digest(raw))
