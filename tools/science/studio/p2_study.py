"""CityDesk P2 study. One approved input copy, separate assumptions, no amendment of the city."""
import base64
import csv
import io
import re
from math import fsum
from decimal import Decimal, ROUND_HALF_UP
from bounds import need, fields, encode, parse, sha
from bridge import digest
from city_desk import pack
from p2_geometry import terrain, dxf
from p2_process import ORDERS, MIXES, scaled, add, close, trace, sort_line, bio, thermal
from p2_intake import replay, units
from landfill_link import calculate, _defaults
from openenviro.errors import ValidationError

VERSION='oe-p2-study/1'
# Values, in displayed units. Defaults are a teaching case, never inferred from a city.
SPEC={
 'years':(5,1,20),'growth':(2,-25,25),'ramp':(0,-25,25),
 'adShare':(50,0,100),'conversion':(65,0,100),'return':(15,0,100),'loss':(5,0,90),
 'sieve':(6,0,100),'optical':(82,0,100),'manual':(65,0,100),
 'capS':(2,.001,1000000),'capO':(1.3,.001,1000000),'capM':(.6,.001,1000000),
 'purity':(93,0,100),'dirt':(7,0,100),'sale':(100,0,1e6),'sortFee':(22,0,1e6),
 'sortPower':(8,0,1e5),'hotCap':(2,.001,1e6),
 'width':(40,1,2000),'depth':(24,1,2000),'top':(105,-500,8000),
 'hallW':(16,.1,2000),'hallD':(12,.1,2000),'hallH':(8,.1,200),
 'slopeLimit':(15,0,1000),'density':(.8,.01,5),'cover':(10,0,100),'capDepth':(.6,.01,10),
 'after':(5,1,30),'rain':(800,0,1e5),'evap':(300,0,1e5),'cod':(1000,0,1e6),
 'nitrogen':(80,0,1e6),'capacity':(6,0,1e6),'capture':(75,0,100),'k':(.05,.0001,1),'l0':(100,0,1000),
 'closure':(12,0,1e6),'care':(950,0,1e7),'monitor':(450,0,1e7),'treatFee':(3,0,1e6),
 'gasFee':(.04,0,1e5),'placeFee':(25,0,1e6),'invest':(35000,0,1e9),'discount':(4,0,50),
 'densityCH4':(.716,.01,5),'gwp':(28,0,1000),'electricPrice':(.15,0,1e4)}
RECIPES={'dry':'90 2 5 3','organic':'2 23 70 5','residual':'5 15 20 60','mixed':'40 20 25 15'}
DEST={'cake':('D1',30,8),'liquid':('D2',65,3),'side':('',None,None),
      'bottom':('A1',16,16),'apc':('A1',16,16),'dust':('',None,None),'stack':('',None,None),
      'char':('C1',100,12),'organicCondensate':('T1',35,15),'noncondensableGas':('G1',80,3),
      'aqueous':('D2',65,3),'solidResidue':('C1',100,12),'tar':('T1',35,15),'rawGas':('G1',80,3)}
GRID='100 100 100.2 100.5 101\n100 99.6 100 100.4 101\n100 99.8 99 100 101\n100 100.2 100 100 100.5\n100 100 100 100 100'
def defaults(intake,remaining):
    result={k:str(v[0]) for k,v in SPEC.items()}
    result.update(years=str(min(5,remaining)),order='SOM',datum='Z0',survey='GRID-01',source='OE P2 / SYNTHETIC',
                  elevations=GRID,**RECIPES)
    for k,(name,cap,price) in DEST.items():
        result[k+'To']=name
        result[k+'Cap']='' if cap is None else str(cap)
        result[k+'Price']='' if price is None else str(price)
    return result

def number(x,lo,hi,k):
    need(type(x) is str and re.fullmatch(r'-?(?:0|[1-9][0-9]{0,9})(?:[.,][0-9]{1,6})?',x),'input:'+k)
    v=Decimal(x.replace(',','.'))
    need(lo<=float(v)<=hi,'input:'+k)
    return float(v)
def text(s,k,empty=False):
    need(type(s) is str and len(s)<=96 and s.strip()==s and (empty or s) and s.isprintable()
         and not any(0x202a<=ord(ch)<=0x202e for ch in s),'input:'+k)
    return s
