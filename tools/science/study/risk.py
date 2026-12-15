"""Finite stresses. A plan fixes installed equipment, not the next 25 years of dispatch."""
from copy import deepcopy
from bounds import fields,need,num,integer,sha
from assessment import Study
from planning import solve,compact


def shocks(st,rows):
    need(type(rows) is list and 1<=len(rows)<=24,'stress cases')
    yield 'baseline',{},st,{}
    seen={'baseline'}
    for row in rows:
        fields(row,'name changes')
        name,d=row['name'],row['changes']
        need(isinstance(name,str) and name.isascii() and name.isidentifier() and name not in seen,'case id')
        seen.add(name)
        need(isinstance(d,dict) and d and set(d)<={'fibre','grid','k','outage','gate'},'stress keys')
        spec,s=deepcopy((st.spec,st.s))
        p=spec['prices']
        for k,c in [('fibre','productEURt'),('gate','storedEURt')]:
            if k in d:p[c]*=num(d[k],0,5,k)
        if 'grid' in d:p['purchaseIndex']=[x*num(d['grid'],0,5) for x in p['purchaseIndex']]
        if 'k' in d:s['gas']['k']*=num(d['k'],0,5)
        outages={}
        if 'outage' in d:
            o=d['outage']
            fields(o,'year plant fractionOnline')
            outages[integer(o['year'],st.years[0]['year'],st.years[-1]['year'])-st.years[0]['year'],
                    o['plant']]=num(o['fractionOnline'],0,1)
        yield name,d,Study(spec,s,st.years),outages


def screen(st,plans,rows,seconds=10):
    choices=sorted({tuple(sorted(p['built'])) for p in plans})
    need(0<len(choices)<=12,'candidate set')
    cases=[]
    for name,delta,case,outages in shocks(st,rows):
        def opt(b=None):return compact(solve(case,built=b,outages=outages,seconds=seconds))
        oracle=opt()
        policies=[]
        for b in choices:
            result=opt(b)
            regret=None
            if result['status']==oracle['status']=='OPTIMAL':
                regret=result['plan']['metrics']['npc']-oracle['plan']['metrics']['npc']
                need(regret>=-1e-4,'invalid regret')
                regret=max(0,regret)
            policies.append(dict(build=list(b),result=result,regret=regret))
        cases.append(dict(name=name,changes=delta,input=sha([case.source,delta]),oracle=oracle,policies=policies))
    stats=[]
    for i,b in enumerate(choices):
        rs=[c['policies'][i] for c in cases]
        valid=[r for r in rs if r['regret'] is not None]
        def limits(k):
            a=[r['result']['plan']['metrics'][k] for r in valid]
            return [min(a),max(a)] if a else None
        stats.append(dict(build=list(b),infeasible=[c['name'] for c,r in zip(cases,rs)
                       if r['result']['status']=='INFEASIBLE'],paired=len(valid),
                       worst=max(r['regret'] for r in valid) if len(valid)==len(cases) else None,
                       npc=limits('npc'),climate=limits('climate')))
    known=all(c['oracle']['status']=='OPTIMAL' and all(p['result']['status'] in ('OPTIMAL','INFEASIBLE')
            for p in c['policies']) for c in cases)
    ok=[s for s in stats if s['worst'] is not None]
    winner=min(ok,key=lambda s:s['worst']) if known and ok else None
    oat=[]
    for c in cases[1:]:
        if len(c['changes'])!=1 or 'outage' in c['changes'] or not known:continue
        base=cases[0]['oracle']['plan']
        for p in c['policies']:
            if sorted(base['built'])==p['build'] and p['regret'] is not None:
                oat.append(dict(factor=next(iter(c['changes'])),name=c['name'],
                          signedNPC=p['result']['plan']['metrics']['npc']-base['metrics']['npc'],
                          signedClimate=p['result']['plan']['metrics']['climate']-base['metrics']['climate'],
                          switchRequired=p['regret']>1e-4,regret=p['regret']))
    return dict(schema='oe-regret/1',status='EVALUATED' if known else 'INCOMPLETE',
                scope='synthetic finite stresses, unrestricted NPC recourse, no probabilities',
                cases=cases,policies=stats,minimax=winner,
                screening=sorted(oat,key=lambda r:(-r['regret'],-abs(r['signedNPC']))))
