"""Offline screening of one approved residual schedule. No edits or external lookups."""
from base64 import b64decode, b64encode
from datetime import date
from fractions import Fraction as F
from heapq import heappop, heappush
from math import ceil, fsum
from pathlib import Path
import re
import subprocess

from bounds import ROOT, encode, fields, need, near, parse, sha
from bridge import digest
from places import arc, point
from capital import review as investment

SCHEMA='oe-regional-haul/1'
REF='id revision basis recovery network networkProof site siteProof life lifeProof'
LIMIT=65536
RANGES=dict(payload=(1,100000),days=(1,365),shift=(1,1440),service=(0,1440),fleet=(0,1000),
            maxSlope=(0,100),loaded=(0,300),empty=(0,300),price=(0,100),factor=(0,50),
            hourly=(0,10000),maintenance=(0,1000),fixed=(0,10000000))
METRICS='trips vehicles loadedKm emptyKm hours litres fuel labour upkeep fixed euros kg'.split()


def example(parent):
    """Entirely invented graph. No city, traffic or supplier data."""
    first=parent['first']
    meta=dict(schema='oe-road-profile/1',region=parent['settings']['region'],country='XX',level='service-area',
              scope='residual-haul',sourceId='OE-ROAD-01',title='Teaching network',publisher='OpenEnviro',
              version='1',issued='2026-01-01',accessed='2026-01-01',dataYear=2026,resolutionM=10,
              licence='Teaching fixture',credit='OpenEnviro',permission='share',provenance='synthetic',
              crs='OGC:CRS84',distanceUnit='km',payloadUnit='kg',currency='EUR',priceYear=first,
              start=first,end=parent['last'])
    features=[]
    def add(key,role,kind,coords,**other):
        features.append(dict(type='Feature',id=key,properties=dict(role=role,**other),
                             geometry=dict(type=kind,coordinates=coords)))
    pts=dict(O=[12,45],A=[12.04,45],B=[12,45.05],C=[11.98,45.01],E=[11.90,45],J=[12.04,45.055])
    for key,role in [('O','origin'),('E','external'),('J','junction')]:
        add(key,role,'Point',pts[key])
    for key,slope in zip('ABC',(4,7,2)):
        add(key,'site','Point',pts[key],slopePct=slope)
    add('W','water','Point',[12.023,45],buffer=0.6)
    add('S','settlement','Point',[12,45.062],buffer=0.8)
    add('X','protected','Polygon',[[[11.97,45],[11.99,45],[11.99,45.02],[11.97,45.02],[11.97,45]]])
    for key,d,m in [('OA',5,10),('AO',6,12),('OJ',10,19),('JA',9,17),('OB',9,16),
                    ('BO',9,16),('OE',13,22),('EO',11,21),('OC',3,6),('CO',3,6)]:
        a,b=key
        add(key,'road','LineString',[pts[a],pts[b]],start=a,end=b,length=d,minutes=m)
    return dict(geo=dict(type='FeatureCollection',profile=meta,features=features),close='OA',
                since=str(parent['peak']),payload='20000',days='250',shift='480',service='20',fleet='4',
                maxSlope='10',loaded='36',empty='24',price='1.5',factor='2.6',hourly='24',
                maintenance='0.3',fixed='3000')


def selected(parent):
    need(parent['selected'] is not None,'regionalPlan')
    return next(a['annual'] for a in parent['plans'] if a['code']==parent['selected'])


def basis(parent):
    return sha({k:parent[k] for k in ('schema','lifeBasis','settings','selected')})


def context(parent):
    years=selected(parent)
    return dict(plan=parent['selected'],region=parent['settings']['region'],first=parent['first'],
                last=parent['last'],local=fsum(y['local'] for y in years),outside=fsum(y['outside'] for y in years),
                example=example(parent))


def integer(x,lo,hi):
    need(type(x) is int and lo<=x<=hi,'regionalFile')
    return x


