"""Trace one approved city, its landfill geometry and a separate fleet screen."""
from base64 import b64decode, b64encode
from datetime import date
from fractions import Fraction as F
from math import fsum
from pathlib import Path
import re
import subprocess

from bounds import ROOT, fields, need, near, encode, parse, sha
from bridge import digest
import life_cycle
import capital
import regional

SCHEMA='oe-cell-report/1'
LIMIT=921600
LANGS=('en','tr','de')
REF=regional.REF+' capital capitalProof regional regionalProof'
KEYS='length width floor datum source asOf origin allowance error grid focus'
FACES=tuple(t for i in (0,1,3,4) for t in ((i,i+1,i+4),(i,i+4,i+3)))


def rebuild(desk,q):
    network,site=life_cycle.rebuild_site(desk,q)
    life=life_cycle.calculate(network,site,q['life'])
    need(q['lifeProof']==life['proof'],'conflict')
    investment=capital.calculate(site,life,q['capital'])
    need(q['capitalProof']==investment['proof'],'conflict')
    roads=regional.calculate(investment,q['regional'])
    need(q['regionalProof']==roads['proof'],'conflict')
    return network,site,life,investment,roads


def context(chain):
    _,site,_,inv,road=chain
    first,last=inv['first'],inv['last']
    area=float(site['settings']['area'])
    example=dict(length='100',width=f'{area/100:.8f}'.rstrip('0').rstrip('.'),floor='100',
        datum='BM-01',source='OE GRID 01',origin='synthetic',asOf=f'{first:04d}-01-01',
        allowance='5',error='0.2',grid=['98','100','102']*3,focus=str(inv['peak']))
    return dict(area=area,space=site['physical']['space'],cells=int(float(site['settings']['cells'])),
        first=first,last=last,example=example,canShare=road['settings']['geo']['profile']['permission']=='share')


def number(v,key,lo,hi):
    msg='folioValue:'+key
    need(type(v) is str and re.fullmatch(r'-?(?:0|[1-9][0-9]{0,7})(?:\.[0-9]{1,8})?',v),msg)
    x=F(v)
    need(lo<=x<=hi,msg)
    return x


def validate(s,c):
    fields(s,KEYS)
    for k in ('datum','source'):
        v=s[k]
        need(type(v) is str and v.strip()==v and 1<=len(v)<=120 and v.isprintable(),'folioValue:'+k)
    need(s['origin'] in ('synthetic','declared'),'folioValue:origin')
    try:
        d=date.fromisoformat(s['asOf'])
        need(d.isoformat()==s['asOf'] and d.year<=c['first'],'date')
    except (TypeError,ValueError) as ex:
        raise ValueError('folioDate:asOf') from ex
    need(type(s['focus']) is str and s['focus'] in map(str,range(c['first'],c['last']+1)),'folioValue:focus')
    x,y=(number(s[k],k,F('0.01'),100000) for k in ('length','width'))
    need(abs(float(x*y)-c['area'])<=max(1e-6,c['area']*1e-9),'folioArea:width')
    z=number(s['floor'],'floor',-10000,10000)
    extra=number(s['allowance'],'allowance',0,50)
    delta=number(s['error'],'error',0,100)
    need(type(s['grid']) is list and len(s['grid'])==9,'folioValue:grid')
    grid=[None if v=='?' else number(v,'z'+str(i),-10000,10000) for i,v in enumerate(s['grid'])]
    return x,y,z,extra,delta,grid


def positive(triangle):
    """Integral above zero. Clip to the plane, then fan-triangulate the convex part."""
    points=[]
    for a,b in zip(triangle,triangle[1:]+triangle[:1]):
        if a[2]>=0:points.append(a)
        if (a[2]<0)!=(b[2]<0):
            t=a[2]/(a[2]-b[2])
            points.append((a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),F(0)))
    total=F(0)
    for i in range(2,len(points)):
        a,b,c=points[0],points[i-1],points[i]
        twice=abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))
        total+=twice*(a[2]+b[2]+c[2])/6
    return total


