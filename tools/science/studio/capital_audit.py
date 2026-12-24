"""Independent dispatch checks and a decimal exhaustive benchmark on small problems."""
from base64 import b64encode
from decimal import Decimal as D, ROUND_HALF_UP, localcontext
from http.client import HTTPConnection
from itertools import product
from socket import create_connection
from tempfile import TemporaryDirectory
from threading import Thread

from life_audit import example
from bounds import encode, need, near, sha
from city_desk import pack
from life_cycle import assumptions, calculate as impact
from capital import RATES, SCHEMA, basis, calculate, context, controls, export, solve


def reference(report,loads,first,s):
    """Enumerate builds by date counts and choose the closest permitted dispatch endpoint."""
    with localcontext() as ctx:
        ctx.prec=70
        c={k:D(x) for k,x in s['rates'].items()}
        factor=1+c['discount']/100
        decimal=lambda x:D(str(x))
        amounts=list(map(decimal,loads))
        dates=sorted({first,int(s['opening']),first+amounts.index(max(amounts))})
        grid={(tuple(year for year,n in zip(dates,count) for _ in range(n)),share)
              for count in product(range(3),repeat=len(dates)) if sum(count)<=2 for share in (0,50,100)}
        valid={}
        need(len(report['plans'])==len(grid) and report['dates']==dates,'grid')
        for number,p in enumerate(report['plans'],1):
            dates_used,share=p['orders'],p['target']
            grid.remove((tuple(dates_used),share))
            need(p['code']=='P%02d'%number,'plan identity')
            capex=sum(c['build']/factor**(y-first) for y in dates_used)
            values=[capex]*3
            carbon=len(dates_used)*c['embodied']
            faults={}
            for i,(y,demand) in enumerate(zip(p['annual'],amounts,strict=True)):
                yr=i+first
                count=sum(d<=yr for d in dates_used)
                available=count*c['module']
                served=min(demand,available+c['outside'])
                low=max(D(0),served-c['outside'])
                high=min(served,available)
                here=sorted([low,demand*share/100,high])[1]
                away=served-here
                need(y['year']==yr and y['units']==count and y['added']==dates_used.count(yr),'timing')
                for name,v in [('need',demand),('local',here),('outside',away),('short',demand-served),
                               ('capex',c['build']*dates_used.count(yr))]:
                    near(y[name],float(v),name)
                near(y['local']+y['outside']+y['short'],float(demand),'annual conservation')
                if demand>served:
                    faults['capacity',yr]=demand-served
                if yr in dates_used and c['build']*count>c['budget']:
                    faults['budget',yr]=c['build']*count-c['budget']
                carbon+=here*c['ownFactor']+away*c['otherFactor']
                annual=count*c['fixed']+here*c['local']
                if i==len(loads)-1:
                    annual+=count*c['retire']
                for j,k in enumerate(['base','stress','check']):
                    price=c['base'] if yr<int(s['switch']) else c[k]
                    values[j]+=(annual+away*price)/factor**(i+1)
            if carbon>c['limit']:
                faults['limit',first+len(loads)-1]=carbon-c['limit']
            need(len(faults)==len(p['violations']),'violation count')
            for v in p['violations']:
                near(v['excess'],float(faults[v['reason'],v['year']]),'gap')
            if p['violations']:
                need(p['metrics'] is None and not p['front'],'rejected plan ranked')
            else:
                cash=[v.quantize(D('.01'),rounding=ROUND_HALF_UP) for v in values]
                valid[p['code']]=(*cash,carbon.quantize(D('.001'),rounding=ROUND_HALF_UP))
        need(not grid and len(valid)==report['feasible'],'missing plan')
        if not valid:
            need(report['selected'] is None and report['best']=={} and report['front']==0,'empty choice')
            return
        floor=[min(v[i] for v in valid.values()) for i in range(3)]
        scores={key:(a,max(a-floor[0],b-floor[1]),g) for key,(a,b,h,g) in valid.items()}
        front=set(scores)
        for key,v in scores.items():
            for w in scores.values():
                if w!=v and all(j>=k for j,k in zip(v,w)):
                    front.discard(key)
        need(front=={p['code'] for p in report['plans'] if p['front']} and report['front']==len(front),'front')
        for p in report['plans']:
            if p['code'] in valid:
                a,b,h,g=valid[p['code']]
                expected=dict(base=a,stress=b,check=h,climate=g,baseLoss=a-floor[0],stressLoss=b-floor[1],
                              checkLoss=h-floor[2],regret=scores[p['code']][1])
                need(p['metrics']=={k:float(x) for k,x in expected.items()},'decimal benchmark')
        best={k:min(scores,key=lambda key:(scores[key][j],scores[key],key))
              for j,k in enumerate(['base','regret','climate'])}
        need(report['best']==best and report['selected']==best[s['objective']],'independent rank')


def idle_connection():
    from workspace import server
    with TemporaryDirectory() as d,server(d) as host:
        worker=Thread(target=host.serve_forever,daemon=True)
        worker.start()
        try:
            with create_connection(host.server_address,timeout=5):
                c=HTTPConnection(*host.server_address,timeout=8)
                try:
                    c.request('GET','/capital_ui.js')
                    r=c.getresponse()
                    from pathlib import Path
                    need(r.status==200 and r.read()==Path(__file__).with_name('capital_ui.js').read_bytes(),'idle connection')
                finally:
                    c.close()
        finally:
            host.shutdown()
            worker.join(4)
            need(not worker.is_alive(),'idle shutdown')