def checked_point(x):
    point(x)
    return [int(a) if a==int(a) else a for a in x]


def network(g,parent):
    fields(g,'type profile features')
    p=g['profile']
    fields(p,'schema region country level scope sourceId title publisher version issued accessed dataYear '
             'resolutionM licence credit permission provenance crs distanceUnit payloadUnit currency priceYear start end')
    need(g['type']=='FeatureCollection' and p['schema']=='oe-road-profile/1' and p['crs']=='OGC:CRS84','regionalCRS')
    for k in 'region country sourceId title publisher version issued accessed licence credit'.split():
        v=p[k]
        need(type(v) is str and v.isprintable() and len(v)<=120 and v.strip()==v and v,'regionalFile')
    need(p['permission'] in ('local','share') and p['licence'].lower() not in ('unknown','none','-'),'regionalRights')
    need(p['provenance'] in ('synthetic','declared') and re.fullmatch('[A-Z]{2}',p['country']) and
         p['level']=='service-area' and p['scope']=='residual-haul' and
         p['region']==parent['settings']['region'],'regionalRegion')
    issued,accessed=(date.fromisoformat(p[k]) for k in ('issued','accessed'))
    need(issued.isoformat()==p['issued'] and accessed.isoformat()==p['accessed'] and issued<=accessed,'regionalFile')
    integer(p['dataYear'],1,issued.year)
    integer(p['resolutionM'],1,10000)
    for key in ('priceYear','start','end'):
        integer(p[key],1,9999)
    need(p['priceYear']==parent['first'] and p['start']<=parent['first']<=parent['last']<=p['end'],'regionalRegion')
    need(p['currency']=='EUR' and p['distanceUnit'] in ('m','km') and p['payloadUnit'] in ('kg','t'),'regionalUnit')
    def metres(x):
        need(type(x) in (int,float) and 0<=x<=2_000_000,'regionalUnit')
        m=F(str(x))*(1000 if p['distanceUnit']=='km' else 1)
        need(m.denominator==1 and m<=2_000_000,'regionalUnit')
        return int(m)
    features=g['features']
    need(type(features) is list and 1<=len(features)<=128 and len(encode(g))<=48000,'regionalFile')
    ids=set()
    nodes,sites,receivers,roads,boxes,buffers={},{},{},[],[],[]
    for f in features:
        fields(f,'type id properties geometry')
        k,r,geom=f['id'],f['properties'],f['geometry']
        need(f['type']=='Feature' and type(k) is str and re.fullmatch('[A-Z][A-Z0-9_]{0,11}',k) and k not in ids,
             'regionalFile')
        ids.add(k)
        fields(geom,'type coordinates')
        need(type(r) is dict and type(r.get('role')) is str,'regionalFile')
        role=r['role']
        attrs={'site':' slopePct','road':' start end length minutes','water':' buffer','settlement':' buffer'}
        fields(r,'role'+attrs.get(role,''))
        shape={'road':'LineString','protected':'Polygon'}.get(role,'Point')
        need(shape==geom['type'],'regionalCRS')
        c=geom['coordinates']
        if role=='road':
            need(type(c) is list and len(c)==2 and all(type(r[j]) is str for j in ('start','end')),'regionalFile')
            geom['coordinates']=[checked_point(x) for x in c]
            roads.append((k,r['start'],r['end'],metres(r['length']),integer(r['minutes'],1,1440),c))
        elif role=='protected':
            need(type(c) is list and len(c)==1 and type(c[0]) is list and len(c[0])==5,'regionalCRS')
            ring=[checked_point(x) for x in c[0]]
            geom['coordinates']=[ring]
            (a,b),(e,h),(x,y),(u,v),z=ring
            need(a==u<x==e and b==h<y==v and x-a<180 and z==[a,b],'regionalCRS')
            boxes.append((a,b,x,y))
        else:
            geom['coordinates']=checked_point(c)
            if role in ('water','settlement'):
                buffers.append((role,c,metres(r['buffer'])))
                continue
            need(role in ('origin','external','junction','site') and c not in nodes.values(),'regionalFile')
            nodes[k]=c
            if role=='site':
                sites[k]=None if r['slopePct'] is None else integer(r['slopePct'],0,1000)
            elif role!='junction':
                need(role not in receivers,'regionalFile')
                receivers[role]=k
    need(len(receivers)==2 and 1<=len(sites)<=6 and len(nodes)<=24,'regionalFile')
    links=[]
    for k,a,b,m,t,c in roads:
        need(a!=b and a in nodes and b in nodes and c==[nodes[a],nodes[b]] and m>0 and
             abs(c[0][0]-c[1][0])<180 and m>=1000*arc(*c),'regionalRoad')
        links.append([k,a,b,m,t])
    missing=[key for key in ('water','settlement') if not any(k==key for k,_,_ in buffers)]
    if not boxes:missing.append('protected')
    if not roads:missing.append('road')
    if None in sites.values():missing.append('slope')
    return dict(nodes=nodes,sites=sites,edges=links,boxes=boxes,buffers=buffers,missing=missing,**receivers)


