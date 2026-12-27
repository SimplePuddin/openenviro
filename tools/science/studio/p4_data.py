"""Versioned observation exchange. All rights are declarations, never grants."""
from calendar import isleap
from datetime import date
from decimal import Decimal
import re
from bounds import fields, need
from openenviro.facility_network import validate_facility_network

INDICATORS={
 'TUIK':('49570/collected','kg/person/day','https://veriportali.tuik.gov.tr/Bulten/Index?dil=1&p=49570'),
 'Eurostat':('env_wasmun/GEN','kg/person/year','https://ec.europa.eu/eurostat/databrowser/view/env_wasmun/default/table?lang=en'),
 'OECD':('DSD_MUNW@DF_MUNW/GEN','kg/person/year','https://data-explorer.oecd.org/'),
 'WorldBank':('SP.POP.TOTL','person','https://data.worldbank.org/indicator/SP.POP.TOTL')}
# Published annual tax-inclusive retail quotations, USD / U.S. gallon. See P4.md.
DIESEL={'PADD1':3.842,'PADD5':4.415}
EU=dict(schema='oe-observation/1',provider='Eurostat',indicator='env_wasmun/GEN',region='EU27_2020',
        year='2023',value='511',unit='kg/person/year',version='DDN-20250213-1',issued='2025-02-13',
        accessed='2026-12-27',credit='Eurostat • DDN-20250213-1',licence='EC 2011/833/EU',
        use='allow',distribution='share',source=INDICATORS['Eurostat'][2])
# Original gross-wet-mass examples only. Separate outputs include non-product material.
REFERENCES=[
 ('LF','P2 · landfill','storage + releases','long-term carbon',90,10),
 ('WTE','P2 · wte','solid residue + feed-derived gas','air and stack speciation',25,75),
 ('GC','P2 · gasification','solid residue + gas','syngas combustion',22,78),
 ('Comp','PR43R · compost','compost + rejects and loss','soil displacement',44,56),
 ('AD','P2 · AD','digestate + gas','final application',88,12),
 ('HC','PR43R · proxy','home compost + loss','household emissions',51,49),
 ('MRF','P2 · SOM','product + reject','equipment calibration',72,28),
 ('RDF','P2 · dry proxy','fuel fraction + reject','fuel specification',63,37),
 ('SF_Col','P4 · fleet','single-family pickup + missed','stop density',98,2),
 ('MF_Col','P4 · fleet','multi-family pickup + missed','container service',96,4),
 ('COM_Col','P4 · fleet','commercial pickup + missed','commercial mix',94,6),
 ('Reproc','P4 · custom','secondary product + rejection','material inventories',84,16),
 ('TS','P1 · transfer','forwarded + retained','transfer equipment',99,1),
 ('AF','P4 · proxy','feed fraction + losses','feed safety and substitution',58,42)]
def text(v,key):
    need(type(v) is str and v.isprintable() and 0<len(v)<=180 and v.strip()==v and
         v.casefold() not in ('unknown','none','?','-','belirsiz','n/a','unbekannt','bilinmiyor'),'field:'+key)
    return v

def dec(v,key,lo=0,hi=10**6,precision=6):
    need(type(v) is str and re.fullmatch(r'[0-9]{1,12}(?:[.,][0-9]{1,6})?',v),'field:'+key)
    x=Decimal(v.replace(',','.'))
    need(lo<=x<=hi and -x.as_tuple().exponent<=precision,'field:'+key)
    return x

def number(v,key,*args):
    return float(dec(v,key,*args))

def integer(v,key,lo,hi):
    return int(dec(v,key,lo,hi,0))

def iso(v,key):
    try:
        d=date.fromisoformat(v)
        need(v==d.isoformat(),key)
        return d
    except (ValueError,TypeError):raise ValueError('field:'+key) from None

def provenance(r):
    for k in ('source','version','licence','credit'):text(r[k],k)
    need(r['use']=='allow' and r['distribution'] in ('share','local'),'rights')
    need(iso(r['issued'],'issued')<=iso(r['accessed'],'accessed'),'field:accessed')

