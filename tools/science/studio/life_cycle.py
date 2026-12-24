"""oe-life-cycle/1. Read-only foreground and optional substitution on a verified site."""
from base64 import b64decode, b64encode
from datetime import date
from decimal import Decimal
from math import fsum, isfinite
from pathlib import Path
import re
import subprocess

from bounds import ROOT, encode, fields, need, near, parse, sha
from bridge import digest
from city_desk import snapshot
from landfill_link import calculate as site_calculation
from network_dispatch import _run
from split_service import compare

SCHEMA = 'oe-life-cycle/1'
# Illustrative coefficients for arithmetic tests only. Never pre-fill an observed data set.
EXAMPLE = dict(methane='20', fossil='1', compost='4', grid='0.5', later='0.2',
               heat='0.1', lime='100', liner='3', cover='8', water='0.3',
               recovered='120', sold='15')
# Flow, owner, unit, layer, factor code. A separate memo inventory has no implicit score.
LINES = [
    ('adGas','digestion','Nm3','direct','methane'),
    ('siteGas','landfill','Nm3','direct','methane'),
    ('stack','thermal','kg','direct','fossil'),
    ('windrow','compost','t','direct','compost'),
    ('imports','power','kWh','supply','grid'),
    ('fuel','heat','kWh','supply','heat'),
    ('reagent','thermal','t','supply','lime'),
    ('lining','landfill','m2','supply','liner'),
    ('soil','landfill','m3','supply','cover'),
    ('processWater','digestion','t','supply','water'),
    ('exports','power','kWh','credit','grid'),
    ('useful','heat','kWh','credit','heat'),
    ('recyclate','sorting','t','credit','recovered'),
    ('compostSold','compost','t','credit','sold'),
    ('biogenic','thermal','kg','memo',''),
    ('dust','thermal','kg','memo',''),
    ('cod','leachate','kg','memo',''),
    ('nitrogen','leachate','kg','memo',''),
    ('leakage','leachate','m3','memo',''),
    ('placed','landfill','t','memo',''),
    ('unresolved','network','t','memo',''),
    ('unusedPower','power','kWh','memo',''),
    ('unusedHeat','heat','kWh','memo','')
]
UNITS = {key:unit for _,_,unit,_,key in LINES if key}
UNITS['later']='kWh'


def assumptions(first,last,example=False):
    return dict(region='DEMO' if example else '', source='OpenEnviro · arithmetic fixture 01' if example else '',
                asOf='2030-01-01' if example else '', provenance='synthetic' if example else 'declared',
                boundary='supply',allocation='cutoff',share='100',switch=str(min(first+10,last)),unit='t',
                factors=dict(EXAMPLE) if example else dict.fromkeys(EXAMPLE,''))


def numeric(k,x,maxval):
    need(type(x) is str and re.fullmatch(r'(?:[0-9]{1,7}(?:\.[0-9]{1,6})?|\.[0-9]{1,6})',x)
         and Decimal(x)<=maxval,'impactInput:'+k)
    return float(x)


def controls(s,first,last):
    fields(s,'region source asOf provenance boundary allocation share switch unit factors')
    for k,n in [('region',48),('source',160)]:
        x=s[k]
        need(type(x) is str and 0<len(x)<=n and x==x.strip() and x.isprintable(),'impactInput:'+k)
    try:
        need(type(s['asOf']) is str and date.fromisoformat(s['asOf']).isoformat()==s['asOf'],'impactInput:asOf')
    except ValueError as ex:
        raise ValueError('impactInput:asOf') from ex
    for k,allowed in [('provenance',('synthetic','declared')),('unit',('t','kg')),
                      ('boundary',('direct','supply')),('allocation',('cutoff','substitute'))]:
        need(s[k] in allowed,'impactInput:'+k)
    need(s['allocation']=='cutoff' or s['boundary']=='supply','impactInput:allocation')
    need(type(s['switch']) is str and re.fullmatch('[0-9]{4}',s['switch']) and
         first<=int(s['switch'])<=last,'impactInput:switch')
    share=numeric('share',s['share'],100)/100
    fields(s['factors'],' '.join(EXAMPLE))
    return share,{k:None if x=='' else numeric(k,x,10**6) for k,x in s['factors'].items()}


