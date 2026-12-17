"""Replay both sorter tables from city inputs with independent decimal arithmetic."""
import csv
from decimal import Decimal as D, localcontext
from io import StringIO
import math
import re
from bounds import parse, fields, need
from routing_evidence import replay_document, val, sha

ELEMENTS = 'CHONSP'
BINS = ['receiver', 'common', 'unresolved']
YEAR = ('feed capacity gross purity recovery received excess reject bypass disposed open '
        'otherProducts common unresolved margin total baseline').split()
LABELS = ('feed_t line_t lot_t purity_fraction captured_target_fraction receiver_t excess_t '
          'reject_t bypass_t gate_disposal_t gate_open_t other_product_t network_disposal_t '
          'network_open_t disposal_margin_t network_eur baseline_eur')
SPLIT = 'received_t excess_t reject_t bypass_t'
AMOUNTS = 'wet_t water_t dry_t C_t H_t O_t N_t S_t P_t unknown_dry_t biodegradable_dry_t other_dry_t'


def header(annual):
    middle='status lot limits '+LABELS if annual else 'row '+SPLIT+' '+AMOUNTS
    return ('year gate '+middle+' revision price_year recovery_sha256').split()


def export_flow(view, recovery, op):
    out=StringIO(newline='')
    writer=csv.writer(out)
    annual=op=='flow-years'
    writer.writerow(header(annual))
    tail=[view['doc']['revision'],view['routing']['priceYear'],sha(recovery)]
    for y in view['flowStudy']['years']:
        start=[y['year'],view['flow']['gate']]
        if annual:
            writer.writerow([*start,y['status'],y['disposition'],'|'.join(y['flags']),
                             *(y[k] for k in YEAR),*tail])
        else:
            # Positional identifiers avoid spreadsheet evaluation of free text.
            for i,amounts in enumerate(y['ledger']):
                writer.writerow([*start,'part'+str(i+1),*amounts,*([None]*12),*tail])
            for bucket,vector in zip(BINS,y['bins'],strict=True):
                writer.writerow([*start,bucket,*([None]*4),*vector,*tail])
    raw=out.getvalue().encode('ascii')
    verify_flow(recovery,raw,annual)
    return raw


def vector(c,wet):
    water=wet*val(c['water'])/100
    dry=wet-water
    atoms=[dry*val(c[k])/100 for k in ELEMENTS]
    bio=dry*val(c['bio'])/100
    return [wet,water,dry,*atoms,dry*(100-sum(val(c[k]) for k in ELEMENTS))/100,bio,dry-bio]


def margin(limit,load):
    diff=limit-load
    return D(0) if abs(diff)*2**49<=max(limit,load) else diff


