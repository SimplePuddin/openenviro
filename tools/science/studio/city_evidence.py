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