def observe(r):
    fields(r,' '.join(EU))
    need(r['schema']=='oe-observation/1' and r['provider'] in INDICATORS,'provider')
    provider=r['provider']
    code,unit,source=INDICATORS[provider]
    need((r['indicator'],r['unit'],r['source'])==(code,unit,source),'provider')
    provenance(r)
    need(re.fullmatch('[A-Z][A-Z0-9_-]{1,19}',r['region']),'field:region')
    need(re.fullmatch('[0-9]{4}',r['year']),'field:year')
    y=integer(r['year'],'year',1900,iso(r['issued'],'issued').year)
    if provider=='TUIK':need(y==2022 and r['region'].startswith('TR'),'provider')
    if provider=='WorldBank':
        x=integer(r['value'],'value',1,99_999_999_999)
    else:
        x=number(r['value'],'value')
        if provider=='TUIK':x*=365+int(isleap(y))
    return dict(annual=x,unit='person' if provider=='WorldBank' else 'kg/person/year',
                series='population' if provider=='WorldBank' else 'collected' if provider=='TUIK' else 'generated')

def prices(inputs,litres):
    need(type(inputs) is list and len(inputs)==2,'price')
    rows=[]
    for m in inputs:
        fields(m,'region date currency basis unit price source distribution use credit version licence issued accessed')
        provenance(m)
        text(m['region'],'region')
        need(m['currency'] in ('USD','EUR','TRY') and m['basis'] in ('nominal','real') and
             m['unit'] in ('USgal','L') and iso(m['date'],'date')<=iso(m['issued'],'issued'),'price')
        value=number(m['price'],'price')
        if m['source']=='EIA DPGAL 2024':
            need(dict(m,distribution='share') in markets(),'price')
        per_l=value/(3.785411784 if m['unit']=='USgal' else 1)
        rows.append(dict(perL=per_l,amount=None if litres is None else per_l*litres))
    return rows

def markets():
    return [dict(region=k,date='2024-12-31',currency='USD',basis='nominal',unit='USgal',price=str(v),
        source='EIA DPGAL 2024',distribution='share',use='allow',credit='U.S. EIA • On-highway diesel',
        version='DPGAL annual • 2024',licence='EIA public domain',issued='2026-12-22',accessed='2026-12-27')
        for k,v in DIESEL.items()]

def process(p,days):
    fields(p,'schema name source input inputUnit output outputUnit reject rejectUnit purity threshold energy')
    need(p['schema']=='oe-process/1','process')
    text(p['name'],'name')
    source=dict(kind='ASSUMPTION',citation=text(p['source'],'source'))
    def grams(k):
        unit=p[k+'Unit']
        need(unit in ('kg/d','t/y'),'field:'+k+'Unit')
        x=dec(p[k],k)*(1000*days if unit=='kg/d' else 1000000)
        need(int(x)==x,'field:'+k)
        return int(x)
    feed,sold,rest=map(grams,('input','output','reject'))
    need(feed>0 and feed==sold+rest,'balance')
    ok=dec(p['purity'],'purity',0,100)>=dec(p['threshold'],'threshold',0,100)
    daily=lambda x:x/(1000*days)
    def node(k,kind,ports):
        return dict(id=k,kind=kind,externalKgPerDay=daily(feed) if kind=='source' else 0,
          externalStreamId='secondary' if kind=='source' else None,externalSource=source if kind=='source' else None,
          maxIncomingKgPerDay=daily(feed) if kind=='facility' else None,capacitySource=source if kind=='facility' else None,
          outputs=[dict(id=label,kgPerDay=daily(v)) for label,v in ports],source=source)
    nodes=[node('In','source',[('out',feed)]),node('Process','facility',[('product',sold),('residual',rest)]),
           node('Residual','sink',[])]
    if ok:nodes.append(node('Buyer','sink',[]))
    routes=[dict(fromNode=a,fromPort=k,toNode=b,kgPerDay=daily(g)) for a,k,b,g in [
       ('In','out','Process',feed),('Process','product','Buyer' if ok else 'Residual',sold),
       ('Process','residual','Residual',rest)]]
    network=dict(schemaVersion='openenviro-facility-network-v1',nodes=nodes,routes=routes)
    checked=validate_facility_network(network)
    return dict(network=network,terminal=checked['terminalKgPerDay'],input=feed/1e6,product=(sold if ok else 0)/1e6,
       residual=(rest if ok else feed)/1e6,route='Buyer' if ok else 'Residual',
       kwh=number(p['energy'],'energy')*feed/1e6)