def amounts(y,a):
    # A site already includes treatment and site gas on each shared energy bus.
    power,heat,w=y['electric'],y['heat'],y['water']
    for bus in (power,heat):
        near(bus['supply']+bus['imported'],fsum(bus[k] for k in ('demand','delivered','unused')),'impactPower')
        need(not (bus['imported'] and bus['delivered']),'impactPower')
    thermal=a['thermal'] if a else {}
    ad=a['ad'] if a else {}
    mat=a['material'] if a else {}
    near(y['allOpen'],(a['openMass'] if a else 0)+y['extraBlocked'],'impactOpen')
    near(y['placed']+y['blocked'],a['required'] if a else 0,'impactPlacement')
    return dict(adGas=ad.get('emitted',0),siteGas=y['gas']['emitted'],stack=1000*thermal.get('fossil',0),
        windrow=mat.get('compost',0),imports=power['imported'],fuel=heat['imported'],reagent=thermal.get('lime',0),
        lining=y['linerAdded'],soil=y['dailyCover']+y['capAdded'],processWater=ad.get('addedWater',0),
        exports=power['delivered'],useful=heat['delivered'],recyclate=mat.get('received',0),
        compostSold=mat.get('sold',0),biogenic=1000*thermal.get('biogenic',0),dust=1000*thermal.get('dust',0),
        cod=w['codBypass'],nitrogen=w['nh3nBypass'],leakage=w['leakage'],placed=y['placed'],
        unresolved=y['allOpen'],unusedPower=power['unused'],unusedHeat=heat['unused'])


def totals(rows,divisor):
    included=[r for r in rows if r['status'] not in ('MEMO','OUTSIDE')]
    missing=sorted({r['factor'] for r in included if r['status']=='MISSING'})
    fixed_missing=sorted({r['fixedFactor'] for r in included if r['fixed'] is None})
    burdens=fsum(r['score'] for r in included if r['layer']!='credit' and r['score'] is not None)
    credits=-fsum(r['score'] for r in included if r['layer']=='credit' and r['score'] is not None)
    net=None if missing else burdens-credits
    fixed=None if fixed_missing else fsum(r['fixed'] for r in included)
    return dict(knownGross=burdens,knownCredit=credits,net=net,missing=missing,fixedMissing=fixed_missing,
                fixedNet=fixed,delta=net-fixed if net is not None and fixed is not None else None,
                intensity=None if net is None else net/divisor,active=sum(r['quantity']>0 for r in included),
                gaps=sum(r['status']=='MISSING' for r in included))


def _parity(network,site,s,annual):
    # Independent TypeScript projection reads physical ledgers, never computed Python scores.
    compact=[dict(year=a['year'],generated=a['generated'],ad=a['ad'],material=a['material'],
                  thermal={k:v for k,v in a['thermal'].items() if k!='streams'}) for a in network['years']]
    child=subprocess.run(['node','--import','./tools/connect/deny_net.mjs',Path(__file__).with_suffix('.ts')],
              input=encode(dict(network=compact,years=site['years'],settings=s)),cwd=ROOT,
              stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=35)
    need(child.returncode==0,'impactParity')
    other=parse(child.stdout,8*1024**2)
    need(len(annual)==len(other),'impactParity')
    for row,expected in zip(annual,other,strict=True):
        need(row['year']==expected['year'] and len(row['lines'])==len(expected['flows']),'impactParity')
        for line in row['lines']:
            values=expected['flows'][line['flow']]
            for key,value in zip(('amount','quantity','score','fixed'),values,strict=True):
                x=line[key]
                if value is None or x is None:
                    need(value is x,'impactParity')
                else:
                    near(x,value,'impactParity',atol=1e-10)


def basis(site):
    return sha(dict(network=site['networkBasis'],site=site['settings'],model=site['schema']))