def controls(s,parent):
    fields(s,'geo close since '+' '.join(RANGES))
    net=network(s['geo'],parent)
    for key in ('since','close'):
        need(type(s[key]) is str,'regionalInput:'+key)
    need(s['close'] in ([e[0] for e in net['edges']] or ['']),'regionalInput:close')
    need(re.fullmatch('[0-9]{4}',s['since']) and parent['first']<=int(s['since'])<=parent['last'],'regionalInput:since')
    c={}
    for k,(lo,hi) in RANGES.items():
        v=s[k]
        need(type(v) is str and re.fullmatch(r'[0-9]{1,8}(?:\.[0-9]{1,3})?',v),'regionalInput:'+k)
        x=F(v)
        if k=='payload' and s['geo']['profile']['payloadUnit']=='t':x*=1000
        need(lo<=x<=hi and (k not in ('payload','days','shift','service','fleet') or x.denominator==1),
             'regionalInput:'+k)
        c[k]=x
    return net,c


def path(edges,src,dst,closed):
    """Shortest directed path by metres, then minutes, then ordered road identifiers."""
    heap=[(0,0,(),src)]
    seen=set()
    while heap:
        m,t,ids,node=heappop(heap)
        if node==dst:return dict(m=m,minutes=t,roads=list(ids))
        if node in seen:continue
        seen.add(node)
        for k,a,b,d,h in edges:
            if a==node and k!=closed:heappush(heap,(m+d,t+h,ids+(k,),b))
    return None


def screen(net,key,c):
    p=net['nodes'][key]
    slope=net['sites'][key]
    reasons=[]
    if any(a<=p[0]<=x and b<=p[1]<=y for a,b,x,y in net['boxes']):reasons.append('protected')
    if slope is not None and slope>c['maxSlope']:reasons.append('slope')
    gaps={}
    for role,q,m in net['buffers']:
        gap=1000*arc(p,q)-m
        gaps[role]=min(gaps.get(role,gap),gap)
        if gap<=0 and role not in reasons:reasons.append(role)
    return dict(slope=slope,gaps={k:round(v,3) for k,v in gaps.items()},excluded=reasons)


def trip(load,route,c):
    if not load:return dict(status='idle',**dict.fromkeys(METRICS,0))
    a,b=route['out'],route['back']
    if not a or not b:return dict(status='out' if not a else 'back')
    cycle=a['minutes']+b['minutes']+c['service']
    daily=c['shift']//cycle
    if not daily:return dict(status='shift',minutes=int(cycle))
    trips=ceil(F(str(load))*1000/c['payload'])
    vehicles=ceil(trips/(daily*c['days']))
    km,empty=(F(r['m']*trips,1000) for r in (a,b))
    hours=cycle*trips/60
    litres=(km*c['loaded']+empty*c['empty'])/100
    costs=[litres*c['price'],hours*c['hourly'],(km+empty)*c['maintenance'],vehicles*c['fixed']]
    values=[trips,vehicles,km,empty,hours,litres,*costs,sum(costs),litres*c['factor']]
    return dict(status='ok',minutes=int(cycle),daily=daily,**dict(zip(METRICS,map(float,values),strict=True)))


