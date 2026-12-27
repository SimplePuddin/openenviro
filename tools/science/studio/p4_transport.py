"""One receiver, explicit daily fleet, FIFO traversal across hourly speed bands."""
from heapq import heappop, heappush
from math import ceil, fsum
from bounds import need, fields
from regional import network, screen, example
from p4_data import number, integer

def parent(year,region):
    return dict(first=year,last=year,peak=year,settings=dict(region=region))

def initial(year):
    return dict(geo=example(parent(year,'OE-01'))['geo'],site='A',closed='AO',restricted='OA',
        shift='480',start='420',service='20',opens='420',closes='1080',maxSlope='10',
        speeds='100 100 100 100 100 100 100 75 60 85 100 100 100 100 100 100 85 65 80 100 100 100 100 100',
        payload='20',fleet='4',loaded='36',empty='24',price='1.5',hourly='24',maintenance='0.3',fixed='3000')

def clock(t,minutes,speeds):
    # Same percentage of free-flow speed on all edges. No instantaneous jumps in elapsed time.
    while minutes>1e-10:
        value=speeds[int(t//60)%24]/100
        limit=(int(t//60)+1)*60
        duration=min(limit-t,minutes/value)
        minutes-=duration*value
        t+=duration
    return t

def fastest(edges,start,goal,banned,t,speeds):
    # With one shared, strictly positive speed profile, integrated free-flow
    # minutes are additive. Rank paths exactly before evaluating the clock.
    queue=[(0,0,(),start)]
    seen=set()
    while queue:
        duration,metres,ids,node=heappop(queue)
        if node==goal:
            arrival=clock(t,duration,speeds)
            return dict(roads=list(ids),km=metres/1000,arrival=arrival,minutes=arrival-t)
        if node in seen:continue
        seen.add(node)
        for key,a,b,m,minutes in edges:
            if key not in banned and node==a and b not in seen:
                heappush(queue,(duration+minutes,metres+m,ids+(key,),b))
    return None

def circuit(net,site,deny,close,c,start):
    out=fastest(net['edges'],net['origin'],site,{deny,close},start,c['speeds'])
    if not out:return dict(issue='outbound',start=start)
    arrival=out['arrival']
    unload=max(arrival,c['opens'])
    end=unload+c['service']
    ret=fastest(net['edges'],site,net['origin'],{close},end,c['speeds'])
    issue='return' if not ret else 'window' if end>c['closes']+1e-8 else 'shift' if ret['arrival']>c['start']+c['shift']+1e-8 else ''
    return dict(start=start,out=out,wait=unload-arrival,back=ret,issue=issue,finish=ret['arrival'] if ret else None)

def annual(net,site,deny,close,c,trips,days,obstacles):
    first=c['start']
    rounds=[]
    failed=None
    while len(rounds)<min(trips,1440):
        tour=circuit(net,site,deny,close,c,first)
        if tour['issue']:
            failed=tour
            break
        rounds.append(tour)
        first=tour['finish']
    n=len(rounds)
    need_count=ceil(trips/(n*days)) if n else None
    issues=list(obstacles)
    if not rounds:issues.append(failed['issue'])
    elif need_count>c['fleet']:issues.append('fleet')
    status=dict(issues=issues,first=rounds[0] if n else failed,rounds=rounds,limitedBy=failed,
                dailyMax=n,vehicles=need_count,trips=trips,totals=None)
    if issues:return status
    # Fill identical shifts before the last partial shift. Every last partial load travels both legs.
    full,part=divmod(trips,n)
    def total(fn):return fsum((full+int(i<part))*fn(tour) for i,tour in enumerate(rounds))
    loaded=total(lambda t:t['out']['km'])
    empty=total(lambda t:t['back']['km'])
    hours=total(lambda t:t['finish']-t['start'])/60
    wait=total(lambda t:t['wait'])
    litres=(loaded*c['loaded']+empty*c['empty'])/100
    costs=dict(fuel=c['price']*litres,labour=c['hourly']*hours,upkeep=(loaded+empty)*c['maintenance'],fixed=need_count*c['fixed'])
    status['totals']=dict(loaded=loaded,empty=empty,hours=hours,wait=wait,litres=litres,costs=costs,eur=fsum(costs.values()))
    return status

def benchmark():
    # NPS map page 5. Distances only. At a hypothetical one mile per minute.
    edges=[]
    for a,b,miles in [('N','C',12),('N','M',21),('M','T',18),('T','C',19)]:
        for u,v in ((a,b),(b,a)):edges.append([u+v,u,v,miles*1609.344,miles])
    return [fastest(edges,'N','C',set(case),0,[100]*24) for case in [[],['NC'],['NC','NM']]]

def haul(s,info):
    fields(s,'geo site closed restricted shift start service opens closes maxSlope speeds payload fleet loaded empty price hourly maintenance fixed')
    g=s['geo']
    net=network(g,parent(info['year'],g['profile']['region']))
    m=g['profile']
    need(m['region']==info['region'],'regionalRegion')
    need(m['licence'].casefold() not in ('n/a','belirsiz','?','unbekannt','bilinmiyor'),'rights')
    site=s['site']
    need(site in net['sites'],'field:site')
    ids=[e[0] for e in net['edges']]
    for k in ['closed','restricted']:need(s[k] in ['']+ids,'field:'+k)
    c={k:integer(s[k],k,lo,hi) for k,lo,hi in [('shift',1,1440),('start',0,1439),('service',0,720),('opens',0,1439),
       ('closes',1,1440),('maxSlope',0,100),('fleet',0,5000)]}
    need(c['opens']<c['closes'] and c['start']+c['shift']<=1440,'field:shift')
    for k in ['loaded','empty','price','hourly','maintenance','fixed']:c[k]=number(s[k],k)
    need(type(s['speeds']) is str and len(s['speeds'])<=180,'field:speeds')
    c['speeds']=[integer(v,'speeds',10,150) for v in s['speeds'].split()]
    need(len(c['speeds'])==24,'field:speeds')
    payload=round(number(s['payload'],'payload',.001,100,3)*1e6)
    trips=(info['grams']+payload-1)//payload
    limits={k:screen(net,k,c) for k in net['sites']}
    reasons=limits[site]['excluded']+['missing-'+x for x in net['missing']]
    scenarios={}
    for label,ban,closed in [('base','',''),('access',s['restricted'],''),('closed',s['restricted'],s['closed'])]:
        scenarios[label]=annual(net,site,ban,closed,c,trips,info['days'],reasons)
    return dict(options=scenarios,sites=limits,missing=net['missing'],benchmark=benchmark())
