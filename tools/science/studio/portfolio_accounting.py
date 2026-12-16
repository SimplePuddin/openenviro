"""Conditional gross cost / GHG ledger and finite selection of declared portfolios.

The physical solver is authoritative. This module never alters a baseline, routes
or process model. It does not claim full system LCA or an unconstrained optimum.
"""
from copy import deepcopy
from hashlib import sha256
from math import fsum
from pathlib import Path
import re
from bounds import fields, need, num, sha, encode, parse, near
from process_review import MAX_PROCESS_RECORD
import portfolio_review as port

TECH_FIELDS = 'capitalEUR capitalKgCO2e fixedEURYear variableEURt otherKgCO2eT inboundKm'
FATE_FIELDS = 'feeEURt kgCO2eT loadedKm'
METRICS = ('grossCost', 'climate', 'processed')
MAX_ALTERNATIVES = 5
LIMITATIONS = [
    'Residual subsystem only, from the same issued pre-decay inventory; no upstream, baseline storage or avoided-emission credit.',
    'Constant real EUR in the issued price year. Initial capital at t=0; annual fixed and throughput charges at year end; no revenue, salvage, residual value or automatic replacement.',
    'Declared process factors include all non-transport operations, external inputs, utility purchases and direct releases, except modelled fossil WtE CO2. Embodied capital and that fossil CO2 are counted separately.',
    'Declared receiving factors cover the specified treatment/disposal boundary, including downstream operations if explicitly included by the reviewer. Shared groups are screening envelopes, not verified acceptance or uniform waste classification.',
    'Loaded tonne-km only, with issued freight factors. Explicit inbound and outlet distances; zero is a declaration, not an inferred distance.',
    'Unassigned mass yields incomplete accounting: reported amounts are known gross subtotals only; incomplete candidates are not ranked. No presumed cost, sale or climate benefit for unresolved streams.',
    'Conditional selection and Pareto dominance among submitted alternatives only. No search over continuous flows, site permit, uncertainty guarantee, full LCA or external scientific acceptance.'
]


def note(s, label):
    need(type(s) is str and 0 < len(s.strip()) <= len(s) <= 500 and all(32 <= ord(c) != 127 and not 0xd800 <= ord(c) <= 0xdfff for c in s), label+' required')
    need(not re.search(r'(?i)(?:sk-|gh[pousr]_)[a-z0-9_-]{12,}|bearer\s+\S+|private key|(?:api[_ -]?key|password|secret|access[_ -]?token)\s*[:=]',s), 'Credential-like '+label+' refused')


def validate(q, ack=True):
    fields(q,'technology alternatives priceYear source boundary routes destinations objective limits acknowledged')
    need(q['technology']=='portfolio-accounting','Portfolio accounting technology')
    need(type(q['priceYear']) is int and 1900<=q['priceYear']<=9999,'Explicit EUR price year')
    note(q['source'],'Cost and factor source');note(q['boundary'],'Site and boundary note')
    need(type(q['acknowledged']) is bool and (q['acknowledged'] or not ack),'Explicit accounting acknowledgement required')
    alts=q['alternatives'];need(type(alts) is list and 1<=len(alts)<=MAX_ALTERNATIVES,'Select 1–5 distinct issued portfolio alternatives')
    design={};identities=set()
    for a in alts:
        port.validate(a);need(a['plan']==alts[0]['plan'],'Alternatives must share one issued plan')
        need(a['capacities']==alts[0]['capacities'],'Alternatives must share receiving capacities')
        # Route list order is not a distinct allocation. Do not manufacture alternatives by reordering.
        normalized={**a,'routes':sorted(a['routes'],key=lambda r:r['technology'])}
        identity=sha({k:v for k,v in normalized.items() if k not in ('source','acknowledged')})
        need(identity not in identities,'Duplicate portfolio alternative');identities.add(identity)
        for r in a['routes']:
            key=r['technology'];d={k:v for k,v in r.items() if k not in ('fraction','acknowledged')}
            need(key not in design or design[key]==d,'Shared technology must retain its design, material, capacity and process source: '+key)
            design[key]=d
    fields(q['routes'],' '.join(sorted(design)))
    for tech,r in q['routes'].items():
        fields(r,TECH_FIELDS)
        for k,v in r.items():num(v,0,1e12 if k.startswith('capital') or k=='fixedEURYear' else 1e6,tech+' '+k)
    fields(q['destinations'],' '.join(port.CAPACITIES))
    for group,r in q['destinations'].items():
        fields(r,FATE_FIELDS)
        for k,v in r.items():num(v,0,1e6,group+' '+k)
    need(q['objective'] in ('grossCost','climate'),'Unknown finite comparison objective')
    limits=q['limits'];need(type(limits) is dict and set(limits)<=set(METRICS),'Unknown comparison limit')
    for k,v in limits.items():num(v,0,1e14,k)
    return q


