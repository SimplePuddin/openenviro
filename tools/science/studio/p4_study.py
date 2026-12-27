"""P4 read-only CityDesk view. Only bounded inputs, never imported results."""
from copy import deepcopy
from calendar import isleap
from base64 import b64decode,b64encode
from bounds import fields,need,encode,sha,parse,near
from bridge import digest
from city_desk import pack
from p2_study import study
from p4_transport import haul,initial
from p4_lca import inventory,scores,factors
from p4_data import EU,REFERENCES,INDICATORS,observe,process,prices,markets,text,number,integer

VERSION='oe-p4/1'
LIMIT=150000

def physics(desk,book,ref,p2):
    key=sha([ref,p2])
    cached=getattr(desk,'p4_case',None)
    if cached and cached[0]==key:return cached[1]
    if p2 is None:p2=study(book,dict(op='p2-defaults',**ref))['settings']
    result=study(book,dict(op='p2-study',settings=p2,export='view',**ref))
    need(result['geometry']['ready'] and result.get('ledger'),'p2geometry')
    value=(deepcopy(p2),result)
    desk.p4_case=(sha([ref,p2]),value)
    return value

def initial_settings(p2,r):
    a=r['source']
    year=a['year']
    x=min(30,int(r['operation'][0]['product']*1000000)//1000000)
    return dict(p2=p2,scope=dict(unit='t',allocation='cutoff',boundary='fleet',share='100'),
       factors=factors(year),fleet=initial(year),mode='base',observations=[deepcopy(EU)],markets=markets(),
       local=dict(region='OE-01',year=str(year),rate='1',source='OE synthetic',kind='scenario',permission='share'),
       process=dict(schema='oe-process/1',name='OE-R1',source='OE • synthetic',input=str(x or 1),inputUnit='t/y',
         output=str((x or 1)*8/10),outputUnit='t/y',reject=str((x or 1)*2/10),rejectUnit='t/y',purity='96',
         threshold='90',energy='15'),applyProcess=bool(x))

def evaluate(s,r):
    fields(s,'p2 scope factors fleet mode observations markets local process applyProcess')
    need(len(encode(s))<=LIMIT-4096,'size')
    local=s['local']
    fields(local,'region year rate source kind permission')
    need(local['kind'] in ('measured','estimate','scenario') and local['permission'] in ('local','share'),'rights')
    text(local['source'],'source')
    info=dict(r['source'],region=text(local['region'],'region'))
    year=integer(local['year'],'year',1,9999)
    rate=number(local['rate'],'rate',0,100)
    need(type(s['observations']) is list and len(s['observations'])<=20,'provider')
    seen=set()
    records=[]
    for row in s['observations']:
        record=observe(row)
        k=tuple(row[i] for i in ('provider','region','year'))
        need(k not in seen,'duplicate')
        seen.add(k)
        records.append(record)
    app=s['applyProcess']
    need(type(app) is bool,'process')
    proc=process(s['process'],info['days'])
    op=r['operation'][0]
    need(not app or proc['input']<=op['product'],'field:input')
    subset=proc if app else dict(product=0,input=0,kwh=0,residual=0)
    near(info['grams']/1e6,op['input'],'service')
    fleet=haul(s['fleet'],info)
    need(s['mode'] in fleet['options'],'field:mode')
    for route in fleet['options'].values():
        t=route['totals']
        rows=inventory(r,s['p2'],subset,t['litres'] if t else None)
        route['impacts']=scores(s,info,rows)
        route['markets']=prices(s['markets'],t['litres'] if t else None)
        if t:
            factor=s['factors']['rates']['diesel']
            t['emissions']=t['litres']*float(factor['climate'].replace(',','.')) if factor['unit']=='L' and factor['climate']!='' else None
    available=all(a['distribution']=='share' for a in [s['factors'],*s['observations'],*s['markets']])
    available=available and local['permission']=='share' and s['fleet']['geo']['profile']['permission']=='share'
    return dict(siteYear=info['year'],grams=info['grams'],days=info['days'],city=info['city'],revision=info['revision'],
        p2Key=r['key'],p2Source=r['settingsSource'],outstanding=r['ledger'][0]['unresolved'],material=op['product'],
        bypass=r['site'][0]['water']['bypass'],localAnnual=rate*(365+int(isleap(year))),
        observations=records,providers=INDICATORS,process=proc,fleet=fleet,references=REFERENCES,
        share=available,writesCity=False,scientificAcceptance=False)

def identify(ref,s):
    return dict(schema=VERSION,ref=ref,settings=s)

def load_part(s,kind,data,ref,days):
    next_s=deepcopy(s)
    conflict=None
    if kind=='study':
        fields(data,'schema ref settings checksum')
        sig=data.pop('checksum')
        need(sig==sha(data) and data['schema']==VERSION and data['ref']==ref and sha(ref)==sha(data['ref']),'copy')
        next_s=data['settings']
    elif kind=='process':
        fields(data,'schema days process checksum')
        need(data.pop('checksum')==sha(data) and data['schema']=='oe-process-file/1'
             and type(data['days']) is int and data['days']==days,'copy')
        next_s['process']=data['process']
    elif kind=='observation':
        observe(data)
        obs=next_s['observations']
        for i,x in enumerate(obs):
            if all(data[k]==x[k] for k in ('provider','region','year')):
                conflict=x
                obs[i]=data
                break
        else:obs.append(data)
    elif kind=='geo':
        f=next_s['fleet']
        f.update(geo=data,closed='',restricted='')
        sites=[x['id'] for x in data['features'] if x['properties']['role']=='site']
        need(sites,'regionalFile')
        f['site']=sites[0]
        next_s['local']['region']=data['profile']['region']
        need(next_s['local']['region']==s['local']['region'],'regionalRegion')
    elif kind=='factors':next_s['factors']=data
    else:raise ValueError('copy')
    return next_s,conflict

def report_csv(r):
    rows=['scenario,year,method,indicator,process,flow,unit,physical,eligible,dated,fixed,status']
    for mode,route in r['fleet']['options'].items():
        for impact in route['impacts'].values():
            for x in impact['rows']:
                vals=[mode,r['siteYear'],impact['method'],impact['unit'],x['process'],x['flow'],x['unit'],
                   x['physical'],x['eligible'],x['value'],x['fixed'],x['reason']]
                rows.append(','.join('' if v is None else str(v) for v in vals))
    return ('\r\n'.join(rows)+'\r\n').encode('utf8')

def request(desk,book,q):
    common='op id revision sha256'
    ref={k:q[k] for k in ('id','revision','sha256')}
    need(ref['sha256']==digest(pack(book)),'conflict')
    op=q['op']
    if op=='p4-start':
        fields(q,common+' p2')
        p2,r=physics(desk,book,ref,q['p2'])
        s=initial_settings(p2,r)
        return dict(settings=s,report=evaluate(s,r),signature=sha(identify(ref,s)))
    fields(q,common+' settings'+{'p4-run':'','p4-import':' kind file','p4-export':' kind consent signature'}[op])
    s=q['settings']
    conflict=None
    if op=='p4-import':
        need(type(q['file']) is str and len(q['file'])<=200000,'size')
        read=parse(b64decode(q['file'],validate=True),LIMIT)
        days=int(book['current']['links']['days'])
        s,conflict=load_part(s,q['kind'],read,ref,days)
    need(type(s['p2']) is dict,'copy')
    _,physical=physics(desk,book,ref,s['p2'])
    r=evaluate(s,physical)
    payload=identify(ref,s)
    signature=sha(payload)
    if op!='p4-export':return dict(report=r,settings=s,signature=signature,previous=conflict)
    need(q['signature']==signature,'conflict')
    need(q['consent'] is True and r['share'],'rights')
    kind=q['kind']
    if kind=='study':raw=encode(dict(payload,checksum=signature))
    elif kind=='impact':raw=report_csv(r)
    elif kind=='process':
        data=dict(schema='oe-process-file/1',days=r['days'],process=s['process'])
        raw=encode(dict(data,checksum=sha(data)))
    elif kind=='geo':raw=encode(s['fleet']['geo'])
    elif kind=='factors':raw=encode(s['factors'])
    elif kind=='observation':raw=encode(s['observations'][-1])
    elif kind=='network':raw=encode(r['process']['network'])
    else:raise ValueError('copy')
    need(len(raw)<=LIMIT,'size')
    return dict(data=b64encode(raw).decode(),digest=digest(raw))