def fixture():
    d,v,q,net,site=example()
    life=impact(net,site,dict(assumptions(2031,2060,True),allocation='substitute'))
    return d,v,dict(q,life=life['settings'],lifeProof=life['proof']),site,life


def audit():
    idle_connection()
    d,v,q,site,life=fixture()
    original=pack(d.current(q['id'],1))
    def call(**row):
        return d.request(row,None)
    base=call(op='capital-context',**q)['example']
    need(base==context(site,life)['example'],'teaching terms')
    loads=[a['required']-a['placed'] for a in site['years']]
    cases,rejected=[],[]
    plans=0
    def go(name,profile=loads,objective='regret',opening='2048',switch='2048',**rates):
        nonlocal plans
        s=dict(base,rates=dict(RATES,**rates),objective=objective,opening=opening,switch=switch)
        if profile is loads:
            r=calculate(site,life,s)
            need(r['lifeBasis']==basis(life) and r['schema']==SCHEMA and not r['projectWritten']
                 and r['externalAcceptance']=='NOT_ASSERTED','scope')
        else:
            r=solve(profile,2031,s)
        reference(r,profile,2031,s)
        plans+=len(r['plans'])
        cases.append(name)
        return r
    full=go('whole')
    need(full['best']==dict(base='P10',regret='P30',climate='P27') and full['front']==7
         and full['feasible']==27 and full['other']>28,'competing goals')
    near(full['blocked'],7409.77272727273+2*20371.25,'only site rejections')
    need(go('cost',objective='base')['selected']=='P10','cost')
    need(go('climate',objective='climate')['selected']=='P27','impact')
    need(go('holdout',check='999')['best']==full['best'],'holdout leakage')
    need(go('reverse',base='112',stress='31')['best']['base']=='P27','price reversal')
    need(go('budget',budget='0')['selected'] is None,'investment limit')
    need(go('capacity',module='1')['selected'] is None,'connection limit')
    need(go('emissions',limit='1')['selected'] is None,'carbon limit')
    need(go('late',switch='2051')['best']['regret']=='P10','late switch')
    need(go('no-build',outside='30000',limit='2100000')['best']['base']=='P01','external only')
    go('zero-discount',discount='0')
    go('offer',opening='2046',discount='3.125',outside='12000.333')
    def tiny(label,amounts,**kw):
        return go(label,amounts,opening='2031',switch='2031',**kw)
    tied=tiny('ties',[0],build='0',retire='0',fixed='0',embodied='0')
    need(tied['front']==9 and tied['selected']=='P01','tie policy')
    half=tiny('cents',[1],discount='0',base='0.005')
    need(half['plans'][0]['metrics']['base']==.01,'half up')
    hand=tiny('hand',[4,6],module='4',outside='2',local='1',base='8',build='20',
              fixed='2',retire='3',discount='0',embodied='10',ownFactor='2',otherFactor='7')
    x=next(p for p in hand['plans'] if p['orders']==[2031] and p['target']==100)
    need(x['metrics']['base']==51 and x['metrics']['climate']==40,'20 + 6 + 25 and 10 + 16 + 14')
    def refuse(name,fn):
        try:
            fn()
        except (ValueError,TypeError):
            rejected.append(name)
            return
        raise AssertionError('Accepted '+name)
    for k in RATES:
        for i,bad in enumerate(('',1,'-1','NaN','0.1234','1000000001')):
            refuse(k+str(i),lambda:controls(dict(base,rates=dict(RATES,**{k:bad})),2031,2060))
    for k,x in [('size',dict(rates=dict(RATES,module='0'))),('rate',dict(rates=dict(RATES,discount='101'))),
                ('date',dict(asOf='2027-02-29')),('empty',dict(region='')),('source',dict(source='a\nb')),
                ('early',dict(opening='2030')),('late',dict(switch='2061')),('goal',dict(objective='check')),
                ('currency',dict(currency='USD')),('type',dict(provenance='measured')),('unknown',dict(rates={}))]:
        refuse(k,lambda:controls(dict(base,**x),2031,2060))
    refuse('gap',lambda:context(site,dict(life,summary={'net':None})))
    req=dict(q,op='capital-run',settings=base,confirm=True)
    for k,x in [('consent',dict(confirm=1)),('revision',dict(revision=2)),('basis',dict(basis='wrong')),
                ('recovery',dict(recovery='wrong')),('network',dict(networkProof='wrong')),('site',dict(siteProof='wrong')),
                ('life',dict(lifeProof='wrong')),('result',dict(selected='P27')),
                ('stale',dict(op='capital-export',format='csv',proof='wrong'))]:
        refuse(k,lambda:call(**dict(req,**x)))
    def reopen(raw):
        return call(**q,op='capital-restore',data=b64encode(raw).decode())
    def sealed(**changes):
        a=dict(dict(schema=SCHEMA,lifeBasis=basis(life),settings=base),**changes)
        return encode(dict(a,checksum=sha(a)))
    for k,bad in [('foreign',sealed(lifeBasis='other')),('answer',sealed(plans=[])),('truncated',b'{'),
                  ('duplicate',b'{"x":1,"x":1}'),('oversize',b' '*24577),('edited',sealed().replace(b'420000',b'410000')),
                  ('version',sealed(schema='old'))]:
        refuse(k,lambda:reopen(bad))
    need(reopen(export(full,'json'))==base and pack(d.current(q['id'],1))==original,'project integrity')
    return dict(checks=cases,rejected=rejected,plans=plans,years=30,rows=900,idleConnection=True,projectWritten=False)


if __name__=='__main__':
    print(encode(audit()).decode())