def source(parent,b,q):
    return dict(studyBinding=parent['binding'],profileSha256=b['profileSha256'],archiveSha256=b['archiveSha256'],reviewSha256=b['reviewSha256'],project=b['project'],revision=b['revision'],priceYear=b['priceYear'],algorithm='oe-portfolio-accounting/1',codeSha256=sha256(Path(__file__).read_bytes()).hexdigest(),portfolios=[port.source(parent,b,a) for a in q['alternatives']])


def ledger(record,q,network):
    r=record['result'];route_ids=[a['technology'] for a in record['query']['routes']]
    costs=q['routes'];dest=q['destinations'];rate=network['realDiscount'];freight_price=network['freightPrice'];freight_ghg=network['freightKgCO2e']
    cap=fsum(costs[k]['capitalEUR'] for k in route_ids);embodied=fsum(costs[k]['capitalKgCO2e'] for k in route_ids)
    fixed=fsum(costs[k]['fixedEURYear'] for k in route_ids)
    # The existing WtE model uses one fixed material and process specification
    # in every represented year, so its fossil CO2 is linear in processed wet t.
    wte=r['routeTotals'].get('wte',{});wm=wte.get('processedT',0);fossil_per_t=1000*wte.get('fossilCo2T',0)/wm if wm else 0.
    annual=[]
    for i,a in enumerate(r['annual']):
        m={k:a['routes'][k]['processedT'] for k in route_ids}
        variable=fsum(v*costs[k]['variableEURt'] for k,v in m.items());other=fsum(v*costs[k]['otherKgCO2eT'] for k,v in m.items())
        fossil=m.get('wte',0)*fossil_per_t
        receiving=fsum(v*dest[k]['feeEURt'] for k,v in a['capacityUseT'].items());receiving_ghg=fsum(v*dest[k]['kgCO2eT'] for k,v in a['capacityUseT'].items())
        tkm=fsum(v*costs[k]['inboundKm'] for k,v in m.items())+fsum(v*dest[k]['loadedKm'] for k,v in a['capacityUseT'].items())
        haul=tkm*freight_price;haul_ghg=tkm*freight_ghg;discount=(1+rate)**(-i-1)
        opex=fsum((fixed,variable,receiving,haul));ghg=fsum((other,fossil,receiving_ghg,haul_ghg))
        annual.append(dict(year=a['year'],processedT=a['processedT'],unresolvedT=a['unresolvedT'],fixedEUR=fixed,variableEUR=variable,receivingEUR=receiving,freightEUR=haul,loadedTkm=tkm,otherProcessKgCO2e=other,modelledFossilWtEKgCO2=fossil,receivingKgCO2e=receiving_ghg,freightKgCO2e=haul_ghg,knownOperatingEUR=opex,knownOperatingKgCO2e=ghg,discount=discount,knownDiscountedEUR=opex*discount))
    near(fsum(a['modelledFossilWtEKgCO2'] for a in annual),1000*wte.get('fossilCo2T',0),'WtE fossil accounting')
    totals={k:fsum(a[k] for a in annual) for k in annual[0] if k not in ('year','discount')}
    totals.update(capitalEUR=cap,capitalKgCO2e=embodied,knownGrossEUR=cap+totals['knownDiscountedEUR'],knownClimateKgCO2e=embodied+totals['knownOperatingKgCO2e'])
    complete=all(a['unresolvedT']<=1e-7 for a in annual)
    metrics=dict(grossCost=totals['knownGrossEUR'],climate=totals['knownClimateKgCO2e'],processed=totals['processedT'])
    return dict(portfolioSha256=record['sha256'],routeCount=len(route_ids),status='DECLARED_BOUNDARY_COMPLETE' if complete else 'INCOMPLETE_UNASSIGNED_FATES',annual=annual,totals=totals,metrics=metrics if complete else None)


