"""Independently reconstruct each CSV cell from the companion city recovery file."""
import csv
from decimal import Decimal, localcontext
from hashlib import sha256
from io import StringIO
import math
from pathlib import Path
import re
import sys
from bounds import fields, need, parse

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'projects'))
from project_archive import replay_document


def sha(b):
    return sha256(b).hexdigest()


def val(s):
    return Decimal(s.strip().replace(',','.'))


def verify_routing(recovery,raw):
    with localcontext() as ctx:
        ctx.prec=60
        return _reconcile(recovery,raw)


def _reconcile(recovery,raw):
    magic,checksum,body=recovery.split(b'\n',2)
    need(magic in (b'OE-CITY/2',b'OE-CITY/3') and checksum.decode()==sha(body),'Routing recovery checksum')
    data=parse(body)
    fields(data,'current past future')
    current=data['current']
    need(any('flow' in s for s in [current,*data['past'],*data['future']])==(magic==b'OE-CITY/3'),'Routing file version')
    fields(current,'doc facility routing flow' if 'flow' in current else 'doc facility routing')
    doc=current['doc']
    config=current['routing']
    replay=replay_document(doc)
    need(replay['status']=='READY' and config['version']==1,'Routing inputs')
    sites=config['sites']
    need(3<=len(sites)<=6 and sum(val(s['share']) for s in sites)==100,'Routing allocation')
    text=raw.decode('ascii')
    rows=list(csv.reader(StringIO(text,newline=''),strict=True))
    count=len(replay['annual'])*(len(sites)+1)
    need(len(rows)==text.count('\r\n')==count+1 and rows[0]==(
        'year gate mode input_t_day required_t_open_day margin_t_open_day product_t_day '
        'residue_t_day unresolved_t_day processing_eur haul_eur disposal_eur total_eur '
        'status limits revision price_year recovery_sha256').split(),'Routing CSV structure')
    identity=[str(doc['revision']),config['priceYear'],sha(recovery)]
    def compare(row,fixed,values):
        need(len(row)==18 and row[:3]==fixed and row[13:]==tail,'Routing identity or disposition')
        for index,(cell,n) in enumerate(zip(row[3:13],values,strict=True)):
            if n is None:
                need(cell=='','Unexpected claim')
            else:
                need(re.fullmatch(r'-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?',cell)
                     and (float(cell)==0)==(n==0) and math.isclose(float(cell),float(n),
                     rel_tol=1e-10,abs_tol=1e-9 if index==2 else 0),
                     'Routing arithmetic '+fixed[0]+' '+fixed[1]+' '+cell+' vs '+str(n))
    blocked=[]
    cursor=1
    for year in replay['annual']:
        day=str(year['year'])
        days=Decimal(doc['parameters']['daysInYear']['value'])
        mass=Decimal(str(year['dailyGenerated']))*days
        burial=product=open_mass=expenses=Decimal(0)
        limits=[]
        expected=[]
        def capacity(gate,tonnes,settings):
            duty=tonnes/val(settings['days'])
            spare=val(settings['capacity'])-duty
            if abs(spare)*(2**49)<=max(duty,val(settings['capacity'])):
                spare=Decimal(0)
            if spare<0:
                limits.append(gate)
            return [duty,spare]
        for gate,s in zip('ABCDEF',sites):
            annual=mass*val(s['share'])/100
            mode=s['mode']
            recovered=annual*val(s['yield'])/100 if mode=='sort' else 0
            pending=annual if mode=='unknown' else 0
            disposed=annual-pending-recovered
            burial+=disposed
            product+=recovered
            open_mass+=pending
            cost=val(s['fee'])*annual
            transport=annual*val(s['km'])
            if disposed:
                transport+=disposed*val(s['onward'])
            transport*=val(config['freight'])
            expenses+=cost+transport
            expected.append(([day,gate,mode],[annual/days,*capacity(gate,annual,s),
                             recovered/days,disposed/days,pending/days],cost,transport))
        need(math.isclose(float(product+burial+open_mass),float(mass),rel_tol=1e-12),'Routing mass')
        shared=capacity('common',burial,config)
        status='over' if limits else 'unresolved' if open_mass else 'ok' if mass else 'empty'
        if limits:
            blocked.append(year['year'])
        tail=[status,'|'.join(limits),*identity]
        priced=status=='ok'
        for fixed,values,fee,freight in expected:
            compare(rows[cursor],fixed,values+[fee if priced else None,freight if priced else None,None,None])
            cursor+=1
        disposal=burial*val(config['rate'])
        compare(rows[cursor],[day,'common','known_disposal_only' if open_mass else 'disposal'],[None,*shared,*([None]*5),
                disposal if priced else None,expenses+disposal if priced else None])
        cursor+=1
    return dict(status='PASS',revision=doc['revision'],years=len(replay['annual']),rows=count,
                gates=len(sites),firstLimit=blocked[0] if blocked else None,
                hashes=[sha(recovery),sha(raw)],scientificAcceptance='NOT_ASSERTED')