def totals(rows):
    return {k:fsum(r[k] for r in rows) for k in METRICS}


def solve(loads,s,net,c):
    local=any(x['local'] for x in loads)
    active=local or any(x['outside'] for x in loads)
    home,other=net['origin'],net['external']
    places=sorted(net['sites']) if local else [None]
    routes={}
    for k in sorted(set(net['sites'])|{other}):
        legs={}
        for label,closed in [('open',None),('closed',s['close'])]:
            legs[label]=dict(out=path(net['edges'],home,k,closed),back=path(net['edges'],k,home,closed))
        routes[k]=dict(airKm=round(arc(net['nodes'][home],net['nodes'][k]),6),**legs)
    sites={k:screen(net,k,c) for k in net['sites']}
    scenarios={}
    for mode in ('open','closed'):
        options=[]
        for key in places:
            rows=[]
            for y in loads:
                state='closed' if mode=='closed' and y['year']>=int(s['since']) else 'open'
                a=trip(y['local'],routes[key][state] if key else {},c)
                b=trip(y['outside'],routes[other][state],c)
                faults=[j+'-'+r['status'] for j,r in [('local',a),('outside',b)] if r['status'] not in ('ok','idle')]
                required=None if faults else a['vehicles']+b['vehicles']
                if required is not None and required>c['fleet']:faults.append('fleet')
                rows.append(dict(**y,state=state,localTrip=a,outsideTrip=b,required=required,faults=faults,
                                 total=None if faults else totals([a,b])))
            faults=(['missing'] if net['missing'] else [])+(sites[key]['excluded'] if key else [])
            faults+=sorted({f for y in rows for f in y['faults']})
            if not active:faults.append('idle')
            summary=None if faults else totals([y['total'] for y in rows])
            options.append(dict(site=key,annual=rows,faults=faults,total=summary))
        valid=[a for a in options if a['total']]
        lead=min(valid,key=lambda a:(a['total']['euros'],a['site'])) if valid else None
        scenarios[mode]=dict(options=options,best=(lead['site'] or other) if lead else None,
                             total=lead['total'] if lead else None)
    _parity(loads,s,net,scenarios)
    return dict(routes=routes,sites=sites,missing=net['missing'],origin=home,external=other,scenarios=scenarios,
                local=local,active=active)


def _parity(loads,s,net,scenarios):
    proc=subprocess.run(['node','--import','./tools/connect/deny_net.mjs',Path(__file__).with_suffix('.ts')],
        input=encode(dict(loads=loads,s=s,origin=net['origin'],external=net['external'])),cwd=ROOT,
        capture_output=True,timeout=35)
    need(proc.returncode==0,'regionalParity')
    results=parse(proc.stdout,12*1024**2)
    for mode,group in scenarios.items():
        for opt in group['options']:
            for y,other in zip(opt['annual'],results[mode][opt['site'] or '-'],strict=True):
                need(y['year']==other['year'] and y['faults']==other['faults'],'regionalParity')
                for k in ('localTrip','outsideTrip'):
                    a,b=y[k],other[k]
                    need(a['status']==b['status'],'regionalParity')
                    for j in a.keys()-{'status'}:near(a[j],b[j],'regionalParity:'+j)


def calculate(parent,s):
    net,c=controls(s,parent)
    loads=[{k:y[k] for k in ('year','local','outside')} for y in selected(parent)]
    r=dict(schema=SCHEMA,capitalBasis=basis(parent),plan=parent['selected'],settings=s,profileHash=sha(s['geo']),
           **solve(loads,s,net,c),projectWritten=False,addedToInvestment=False,externalAcceptance='NOT_ASSERTED')
    return dict(r,proof=sha(r))