def geometry(c,s):
    x,y,z,extra,delta,grid=validate(s,c)
    missing=[i for i,v in enumerate(grid) if v is None]
    earth=None
    if not missing:
        def volumes(shift):
            pts=[(i%3*x/2,i//3*y/2,a-z+shift) for i,a in enumerate(grid)]
            cut=fill=signed=F(0)
            for face in FACES:
                p=[pts[i] for i in face]
                cut+=positive(p)
                fill+=positive([(a,b,-v) for a,b,v in p])
                signed+=sum(v for a,b,v in p)*x*y/24
            need(cut-fill==signed,'folioBalance')
            return dict(cut=float(cut),fill=float(fill),net=float(signed))
        earth=dict(low=volumes(-delta),nominal=volumes(0),high=volumes(delta))
    return dict(length=float(x),width=float(y),floor=float(z),area=float(x*y),dx=float(x/2),dy=float(y/2),
                pitch=float(x/c['cells']),cellArea=c['area']/c['cells'],height=c['space']/c['area'],
                allowance=float(extra),missing=missing,earth=earth)


def crosscheck(s,g,site,rows):
    # A second implementation integrates by the area fractions of similar triangles.
    task=dict(s=s,space=site['physical']['space'],cap=site['settings']['capDepth'],
              cells=site['settings']['cells'],rho=site['physical']['density'],cover=site['physical']['cover'],
              years=[[y['placed'],y['linerAdded'],y['capAdded']] for y in site['years']])
    p=subprocess.run(['node','--import','./tools/connect/deny_net.mjs',Path(__file__).with_suffix('.ts')],
        cwd=ROOT,input=encode(task),capture_output=True,timeout=30)
    need(p.returncode==0,'folioParity')
    r=parse(p.stdout)
    for k in ('area','pitch','height','cellArea'):near(r[k],g[k],'folioParity')
    if not g['missing']:
        for k,v in g['earth'].items():
            for key in ('cut','fill','net'):near(r['earth'][k][key],v[key],'folioParity',atol=1e-5)
    else:need(r['earth'] is None,'folioParity')
    for y,check in zip(rows,r['years'],strict=True):
        for key in ('remaining','order','occupied','soil'):near(y[key],check[key],'folioParity',atol=1e-5)


def calculate(chain,s):
    network,site,life,inv,road=chain
    c=context(chain)
    g=geometry(c,s)
    a=site['settings']
    cap=float(a['capDepth'])
    plan=next(p for p in inv['plans'] if p['code']==inv['selected'])
    routes={}
    cases={}
    for mode,v in road['scenarios'].items():
        winner=next((o for o in v['options'] if o['total'] and (o['site'] or road['external'])==v['best']),None)
        cases[mode]=dict(site=v['best'],total=v['total'])
        routes[mode]=winner['annual'] if winner else [None]*len(site['years'])
    rows=[]
    waste=daily=0.
    for y,l,i,o,b in zip(site['years'],life['years'],plan['annual'],routes['open'],routes['closed'],strict=True):
        yr=y['year']
        need(yr==l['year']==i['year']==c['first']+len(rows),'folioCalendar')
        near(y['blocked'],i['local']+i['outside'],'folioMass')
        near(y['required'],y['placed']+y['blocked'],'folioMass')
        for haul in (o,b):
            if haul:
                need(yr==haul['year'],'folioCalendar')
                for k in ('local','outside'):near(haul[k],i[k],'folioMass')
        waste+=y['wasteVolume']
        daily+=y['dailyCover']
        near(waste+daily+y['capInstalled'],y['occupied'],'folioBalance')
        near(y['occupied']+y['remaining']+y['capReserved'],c['space'],'folioBalance')
        near(y['liner'],y['closedArea']+y['activeArea'],'folioArea')
        row={k:y[k] for k in ('year','placed','blocked','liner','occupied','remaining','capReserved',
                                'capInstalled','designMargin','wasteVolume','dailyCover','capAdded')}
        row.update(waste=waste,daily=daily,soil=daily+y['capInstalled'],order=y['liner']*(1+g['allowance']/100),
                   drainage=y['water']['drainage'],bypass=y['water']['bypass'],power=y['electric']['delivered'],
                   climate=l['net'],generated=l['generated'],local=i['local'],outside=i['outside'],
                   service=i['base'],pv=i['pvBase'],stressPV=i['pvStress'],addedClimate=i['kg'],
                   open=o['total']['euros'] if o else None,closed=b['total']['euros'] if b else None)
        rows.append(row)
    crosscheck(s,g,site,rows)
    selected=next(y for y in rows if y['year']==int(s['focus']))
    for mode,group in cases.items():
        if group['total']:near(fsum(row[mode] for row in rows),group['total']['euros'],'folioHaul')
    for k,metric in [('pv','base'),('stressPV','stress')]:
        near(fsum(y[k] for y in rows),plan['metrics'][metric],'folioCost',atol=.005001)
    near(fsum(y['climate'] for y in rows),life['summary']['net'],'folioClimate')
    info=road['settings']['geo']['profile']
    sources=[dict(schema=x['schema'],source=x['settings']['source'],date=x['settings']['asOf'])
             for x in (network,site,life,inv)]
    sources.append(dict(schema=info['schema'],source=info['sourceId'],date=info['issued']))
    sources.append(dict(schema=SCHEMA,source=s['source'],date=s['asOf']))
    meta={k:info[k] for k in ('region','credit','accessed','licence','dataYear','provenance','priceYear')}
    # Bind the reproducible study basis, not the random id of the user's open tab.
    identity=sha(dict(schema=road['schema'],capital=road['capitalBasis'],routes=road['settings']))
    r=dict(schema=SCHEMA,basis=identity,profile=road['profileHash'],sources=sources,context=meta,settings=s,
           geometry=g,space=c['space'],cells=c['cells'],cap=cap,focus=selected,first=c['first'],last=c['last'],
           yearBlocked=site['firstBlocked'],goal=inv['settings']['objective'],plan=inv['selected'],
           discount=inv['settings']['rates']['discount'],costs=plan['metrics'],alternatives=inv['best'],
           boundary=life['settings']['boundary'],allocation=life['settings']['allocation'],
           totalNet=life['summary']['net'],scenarios=cases,close=road['settings']['close'],since=road['settings']['since'],
           canShare=c['canShare'],years=rows,projectWritten=False,addedToInvestment=False,externalAcceptance='NOT_ASSERTED')
    return dict(r,proof=sha(r))


def review(desk,q):
    from folio_export import document, export, unpack, diagram
    op=q['op']
    fields(q,'op '+REF+{'folio-context':'','folio-run':' settings confirm','folio-check':' data confirm',
           'folio-export':' settings confirm proof release language format'}[op])
    if op!='folio-context':need(q['confirm'] is True,'consent')
    if op=='folio-export':need(q['release'] is True,'folioRights')
    chain=rebuild(desk,q)
    if op=='folio-context':return context(chain)
    if op=='folio-check':
        try:
            need(type(q['data']) is str and 0<len(q['data'])<=4*LIMIT//3,'size')
            raw=b64decode(q['data'],validate=True)
            s,language=unpack(raw)
            r=calculate(chain,s)
            need(document(r,language)==raw,'folioFile')
        except (ValueError,KeyError,IndexError,TypeError,UnicodeError,OverflowError) as ex:
            raise ValueError('folioFile') from ex
        return dict(settings=s,sha256=digest(raw),language=language,proof=r['proof'])
    r=calculate(chain,q['settings'])
    if op=='folio-run':
        return dict(r,section=b64encode(diagram(r).encode()).decode())
    need(q['proof']==r['proof'],'conflict')
    raw=export(r,q['language'],q['format'])
    return dict(data=b64encode(raw).decode(),sha256=digest(raw))