def validate(s,base,remaining):
    fields(s,' '.join(base))
    c={k:number(s[k],lo,hi,k) for k,(_,lo,hi) in SPEC.items()}
    for k in ('years','after'):
        need(c[k].is_integer(),'input:'+k)
        c[k]=int(c[k])
    need(c['years']<=remaining,'input:years')
    for k in ('datum','survey','source'):c[k]=text(s[k],k)
    need(c['width']*c['depth']<=1e6,'input:width')
    need(s['order'] in ORDERS,'input:order')
    c['order']=s['order']
    c['mix']={}
    for k in MIXES:
        need(type(s[k]) is str and len(s[k])<100,'input:'+k)
        a=[number(t,0,100,k) for t in s[k].split()]
        need(len(a)==4 and abs(sum(a)-100)<1e-9,'mix:'+k)
        c['mix'][k]=scaled(a,.01)
    need(type(s['elevations']) is str and len(s['elevations'])<=800,'input:elevations')
    grid=s['elevations'].strip().splitlines()
    need(len(grid)==5 and all(len(line.split())==5 for line in grid),'input:elevations')
    c['elevations']=[None if a=='?' else number(a,-900,8000,'elevations') for line in grid for a in line.split()]
    c['receptors']={}
    declared={}
    for k in DEST:
        name=text(s[k+'To'],k+'To',True)
        value=lambda f:None if s[k+f]=='' else number(s[k+f],0,1e9,k+f)
        limit,price=value('Cap'),value('Price')
        if name:
            need(declared.setdefault(name,(limit,price))==(limit,price),'receiver:'+k+'Cap')
        c['receptors'][k]=(name,limit,price)
    return c

def outlets(streams,c):
    entries=[]
    for k,mass in streams.items():
        name,limit,price=c['receptors'][k]
        total=fsum(x for t,x in streams.items() if c['receptors'][t][0]==name) if name else None
        filled=min(1,limit/total) if name and limit is not None and total else 0.
        used=mass*filled
        entries.append(dict(stream=k,tonnes=mass,destination=name,capacity=limit,combined=total,
                            assigned=used,unassigned=mass-used,price=price,
                            cost=price*used if price is not None and name else None))
    return entries

def cents(tonnes,rate):
    return int((Decimal(str(tonnes))*Decimal(str(rate))*100).quantize(Decimal(1),rounding=ROUND_HALF_UP))

def receiving(intake,book,c):
    """Apply one common throughput fraction. The terminal fees are rounded once."""
    days=intake['days']
    sources=intake['routes']
    by_id={n['id']:n for n in book['current']['links']['nodes']}
    receiving_ids={r['id'] for r in intake['receivers']}
    loads={k:sum(r['grams'] for r in sources if r['end']==k) for k in by_id}
    for r in intake['receivers']:need(r['grams']==loads[r['id']],'duplicate')
    caps={k:units(node['value'],days*1000 if node['unit']=='kg/d' else 10**6)
          for k,node in by_id.items() if node['role']!='source'}
    years=[]
    for i in range(c['years']):
        growth=(1+c['growth']/100)**i
        multiplier=(1+c['ramp']/100)**i
        offers={k:loads[k]*growth for k in caps}
        available={k:cap*multiplier for k,cap in caps.items()}
        scale=min([1.]+[available[k]/x for k,x in offers.items() if x>0])
        ratios=growth*scale
        fee=Decimal(0)
        receivers=[]
        for k,cap in available.items():
            offer=offers[k]
            rate=float(by_id[k]['rate'].replace(',','.')) if k in receiving_ids else None
            if rate is not None:fee+=Decimal(str(offer*scale))*Decimal(str(rate))/Decimal(1000000)
            receivers.append(dict(id=k,fee=rate,offer=offer/1e6,accepted=offer*scale/1e6,capacity=cap/1e6,
                                  inputs=sum(1 for r in sources if r['end']==k),excess=max(0.,offer-cap)/1e6))
        price=float(fee.quantize(Decimal('.01'),rounding=ROUND_HALF_UP))
        if i==0:need(cents(price,1)==intake['receiverFeeCents'] and scale==1,'fee')
        years.append(dict(year=intake['year']+i,offered=intake['grams']*growth/1e6,factor=ratios,
                          input=intake['grams']*ratios/1e6,held=intake['grams']*(growth-ratios)/1e6,receiverCost=price,loads=receivers))
    return years