def export(r,kind):
    need(r['settings']['geo']['profile']['permission']=='share','regionalRights')
    if kind=='geojson':return encode(r['settings']['geo'])
    if kind=='json':
        data={k:r[k] for k in ('schema','capitalBasis','settings')}
        return encode(dict(data,checksum=sha(data)))
    need(kind=='csv','regionalFile')
    def road(p):
        return '>'.join(p['roads']) if p else ''
    rows=[['plan','scenario','site','winner','year','closed','siteIssues','missing','annualIssues','local_t',
           'external_t','required','localOut','localBack','externalOut','externalBack','trips','vehicleYears',
           'loaded_km','empty_km','hours','L','fuel_EUR','labour_EUR','upkeep_EUR','fixed_EUR','fleet_EUR',
           'kgCO2e','eligibleTotal_EUR','eligibleTotal_kgCO2e','profileSHA256','capitalBasis','settingsSHA256']]
    cfg=sha(r['settings'])
    for mode,group in r['scenarios'].items():
        for opt in group['options']:
            key=opt['site'] or r['external']
            for y in opt['annual']:
                paths=[]
                for load,node in [('local',opt['site']),('outside',r['external'])]:
                    paths.extend(road(r['routes'][node][y['state']][k]) if y[load] else '' for k in ('out','back'))
                sums=opt['total'] if opt['total'] and y is opt['annual'][-1] else {}
                rows.append([r['plan'],mode,key,int(group['best']==key),y['year'],
                    r['settings']['close'] if y['state']=='closed' else '','+'.join(opt['faults']),
                    '+'.join(r['missing']),'+'.join(y['faults']),y['local'],y['outside'],
                    y['required'] if y['required'] is not None else '',*paths,
                    *((y['total'] or {}).get(k,'') for k in METRICS),sums.get('euros',''),sums.get('kg',''),
                    r['profileHash'],r['capitalBasis'],cfg])
    return ''.join(','.join(map(str,row))+'\r\n' for row in rows).encode()


def restore(raw,parent):
    data=parse(raw,LIMIT)
    if type(data) is dict and data.get('type')=='FeatureCollection':
        net=network(data,parent)
        return dict(geo=data,since='',close=net['edges'][0][0] if net['edges'] else '',**dict.fromkeys(RANGES,''))
    fields(data,'schema capitalBasis settings checksum')
    need(data.pop('checksum')==sha(data) and data['schema']==SCHEMA and data['capitalBasis']==basis(parent),'regionalBasis')
    s=data['settings']
    controls(s,parent)
    return s


def review(desk,q):
    op=q['op']
    fields(q,'op '+REF+' capital capitalProof'+{'regional-context':'','regional-run':' settings confirm',
           'regional-export':' settings confirm proof format release','regional-restore':' data'}[op])
    if op in ('regional-run','regional-export'):need(q['confirm'] is True,'consent')
    if op=='regional-export':need(q['release'] is True,'regionalRights')
    parent=investment(desk,dict({k:q[k] for k in REF.split()},op='capital-run',confirm=True,settings=q['capital']))
    need(q['capitalProof']==parent['proof'],'conflict')
    selected(parent)
    if op=='regional-context':return context(parent)
    try:
        if op=='regional-restore':
            need(type(q['data']) is str and len(q['data'])<=87384,'regionalFile')
            return restore(b64decode(q['data'],validate=True),parent)
        r=calculate(parent,q['settings'])
    except (ValueError,TypeError,KeyError,IndexError,UnicodeError,OverflowError) as ex:
        if isinstance(ex,ValueError) and str(ex).startswith('regional'):raise
        raise ValueError('regionalFile') from ex
    if op=='regional-run':return r
    need(q['proof']==r['proof'],'conflict')
    raw=export(r,q['format'])
    return dict(data=b64encode(raw).decode(),sha256=digest(raw))