def oracle(day,doc,r,f):
    days=D(doc['parameters']['daysInYear']['value'])
    total=D(str(day['dailyGenerated']))*days
    site=r['sites']['ABCDEF'.index(f['gate'])]
    feed=total*val(site['share'])/100
    capacity=val(site['days'])*val(f['hours'])*val(f['speed'])*val(f['availability'])/100
    processed=feed if margin(capacity,feed)>=0 else capacity
    parts=f['parts']
    target=int(f['target'])
    weights=[val(c['share'])*val(c['pick']) for c in parts]
    gross=processed*sum(weights)/10000
    purity=weights[target]/sum(weights) if gross else None
    recovery=processed*val(parts[target]['pick'])/100/feed if feed else None
    valid=weights[target]*100>=val(f['purity'])*sum(weights)
    capped=margin(val(f['limit']),gross)<0
    disposition='empty' if not gross else 'quality' if not valid else 'limit' if capped else 'within'
    received=(val(f['limit']) if capped else gross) if valid else D(0)
    bins={k:[D(0)]*12 for k in BINS}
    rows=[]
    for c,w in zip(parts,weights,strict=True):
        capture=processed*w/10000
        take=received*w/sum(weights) if capped and valid and gross else capture if valid else D(0)
        reject=processed*val(c['share'])*(100-val(c['pick']))/10000
        bypass=(feed-processed)*val(c['share'])/100
        row=[take,capture-take,reject,bypass]
        rows.append(row)
        for dest,x in zip(['receiver',f['excess'],f['reject'],f['bypass']],row,strict=True):
            for j,q in enumerate(vector(c,x)):
                bins[dest][j]+=q
    disposed=bins['common'][0]
    pending=bins['unresolved'][0]
    others=burial=cost=old_burial=open_mass=D(0)
    price=val(r['freight'])
    old_cost=D(0)
    limits=[]
    for i,s in enumerate(r['sites']):
        gate='ABCDEF'[i]
        mass=total*val(s['share'])/100
        if margin(val(s['capacity'])*val(s['days']),mass)<0:limits.append(gate)
        charge=mass*(val(s['fee'])+price*val(s['km']))
        cost+=charge
        old_cost+=charge
        if s['mode']=='unknown':
            open_mass+=mass
            continue
        if s['mode']=='reject':continue
        product=mass*val(s['yield'])/100 if s['mode']=='sort' else D(0)
        old_burial+=mass-product
        old_cost+=(mass-product)*price*val(s['onward'])
        if gate!=f['gate']:
            others+=product
            burial+=mass-product
            cost+=(mass-product)*price*val(s['onward'])
    rated=val(r['capacity'])*val(r['days'])
    baseline=old_cost+old_burial*val(r['rate']) if total and not limits and not open_mass and margin(rated,old_burial)>=0 else None
    common=burial+disposed
    unresolved=pending+open_mass
    spare=margin(rated,common)
    if spare<0:limits.append('common')
    status='over' if limits else 'unresolved' if unresolved else 'ok' if total else 'empty'
    cost+=disposed*price*val(site['onward'])+common*val(r['rate'])
    cost+=received*(val(f['fee'])+price*val(f['distance']))
    need(abs(total-received-others-common-unresolved)<=max(D('1e-40'),total*D('1e-45')),'Wet city balance')
    values=[feed,capacity,gross,purity,recovery,received,gross-received,processed-gross,feed-processed,
            disposed,pending,others,common,unresolved,spare,cost if status=='ok' else None,baseline]
    return [status,disposition,'|'.join(limits)],values,rows,bins


def verify_flow(recovery,raw,annual):
    magic,checksum,body=recovery.split(b'\n',2)
    need(magic==b'OE-CITY/3' and checksum.decode()==sha(body),'Flow recovery checksum')
    current=parse(body)['current']
    fields(current,'doc facility routing flow')
    doc,r,f=(current[k] for k in ('doc','routing','flow'))
    feed=replay_document(doc)
    need(feed['status']=='READY' and r['version']==f['version']==1 and f['gate'] in list('ABCDEF')
         and r['sites']['ABCDEF'.index(f['gate'])]['mode']=='sort','Flow inputs')
    text=raw.decode('ascii')
    table=list(csv.reader(StringIO(text,newline=''),strict=True))
    expected=len(feed['annual'])*(1 if annual else len(f['parts'])+3)
    need(table[0]==header(annual) and len(table)==text.count('\r\n')==expected+1,'Flow table shape')
    tail=[str(doc['revision']),r['priceYear'],sha(recovery)]
    cursor=iter(table[1:])
    def compare(tags,values):
        row=next(cursor)
        need(row[:len(tags)]==tags and row[-3:]==tail and len(row)==len(table[0]),'Flow row identity')
        for i,(cell,v) in enumerate(zip(row[len(tags):-3],values,strict=True)):
            if v is None:
                need(cell=='','Unissued result')
                continue
            need(re.fullmatch(r'-?(?:0|[1-9]\d*)(?:\.\d+)?(?:e[+-]?\d+)?',cell),'CSV decimal')
            x=float(cell)
            need(math.isfinite(x) and (x==0)==(v==0) and (x<0)==(v<0)
                 and math.isclose(x,float(v),rel_tol=1e-10,abs_tol=1e-8),
                 'Flow replay '+str(tags)+' column '+str(i))
    with localcontext() as ctx:
        ctx.prec=60
        for y in feed['annual']:
            start=[str(y['year']),f['gate']]
            tags,values,parts,bins=oracle(y,doc,r,f)
            if annual:compare(start+tags,values)
            else:
                for i,row in enumerate(parts):compare(start+['part'+str(i+1)],row+[None]*12)
                for bucket in BINS:compare(start+[bucket],[None]*4+bins[bucket])
    return dict(status='PASS',revision=doc['revision'],gate=f['gate'],parts=len(f['parts']),
                years=len(feed['annual']),rows=expected,sha256=sha(raw),recovery=sha(recovery),
                scientificAcceptance='NOT_ASSERTED')