def facility_site(years,geo,c):
    first,last=years[0]['year'],years[-1]['year']
    water=dict(area=str(int(geo['area'])),capacity='6',cod='1000',collection='90',days='300',drain='50',
               evap='300',external='0',initial='0',rain='800',recovery='80',removal='90',runoff='25',
               specific='2',storage='500',transfer='50')
    info=dict(firstYear=first,lastYear=last,basis=sha(c))
    tail=dict(water=water,density=str(c['density']),space=str(geo['fine']['volume']),cover=str(c['cover']),reserve='0')
    s=_defaults(tail,info)
    as_text=lambda x:format(x,'.6f').rstrip('0').rstrip('.') or '0'
    s.update({k:as_text(c[k]) for k in ('after','capDepth','rain','evap','cod','nitrogen','capacity','capture','k','l0')})
    s.update(source=c['source'],area=as_text(geo['area']),step='monthly',collectFrom=str(first),collectTo=str(last+c['after']))
    need(float(s['area'])*c['capDepth']<geo['fine']['volume'],'input:capDepth')
    stream=[]
    for y in years:
        need(y['toSite']>=0,'balance')
        stream.append(dict(year=y['year'],placed=y['toSite'],required=y['toSite'],blocked=0,openMass=0,
                           electric=dict(supply=0.,demand=0.),heat=dict(supply=0.,demand=0.)))
    return calculate(tail,info,dict(years=stream,settings=dict(grid=1e12,heat=1e12)),s)

def evaluate(intake,book,c):
    routes,feed=trace(intake,c['mix'])
    years=receiving(intake,book,c)
    days=intake['days']
    organics=intake['materials'].get('organic',0)/1e6
    patch=scaled(c['mix']['organic'],organics*c['adShare']/100)
    primary=tuple(max(0.,x-y) for x,y in zip(feed,patch))
    close(sum(primary)+sum(patch),sum(feed))
    need(sum(primary)>0,'input:adShare')
    feeds=[(y['year'],scaled(patch,y['factor'])) for y in years]
    ads=bio(feeds,days,c)
    options=thermal([y['input'] for y in years],days,c)
    alternatives=[]
    for y,ad,heat in zip(years,ads,options,strict=True):
        f=scaled(primary,y['factor'])
        result=sort_line(f,c,c['order'],days)
        if not alternatives:
            for order in ORDERS:
                try:
                    a=sort_line(f,c,order,days)
                    alternatives.append(dict(order=order,sold=sum(a['accepted']),income=a['income'],
                       loads=a['loads'],reject=sum(a['rejected']),toSite=sum(a['landfill'])))
                except ValueError as exc:
                    if str(exc)!='loop:return':raise
                    alternatives.append(dict(order=order,blocked=True))
        products=outlets(dict(cake=ad['cake'],liquid=ad['liquid'],side=ad['sideMass']),c)
        for option in heat['models']:option['outlets']=outlets(option['streams'],c)
        product=sum(result['accepted'])
        stock=sum(result['landfill'])
        close(y['input']+ad['addedWater'],product+stock+result['evaporated']+ad['digestate']+ad['gasMass']+ad['sideMass'])
        y.update(toSite=stock,product=product,ad=ad,outputs=products,line=result,thermal=heat)
    geo=terrain(c)
    report=dict(schema=VERSION,source=intake,routes=routes,blend=feed,comparison=alternatives,
                geometry=geo,operation=years,settingsSource=c['source'],writesCity=False,scientificAcceptance=False)
    if not geo['ready']:return report
    site=facility_site(years,geo,c)
    history=site['years']
    closed=site['closed']
    ledger=[]
    # Preserve operating years even on early closure, then limit the tail to contracted care.
    end=max(years[-1]['year'],closed+c['after'])
    history=[x for x in history if x['year']<=end]
    for i,row in enumerate(history):
        y=years[i] if i<len(years) else None
        gas,water=row['gas'],row['water']
        kg=gas['emitted']*c['densityCH4']
        power=gas['netKwh']-row['treatmentKwh']
        care=closed<row['year']<=closed+c['after']
        costs=dict(invest=c['invest'] if i==0 else 0.,closure=row['capAdded']/c['capDepth']*c['closure'] if c['capDepth'] else 0.,
                   placement=row['placed']*c['placeFee'],gas=gas['collected']*c['gasFee'],water=water['treated']*c['treatFee'],
                   monitor=c['monitor'] if care else 0.,care=c['care'] if care else 0.,
                   receiver=0.,sorting=0.,products=0.,revenue=0.)
        unresolved=row['blocked']
        unknown=False
        if y:
            power+=y['ad']['netElectric']-y['line']['gross']*c['sortPower']
            kg+=y['ad']['emitted']*c['densityCH4']
            costs.update(receiver=y['receiverCost'],sorting=y['line']['gross']*c['sortFee'],
                         products=sum(v['cost'] or 0 for v in y['outputs']),revenue=-y['line']['income'])
            unresolved+=y['held']+sum(p['unassigned'] for p in y['outputs'])
            unknown=any(p['cost'] is None and p['tonnes']>0 for p in y['outputs'])
        costs['electricity']=max(0.,-power)*c['electricPrice']
        costs={k:cents(v,1)/100 for k,v in costs.items()}
        expense=round(fsum(costs.values()),2)
        ledger.append(dict(year=row['year'],after=care,received=y['input'] if y else 0,placed=row['placed'],treated=water['treated'],
            power=power,methaneKg=kg,carbon=kg*12/16,co2e=kg*c['gwp'],costs=costs,expense=expense,unresolved=unresolved,
            incomplete=bool(unknown or unresolved>1e-8 or water['bypass']>1e-8),
            present=expense/(1+c['discount']/100)**i))
    report.update(ledger=ledger,present=fsum(y['present'] for y in ledger),closed=closed,site=history,
                  months=[x for x in site['months'] if x['year']<=end],landfillInputs=site['settings'],partialCost=any(x['incomplete'] for x in ledger))
    return report