def calculate(network,site,s):
    years,city=site['years'],network['years']
    first,last=years[0]['year'],years[-1]['year']
    need(len(years)>=len(city)>0 and len(years)==last-first+1,'impactCalendar')
    share,factors=controls(s,first,last)
    tonnes=fsum(a['generated'] for a in city)
    need(tonnes>0 and isfinite(tonnes),'impactFeed')
    divisor=tonnes*(1000 if s['unit']=='kg' else 1)
    annual=[]
    for i,y in enumerate(years):
        a=city[i] if i<len(city) else None
        year=y['year']
        need(year==first+i and (not a or a['year']==year),'impactCalendar')
        inventory=amounts(y,a)
        lines=[]
        for flow,owner,unit,layer,key in LINES:
            amount=inventory[flow]
            need(isfinite(amount) and amount>=0,'impactQuantity:'+flow)
            code='later' if key=='grid' and year>=int(s['switch']) else key
            included=layer=='direct' or (s['boundary']=='supply' and
                     (layer=='supply' or layer=='credit' and s['allocation']=='substitute'))
            q=amount*(share if layer=='credit' else 1) if included else 0
            sign=-1 if layer=='credit' else 1
            def score(k):
                if not included or q and factors[k] is None:
                    return None
                return sign*q*factors[k] if q else 0.
            val=score(code)
            status=('MEMO' if layer=='memo' else 'OUTSIDE' if not included else 'INACTIVE' if not q
                    else 'MISSING' if val is None else 'SCORED')
            lines.append(dict(flow=flow,process=owner,unit=unit,layer=layer,amount=amount,quantity=q,
                         factor=code,rate=factors.get(code),fixedFactor=key,fixedRate=factors.get(key),
                         score=val,fixed=score(key),status=status))
        annual.append(dict(year=year,generated=a['generated'] if a else 0,afterClosure=y['afterClosure'],
                           lines=lines,**totals(lines,divisor)))
    _parity(network,site,s,annual)
    rows=[line for y in annual for line in y['lines']]
    summary=totals(rows,divisor)
    # Contribution groups are alternative views of exactly the same ledger.
    groups={}
    for dimension in ('process','flow'):
        groups[dimension]={key:totals([r for r in rows if r[dimension]==key],divisor)
                           for key in sorted({r[dimension] for r in rows if r['layer']!='memo'})}
        for k in ('knownGross','knownCredit'):
            near(fsum(g[k] for g in groups[dimension].values()),summary[k],'impactGroup')
    report=dict(schema=SCHEMA,siteBasis=basis(site),settings=s,first=first,last=last,
                feedTonnes=tonnes,divisor=divisor,summary=summary,years=annual,groups=groups,
                openTonnes=fsum(y['allOpen'] for y in years),kind='SYNTHETIC_SCREENING',
                projectWritten=False,externalAcceptance='NOT_ASSERTED',scoreUnit='kg CO2e')
    return dict(report,proof=sha(report))


def export(r,kind):
    data={k:r[k] for k in ('schema','siteBasis','settings')}
    if kind=='json':
        return encode(dict(data,checksum=sha(data)))
    need(kind=='csv','impactFile')
    # Only closed enums, numeric fields and hashes enter spreadsheet cells.
    cols='process flow layer unit amount quantity factor rate score fixedFactor fixedRate fixed status'.split()
    s=r['settings']
    suffix=[s['unit'],r['divisor'],s['boundary'],s['allocation'],r['siteBasis'],sha(s)]
    headers=['year','generated_t','afterClosure',*cols,'functionalUnit','divisor','boundary','allocation','siteBasis','settingsSha256']
    rows=[headers]
    for y in r['years']:
        for line in y['lines']:
            rows.append([y['year'],y['generated'],int(y['afterClosure']),*(line[k] for k in cols),*suffix])
    return ''.join(','.join('' if v is None else str(v) for v in row)+'\r\n' for row in rows).encode()


def review(desk,q):
    op=q['op']
    fields(q,'op id revision basis recovery network networkProof site siteProof'+{
        'impact-context':'','impact-run':' settings confirm','impact-export':' settings confirm proof format',
        'impact-restore':' data'}[op])
    if op in ('impact-run','impact-export'):
        need(q['confirm'] is True,'consent')
    network,site=rebuild_site(desk,q)
    first,last=site['years'][0]['year'],site['years'][-1]['year']
    if op=='impact-context':
        return dict(first=first,last=last,units=UNITS,blank=assumptions(first,last),
                    example=assumptions(first,last,True),tonnes=fsum(x['generated'] for x in network['years']))
    if op=='impact-restore':
        try:
            need(type(q['data']) is str and len(q['data'])<=32768,'size')
            x=parse(b64decode(q['data'],validate=True),24576)
            fields(x,'schema siteBasis settings checksum')
            need(x.pop('checksum')==sha(x) and x['schema']==SCHEMA and x['siteBasis']==basis(site),'basis')
            controls(x['settings'],first,last)
            return x['settings']
        except (ValueError,KeyError,TypeError,UnicodeError) as ex:
            raise ValueError('impactFile') from ex
    r=calculate(network,site,q['settings'])
    if op=='impact-run':
        return r
    need(r['proof']==q['proof'],'conflict')
    raw=export(r,q['format'])
    return dict(data=b64encode(raw).decode(),sha256=digest(raw))


def rebuild_site(desk,q):
    info=compare(desk,dict(op='split-context',id=q['id'],revision=q['revision']))
    need(info['basis']==q['basis'] and info['recovery']==q['recovery'],'conflict')
    view=desk.current(q['id'],q['revision'])['current']
    network=_run(view,info,q['network'])
    need(q['networkProof']==network['proof'],'conflict')
    site=site_calculation(snapshot(view)['tail'],info,network,q['site'])
    need(q['siteProof']==site['proof'],'conflict')
    return network,site
