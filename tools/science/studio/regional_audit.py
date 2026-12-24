"""Exhaustive simple paths and independent conservation on a small offline network."""
from base64 import b64encode
from copy import deepcopy
from math import ceil
from bounds import encode, need, near
from city_desk import pack
from capital_audit import fixture
import capital
from regional import (calculate, controls, example, export, network, path, restore,
                      selected, solve, LIMIT, RANGES)


def parents():
    d,v,q,site,life=fixture()
    p=capital.calculate(site,life,capital.context(site,life)['example'])
    return d,v,dict(q,capital=p['settings'],capitalProof=p['proof']),p


def reference(report):
    """Test both directions against all loop-free paths and account from a separate rate sheet."""
    g=report['settings']['geo']
    edges=[(f['id'],f['properties']) for f in g['features'] if f['properties']['role']=='road']
    for mode,closed in [('open',''),('closed','OA')]:
        def all_paths(here,end,visited=()):
            if here==end:
                yield 0,0,[]
            elif here not in visited:
                for key,e in edges:
                    if key!=closed and e['start']==here:
                        for d,t,tail in all_paths(e['end'],end,visited+(here,)):
                            yield 1000*e['length']+d,e['minutes']+t,[key]+tail
        for node,route in report['routes'].items():
            for label,src,dst in [('out','O',node),('back',node,'O')]:
                m,t,ids=min(all_paths(src,dst))
                need(route[mode][label]==dict(m=m,minutes=t,roads=ids),'simple paths')
        group=report['scenarios'][mode]
        need(group['best']==('A' if mode=='open' else 'B'),'site choice')
        for option in group['options']:
            key=option['site']
            need(option['faults']==(['protected'] if key=='C' else []),'screen')
            for y in option['annual']:
                yr=y['year']
                expected=7409.77272727273 if yr==2048 else 20371.25 if yr in (2049,2050) else 0
                near(y['local']+y['outside'],expected,'mass')
                local=1000 if yr in (2049,2050) else 0
                outside=371 if yr==2048 else 19 if local else 0
                a,b,t={'A':(19,6,68) if closed and yr>=2049 else (5,6,42),'B':(9,9,52),'C':(3,3,32)}[key]
                loaded,empty=a*local+13*outside,b*local+11*outside
                fuel=0.36*loaded+0.24*empty
                minutes=local*t+outside*63
                vehicles=int(local>0)+int(outside>0)
                cost=3000*vehicles+1.5*fuel+0.4*minutes+0.3*(loaded+empty)
                for name,value in dict(trips=local+outside,vehicles=vehicles,loadedKm=loaded,emptyKm=empty,
                    hours=minutes/60,litres=fuel,euros=cost,kg=2.6*fuel).items():
                    near(y['total'][name],value,'hand '+name)
                for prefix in ('local','outside'):
                    trips=y[prefix+'Trip']['trips']
                    need(trips==ceil(y[prefix]/20),'partial last trip')
        v=group['total']
        near(v['euros'],101342.42 if closed else 82662.42,'fleet')
        near(v['litres'],13793.88 if closed else 9473.88,'litres')
        near(v['kg'],35864.088 if closed else 24632.088,'carbon')
        need(v['trips']==2409 and v['vehicles']==5,'dedicated fleet')