def evaluate(parent,b,q):
    validate(q);need(q['priceYear']==b['priceYear'],'Accounting price year differs from issued study')
    src=source(parent,b,q);network=parent['files']['network.json']['network'];rows=[]
    for i,a in enumerate(q['alternatives']):
        # Fresh calculation from reviewed inputs, never from imported result claims.
        row=ledger(port.evaluate(parent,b,a),q,network);row['alternative']=i+1
        row['violations']=[k for k,v in q['limits'].items() if row['metrics'] is not None and (row['metrics'][k]<v if k=='processed' else row['metrics'][k]>v)]
        row['eligible']=row['metrics'] is not None and not row['violations'];rows.append(row)
    eligible=[r for r in rows if r['eligible']]
    # Tie-break by the other objective, then explicit submission order.
    other='climate' if q['objective']=='grossCost' else 'grossCost'
    rank=sorted(eligible,key=lambda a:(a['metrics'][q['objective']],a['metrics'][other],a['alternative']))
    pareto=[]
    for r in eligible:
        v=r['metrics'];dominated=any(all(s['metrics'][k]<=v[k] for k in ('grossCost','climate')) and any(s['metrics'][k]<v[k] for k in ('grossCost','climate')) for s in eligible)
        if not dominated:pareto.append(r['alternative'])
    result=dict(status='FINITE_SELECTION' if rank else 'NO_ELIGIBLE_ALTERNATIVE',alternatives=rows,rank=[r['alternative'] for r in rank],selected=rank[0]['alternative'] if rank else None,pareto=pareto,currency='EUR',priceYear=b['priceYear'],realDiscount=network['realDiscount'],freightEURtkm=network['freightPrice'],freightKgCO2etkm=network['freightKgCO2e'],scope='DECLARED_RESIDUAL_GROSS_ACCOUNTING',limitations=LIMITATIONS,baselineChanged=False,projectWritten=False,scientificAcceptance='NOT_ASSERTED')
    rec=dict(schema='oe-science-portfolio-accounting/1',source=src,query=deepcopy(q),result=result);rec['sha256']=sha(rec)
    need(len(encode(rec))<=MAX_PROCESS_RECORD,'Accounting record size');return rec


def restore(raw,parent,b):
    r=parse(raw,MAX_PROCESS_RECORD);fields(r,'schema source query result sha256');need(r['schema']=='oe-science-portfolio-accounting/1' and r['sha256']==sha({k:v for k,v in r.items() if k!='sha256'}),'Accounting checksum mismatch')
    q=validate(r['query']);reason='Accounting belongs to a different study, plan or algorithm'
    # Binding precedes plan/material lookup, including nested queries (PR42G FIX1).
    need(type(r['source']) is dict and r['source'].get('studyBinding')==parent['binding'],reason)
    need(q['priceYear']==b['priceYear'] and all(sum(p['id']==a['plan'] for p in parent['plans'])==1 and all(sum(m['id']==x['material'] for m in parent['files']['site.json']['materials'])==1 for x in a['routes']) for a in q['alternatives']),reason)
    need(r['source']==source(parent,b,q),reason)
    return {**q,'acknowledged':False}
