"""Replay the actual exported V1 revision and bind the companion facility profile."""
from hashlib import sha256
from pathlib import Path
import sys
from bounds import need, near, parse

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'projects'))
from project_archive import inspect_archive


def verify_city(archive,profile):
    inspected=inspect_archive(archive)
    doc=inspected['document']
    p=parse(profile,240000)
    expected={'budget':'18500000','directCapacity':'380','directCapital':'1000',
              'directFixed':'1000','directKm':'22','directVariable':'23','discount':'4',
              'freight':'0.14','landfill':'360','price':'78','sortCapacity':'240',
              'sortCapital':'4300000','sortFixed':'165000','sortKm':'8','sortVariable':'30',
              'years':'25','yield':'35'}
    need(p==dict(schemaVersion=1,base=doc,draft=dict(kind='synthetic',raw=expected,
         source='PR42B synthetic Studio transport fixture')), 'City export mismatch')
    replay=inspected['replay']
    need(replay['status']=='READY' and doc['revision']==5 and len(replay['annual'])==20,
         'City revision or horizon')
    params=doc['parameters']
    need({k for k,x in params.items() if x['source']=='user'}==
         {'basePopulation','recyclingFraction','baseWasteRate'} and
         any(s['title']=='Screening 02' and s['kind']=='user' for s in doc['sources']),
         'Changed source references')
    daily=10000*1.25/1000
    generated=daily*365
    stored=generated*.8*(1-.3*(1-.06))
    for year,r in enumerate(replay['annual'],2031):
        need(r['year']==year,'City year')
        for k,v in [('population',10000),('dailyGenerated',daily),('annualGenerated',generated),
                    ('annualRecycled',generated*.2),('annualCompostRetained',generated*.8*.3*.94),
                    ('annualLandfill',stored),('cumulativeLandfill',stored*(year-2030))]:
            near(r[k],v,k)
    return dict(status='PASS',scope='LOCAL_CITY_COPY',revision=5,daily=daily,annualGenerated=generated,
                annualLandfill=stored,years=20,projectWritten=False,scientificAcceptance='NOT_ASSERTED',
                archiveSha256=sha256(archive).hexdigest(),profileSha256=sha256(profile).hexdigest())


def verify_capacity(archive, profile, splits, demand):
    """Independently evaluate all 21 design cases and every fixed-share load."""
    import csv
    import io
    import re
    hashes=[sha256(data).hexdigest() for data in (archive,profile,splits,demand)]
    a=inspect_archive(archive)
    d=a['document']
    p=parse(profile,240000)
    expected={'budget':'18500000','directCapacity':'8','directCapital':'1000',
              'directFixed':'1000','directKm':'22','directVariable':'5','discount':'4',
              'freight':'0.14','landfill':'9','price':'5.25','sortCapacity':'12',
              'sortCapital':'5000','sortFixed':'100','sortKm':'8','sortVariable':'30',
              'years':'25','yield':'50'}
    need(p==dict(schemaVersion=1,base=d,draft=dict(kind='synthetic',source='Site B',raw=expected)),
         'Capacity profile binding')
    need(d['revision']==8 and a['replay']['status']=='READY' and
         any(s['title']=='Demand A' and s['kind']=='user' for s in d['sources']),
         'Capacity city revision and source')
    for k,n in dict(basePopulation=10000,annualPopulationGrowth=.05,baseWasteRate=1.25,
                    annualWasteRateGrowth=0,designYear=2031,daysInYear=365).items():
        need(d['parameters'][k]['value']==n,'Capacity input '+k)
    extra='revision design_year cost_years discount_pct city_sha256 profile_sha256'
    def rows(data,head,n):
        text=data.decode('ascii')
        need(text.endswith('\r\n') and text.count('\r\n')==n+1,'CSV record count')
        r=list(csv.reader(io.StringIO(text,newline=''),strict=True))
        keys=(head+' '+extra).split()
        need(len(r)==n+1 and r[0]==keys,'CSV schema')
        for row in r[1:]:
            need(len(row)==len(keys) and row[-6:]==['8','2031','25','4',*hashes[:2]],'CSV identity')
        return [row[:-6] for row in r[1:]]
    def close(text,expected):
        need(re.fullmatch(r'-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?',text),'CSV number')
        near(float(text),expected,'CSV value',1e-8,1e-11)
    cases=rows(splits,'direct_pct sorting_pct status direct_t_d sorting_t_d product_t_d landfill_t_d capex_eur opex_eur_a sales_eur_a npc_eur selected',21)
    costs={}
    for i,r in enumerate(cases):
        direct=13.125*i/20
        sorting=13.125-direct
        product=sorting*.5
        stored=13.125-product
        status='capacity' if direct>8 or sorting>12 else 'landfill' if stored>9 else 'ok'
        need(r[:3]==[str(5*i),str(100-5*i),status],'Allocation rejection or split')
        if status!='ok':
            need(r[3:]==['']*8+['0'],'Rejected allocation has financial results')
            continue
        capex=6000
        opex=1100+365*(direct*(5+.14*22)+sorting*(30+.14*8))
        sales=365*product*5.25
        costs[i]=capex+(opex-sales)*(1-1.04**-25)/.04
        for text,x in zip(r[3:-1],[direct,sorting,product,stored,capex,opex,sales,costs[i]],strict=True):
            close(text,x)
    best=min(costs,key=costs.get)
    need(len(costs)==6 and best==7 and [r[-1] for r in cases]==[str(int(k==best)) for k in range(21)],'Cost ranking')
    annual=rows(demand,'year feed_t_d direct_t_d sorting_t_d product_t_d landfill_t_d direct_margin_t_d sorting_margin_t_d landfill_margin_t_d status limits',20)
    excess=[]
    for i,(r,source) in enumerate(zip(annual,a['replay']['annual'],strict=True),1):
        load=12.5*1.05**i
        direct=load*.35
        sorting=load-direct
        stored=load-sorting/2
        margins=[8-direct,12-sorting,9-stored]
        limits=[k for k,m in zip(('directCapacity','sortCapacity','landfill'),margins) if m<0]
        if limits: excess.append(i+2030)
        need(r[0]==str(i+2030)==str(source['year']) and r[-2:]==['over' if limits else 'ok','|'.join(limits)],'Annual bottleneck')
        near(source['dailyGenerated'],load,'Annual input')
        for text,x in zip(r[1:-2],[load,direct,sorting,sorting/2,stored,*margins],strict=True):
            close(text,x)
    need(excess[0]==2032,'First excess')
    return dict(status='PASS',scope='FIXED_SHARE_CAPACITY_SCREENING',revision=8,
                hashes=hashes,allocations=len(cases),feasible=len(costs),years=len(annual),
                directLots=best,firstLimit=excess[0],presentCost=costs[best],
                scientificAcceptance='NOT_ASSERTED')