def audit():
    d,v,q,parent=parents()
    original=pack(d.current(q['id'],1))
    def request(op,**extra):
        return d.request(dict(q,op='regional-'+op,**extra),None)
    s=request('context')['example']
    need(s==example(parent),'context')
    checks=[]
    rejected=[]
    def check(name,test):
        need(test,name)
        checks.append(name)
    def refuse(name,fn):
        try:fn()
        except ValueError:
            rejected.append(name)
            return
        raise AssertionError(name)
    full=request('run',settings=s,confirm=True)
    reference(full)
    check('benchmark',not full['projectWritten'] and not full['addedToInvestment'] and
          full['externalAcceptance']=='NOT_ASSERTED' and full['plan']=='P30')
    def run(**kw):
        return calculate(parent,dict(s,**kw))['scenarios']['closed']
    def copy():
        return deepcopy(s['geo'])
    def feature(g,key):
        return next(x for x in g['features'] if x['id']==key)
    def remove(role):
        g=copy()
        g['features']=[f for f in g['features'] if f['properties']['role']!=role]
        return g
    check('no-return',run(close='AO')['options'][0]['faults']==['local-back'])
    check('no-outbound',run(close='OE')['best'] is None)
    check('shift',run(shift='62',fleet='5')['best'] is None and run(shift='63',fleet='5')['best']=='B')
    check('fleet',run(fleet='1')['best'] is None and run(fleet='2')['best']=='B')
    check('slope',run(maxSlope='6')['best']=='A' and run(maxSlope='7')['best']=='B')
    check('after-demand',run(since='2051')['best']=='A')
    check('water',run(geo=with_buffer(copy(),'water',2),since='2051')['best']=='B')
    check('settlement',run(geo=with_buffer(copy(),'settlement',2))['best']=='A')
    g=copy()
    feature(g,'X')['geometry']['coordinates'][0][0][0]=11.98
    for idx in (3,4):feature(g,'X')['geometry']['coordinates'][0][idx][0]=11.98
    check('boundary',run(geo=g)['options'][2]['faults']==['protected'])
    for role in ['water','settlement','protected','road','slope']:
        if role=='slope':
            g=copy()
            feature(g,'C')['properties']['slopePct']=None
        else:g=remove(role)
        r=calculate(parent,dict(s,geo=g,close='' if role=='road' else 'OA'))
        check('missing-'+role,r['missing']==[role] and all(a['best'] is None for a in r['scenarios'].values()))
    g=copy()
    g['profile'].update(distanceUnit='m',payloadUnit='t')
    for f in g['features']:
        for k in ('length','buffer'):
            if k in f['properties']:f['properties'][k]=round(f['properties'][k]*1000)
    check('units',run(geo=g,payload='20')==full['scenarios']['closed'])
    g=copy()
    g['features'].reverse()
    check('order',run(geo=g)==full['scenarios']['closed'])
    g=copy()
    feature(g,'JA')['properties'].update(length=7,minutes=3)
    feature(g,'OJ')['properties'].update(length=7,minutes=11)
    check('short-detour',run(geo=g)['best']=='A')
    check('tie',path([['Z','O','A',9,2],['K','O','A',9,2],['B','O','A',9,3]],'O','A',None)['roads']==['K'])
    for name,value in [('none',0),('outside',20.001)]:
        r=solve([dict(year=2049,local=0,outside=value)],s,*controls(s,parent))['scenarios']['open']
        check(name,(r['best']=='E' and r['total']['trips']==2) if value else r['total'] is None)
    g=copy()
    g['profile'].update(permission='local',provenance='declared')
    private=calculate(parent,dict(s,geo=g))
    check('local-only',private['scenarios']==full['scenarios'])
    for fmt in ['geojson','json','csv']:
        refuse('local-'+fmt,lambda:export(private,fmt))
    raw=export(full,'json')
    check('reopen',restore(raw,parent)==s and export(full,'geojson')==encode(s['geo']))
    for key in RANGES:
        for i,bad in enumerate(('',False,'-1','1e1','1.0001','99999999')):
            refuse(key+str(i),lambda:controls(dict(s,**{key:bad}),parent))
    def change(name,key,value):
        g=copy()
        g['profile'][key]=value
        refuse(name,lambda:network(g,parent))
    for key,value in dict(schema='old',level='country',scope='collection',region='other',country='X',
            crs='EPSG:3857',sourceId='',issued='2026-02-30',accessed='2025-01-01',dataYear=2027,
            licence='unknown',permission='unknown',credit='',provenance='measured',distanceUnit='mi',
            payloadUnit='lb',currency='USD',priceYear=2030,start=2032,end=2059,resolutionM=0).items():
        change(key,key,value)
    for name,key,field,value in [
        ('longitude','O','coordinates',[181,45]),('latitude','A','coordinates',[12,-95]),
        ('height','C','coordinates',[12,45,1]),('geometry','A','type','Polygon'),
        ('endpoint','OA','coordinates',[[12,45],[12.04,45.05]]),('ring','X','coordinates',[[]]),
        ('road','OA','length',1),('precision','OA','length',5.0001),('minute','EO','minutes',0),
        ('direction','AO','start','O'),('radius','W','buffer',-1),('property','B','extra','x'),
        ('negative','A','slopePct',-1)]:
        g=copy()
        feature(g,key)['geometry' if field in ('coordinates','type') else 'properties'][field]=value
        refuse(name,lambda:network(g,parent))
    for name,key,val in [('integer','shift','5.5'),('zero','payload','0'),('bad-closure','close','A'),
                         ('before','since','2030'),('after','since','2061')]:
        refuse(name,lambda:controls(dict(s,**{key:val}),parent))
    for name,val in [('formula','=CMD'),('duplicate','A')]:
        g=copy()
        feature(g,'B')['id']=val
        refuse(name,lambda:network(g,parent))
    refuse('missing-origin',lambda:network(remove('origin'),parent))
    refuse('missing-sites',lambda:network(remove('site'),parent))
    refuse('no-plan',lambda:selected(dict(parent,selected=None)))
    refuse('consent',lambda:request('run',settings=s,confirm=False))
    export_args=dict(settings=s,confirm=True,proof=full['proof'],release=True,format='json')
    refuse('release',lambda:request('export',**dict(export_args,release=False)))
    refuse('proof',lambda:request('export',**dict(export_args,proof='wrong')))
    refuse('capital',lambda:request('context',capitalProof='old'))
    refuse('revision',lambda:request('context',revision=2))
    refuse('foreign',lambda:restore(raw,dict(parent,selected='P01')))
    refuse('edited',lambda:restore(raw.replace(b'"20000"',b'"10000"'),parent))
    refuse('duplicate-key',lambda:restore(b'{"a":1,"a":2}',parent))
    refuse('truncated',lambda:restore(raw[:-2],parent))
    refuse('oversize',lambda:restore(raw+b' '*LIMIT,parent))
    refuse('format',lambda:export(full,'html'))
    check('recovery',d.request(dict(q,op='regional-restore',data=b64encode(raw).decode()),None)==s
          and original==pack(d.current(q['id'],1)))
    return dict(checks=checks,rejected=rejected,years=30,rows=180,paths=16,projectWritten=False)


def with_buffer(g,role,value):
    next(f['properties'] for f in g['features'] if f['properties']['role']==role)['buffer']=value
    return g