def study(book,q):
    raw=pack(book)
    need(q['sha256']==digest(raw),'conflict')
    intake=replay(raw)
    remaining=book['current']['doc']['parameters']['endYear']['value']-intake['year']+1
    base=defaults(intake,remaining)
    startup=q['op']=='p2-start'
    if startup:
        fields(q,'op id revision sha256')
        need(q['sha256']=='84e87a5f9e55da9baf95329c8ec8d1fd131bc5c4a2a5ce48a04600d8fb565458','conflict')
        q=dict(q,op='p2-study',settings=base,export='view')
    if q['op']=='p2-defaults':
        fields(q,'op id revision sha256')
        return dict(settings=base,info=intake)
    if q['op']=='p2-restore':
        fields(q,'op id revision sha256 file')
        need(type(q['file']) is str and 0<len(q['file'])<=65536,'size')
        data=parse(base64.b64decode(q['file'],validate=True),49152)
        fields(data,'schema city revision fileSha256 settings checksum')
        need(data.pop('checksum')==sha(data) and data['schema']==VERSION and data['city']==intake['city']
             and data['fileSha256']==intake['fileSha256'] and type(data['revision']) is int
             and data['revision']==intake['revision'],'copy')
        return dict(settings=data['settings'],report=study(book,dict(op='p2-study',id=q['id'],revision=q['revision'],
                    sha256=q['sha256'],settings=data['settings'],export='view')))
    fields(q,'op id revision sha256 settings export')
    s=q['settings']
    c=validate(s,base,remaining)
    need(intake['year']+c['years']+c['after']-1<=9999,'input:after')
    try:
        r=evaluate(intake,book,c)
    except ValidationError as exc:raise ValueError('model') from exc
    payload=dict(schema=VERSION,city=intake['city'],revision=intake['revision'],fileSha256=intake['fileSha256'],settings=s)
    key=sha(payload)
    if q['export']=='view':
        if startup:return dict(settings=s,report=dict(r,key=key))
        return dict(r,key=key)
    if q['export']=='json':
        data=encode(dict(payload,checksum=key))
    elif q['export']=='dxf':data=dxf(r['geometry']).encode('ascii')
    elif q['export']=='csv':
        need('ledger' in r,'elevations')
        buf=io.StringIO(newline='')
        cols=[k for k in r['ledger'][0] if k!='costs']
        more=list(r['ledger'][0]['costs'])
        writer=csv.writer(buf)
        writer.writerow(['study','city','revision','basis','year_scope',*cols,*more])
        for row in r['ledger']:
            writer.writerow([key,intake['city'],intake['revision'],intake['fileSha256'],
                 'DESIGN' if row['year']==intake['year'] else 'SCENARIO',
                 *(row[k] for k in cols),*(row['costs'][k] for k in more)])
        data=buf.getvalue().encode('utf8')
    else:raise ValueError('format')
    return dict(key=key,data=base64.b64encode(data).decode(),sha256=digest(data))
