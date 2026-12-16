"""Joint screening of explicit, separately sized process routes on one issued plan.

No allocation optimization, mixing, recirculation, site compatibility or benefit
credit. Shared outlet capacities are declared mass accounting envelopes, not
permits or facility acceptance. All old process records remain independent.
"""
from copy import deepcopy
from decimal import Decimal
from math import fsum
from pathlib import Path
import re
from bounds import fields, need, num, near, sha, encode, parse
from bridge import digest
import process_review as bio
import thermal_review as wte
import conversion_review as conversion

ENGINES={'compost':bio,'ad':bio,'wte':wte,'pyrolysis':conversion,'gasification':conversion}
CAPACITIES=('rawDisposal','solidTreatment','solidDisposal','liquidTreatment','gasTreatment')
# Each row is (id, annual process mass field, eligible treatment group, eligible disposal group).
STREAMS={'compost':(('product','wetProductT','solidTreatment','solidDisposal'),),
 'ad':(('cake','cakeT','solidTreatment','solidDisposal'),('liquid','liquidT','liquidTreatment',None)),
 'wte':(('bottomAsh','bottomAshT','solidTreatment','solidDisposal'),('apcResidue','apcResidueT','solidTreatment','solidDisposal')),
 'pyrolysis':(('char','charT','solidTreatment','solidDisposal'),('organicCondensate','organicCondensateT','liquidTreatment',None),('noncondensableGas','noncondensableGasT','gasTreatment',None),('aqueous','aqueousT','liquidTreatment',None)),
 'gasification':(('solidResidue','solidResidueT','solidTreatment','solidDisposal'),('tar','tarT','liquidTreatment',None),('aqueous','aqueousT','liquidTreatment',None),('rawGas','rawGasT','gasTreatment',None))}
LIMITS=['One issued baseline plan; at most one separately sized facility per technology and one material per facility. No mixing, transfer or feedback.',
 'Shares are fractions of the same pre-decay material inventory, not sequential routing. Bypass remains raw residual. No implicit reassignment.',
 'Fates are newly declared portfolio intentions, including WtE solids; separate prior WtE fate declarations remain historical, not double-counted.',
 'Shared capacities are represented-day average accounting envelopes (t/day as reported), not verified site or phase compatibility. APC and other streams require separate acceptance and classification.',
 'Compost apparent losses, AD gas and separate chemical equivalents, WtE stack gas/dust stay at their original process boundary. No invented downstream treatment or emissions.',
 'No additive cost, climate, recovery, energy sale, LCA or avoided storage credit; raw residual and downstream amounts are physical counterfactuals only. No live writes.']

def stream_specs(routes):
    return [('rawResidual',None,None,'rawDisposal')]+[(q['technology']+'.'+name,key,t,d) for q in routes for name,key,t,d in STREAMS[q['technology']]]

def validate(q,ack=True):
    fields(q,'technology plan routes capacities fates source acknowledged');need(q['technology']=='portfolio','Portfolio technology')
    need(type(q['plan']) is str and re.fullmatch('[0-9a-f]{64}',q['plan']),'Select one issued plan')
    routes=q['routes'];need(type(routes) is list and 1<=len(routes)<=len(ENGINES),'Select 1–5 separate process routes')
    techs=set();shares={}
    for r in routes:
        need(type(r) is dict and r.get('technology') in ENGINES,'Unknown portfolio route')
        tech=r['technology'];ENGINES[tech].validate(r);need(r['plan']==q['plan'],'All routes must use the same issued plan')
        need(tech not in techs,'Only one separately sized facility per technology');techs.add(tech)
        m=r['material'];shares[m]=shares.get(m,Decimal(0))+Decimal(str(r['fraction']))
        need(shares[m]<=1,'Combined requested shares exceed one for '+m)
    note=q['source'];need(type(note) is str and 0<len(note.strip())<=500 and len(note)<=500 and all(32<=ord(c)!=127 and not 0xd800<=ord(c)<=0xdfff for c in note),'Explicit portfolio outlet/capacity source required')
    need(not re.search(r'(?i)(?:sk-|gh[pousr]_)[a-z0-9_-]{12,}|bearer\s+\S+|private key|(?:api[_ -]?key|password|secret|access[_ -]?token)\s*[:=]',note),'Credential-like source text refused')
    need(type(q['acknowledged']) is bool and (q['acknowledged'] or not ack),'Explicit portfolio acknowledgement required')
    fields(q['capacities'],' '.join(CAPACITIES))
    for k,v in q['capacities'].items():num(v,0,1e6,k+' t/day')
    specs=stream_specs(routes);fields(q['fates'],' '.join(s[0] for s in specs))
    for stream,_,t,d in specs:
        f=q['fates'][stream];fields(f,'treatment disposal');a=num(f['treatment'],0,1,stream+' treatment');b=num(f['disposal'],0,1,stream+' disposal')
        need((t is not None or a==0) and (d is not None or b==0),'Unsupported destination for '+stream)
        need(Decimal(str(a))+Decimal(str(b))<=1,'Fate shares exceed one for '+stream)
    return q

def source(parent,b,q):
    plans=[p for p in parent['plans'] if p['id']==q['plan']];need(len(plans)==1,'Unknown portfolio plan');p=plans[0]
    return dict(studyBinding=parent['binding'],profileSha256=b['profileSha256'],archiveSha256=b['archiveSha256'],reviewSha256=b['reviewSha256'],project=b['project'],revision=b['revision'],plan=p['id'],planPreview=p['preview'],siteSha256=sha(parent['files']['site.json']),algorithm='oe-process-portfolio/1',code={Path(__file__).name:digest(Path(__file__).read_bytes())},routes=[ENGINES[r['technology']].source(parent,b,r) for r in q['routes']])

def evaluate(parent,b,q):
    validate(q);src=source(parent,b,q);plan=next(p for p in parent['plans'] if p['id']==q['plan'])
    records={r['technology']:ENGINES[r['technology']].evaluate(parent,b,r) for r in q['routes']}
    specs=stream_specs(q['routes']);rows=[]
    for i,y in enumerate(parent['years']):
        days=y['days'];available={k:v[i] for k,v in plan['physical']['residueTonnes'].items()};stored=plan['physical']['annual'][i]['wetT'];near(fsum(available.values()),stored,'Portfolio source residue')
        used={k:0. for k in available};route_rows={};boundary=0.;outside_inputs=0.
        for route in q['routes']:
            tech=route['technology'];r=records[tech]['result']['annual'][i];need(r['year']==y['year'] and r['days']==days,'Route time basis mismatch');m=route['material'];near(r['availableT'],available[m],'Shared source inventory');used[m]+=r['processedT'];route_rows[tech]=dict(material=m,processedT=r['processedT'],requestedT=r['requestedT'],capacityBypassT=r['capacityBypassT'],feedDryT=r['feedDryT'],feedWaterT=r['feedWaterT'])
            if tech=='compost':external=r['addedWaterT'];other=r['apparentDryLossT']+r['apparentWaterRemovalT']
            elif tech=='ad':external=r['addedWaterT'];other=fsum(r[k] for k in ('methaneT','carbonDioxideT','ammoniaSideT','sulfideSideT'))
            elif tech=='wte':external=r['airT']+r['reagentT'];other=r['stackGasT']+r['stackDustT']
            else:external=r['agentT'];other=0.
            near(r['processedT']+external,other+fsum(r[k] for _,k,_,_ in STREAMS[tech]),'Independent route outlet closure',1e-5)
            boundary+=other;outside_inputs+=external
        remainder={k:available[k]-used[k] for k in available}
        for m,v in remainder.items():need(v>=-1e-7,'Shared material overallocated: '+m)
        remainder={k:max(0.,v) for k,v in remainder.items()};processed=fsum(used.values());raw=fsum(remainder.values());near(stored,processed+raw,'Portfolio feed closure',1e-5)
        cap={k:0. for k in CAPACITIES};outlets={}
        for name,key,t,d in specs:
            mass=raw if key is None else records[name.split('.')[0]]['result']['annual'][i][key]
            f=q['fates'][name];a=mass*f['treatment'];bmass=mass*f['disposal'];u=mass*float(Decimal(1)-Decimal(str(f['treatment']))-Decimal(str(f['disposal'])))
            if t:cap[t]+=a
            if d:cap[d]+=bmass
            near(mass,a+bmass+u,'Portfolio fate closure',1e-5);outlets[name]=dict(massT=mass,treatmentT=a,disposalT=bmass,unresolvedT=u)
        for k,v in cap.items():
            limit=q['capacities'][k]*days;need(v<=limit+1e-7+1e-10*max(v,limit),'Shared capacity exceeded: '+k+' in '+str(y['year'])+f' ({v/days:.3f} > {q["capacities"][k]:.3f} t/day)')
        treated=fsum(v['treatmentT'] for v in outlets.values());disposed=fsum(v['disposalT'] for v in outlets.values());unresolved=fsum(v['unresolvedT'] for v in outlets.values())
        near(stored+outside_inputs,treated+disposed+unresolved+boundary,'Portfolio entire mass boundary',1e-5)
        rows.append(dict(year=y['year'],days=days,baselineResidualT=stored,processedT=processed,rawResidualT=raw,externalInputsT=outside_inputs,boundaryOtherT=boundary,treatmentT=treated,disposalT=disposed,unresolvedT=unresolved,materialRemainingT=remainder,routes=route_rows,outlets=outlets,capacityUseT=cap))
    total={k:fsum(r[k] for r in rows) for k in ('baselineResidualT','processedT','rawResidualT','externalInputsT','boundaryOtherT','treatmentT','disposalT','unresolvedT')}
    total['routes']={tech:fsum(r['routes'][tech]['processedT'] for r in rows) for tech in records}
    total['outlets']={name:{k:fsum(r['outlets'][name][k] for r in rows) for k in ('massT','treatmentT','disposalT','unresolvedT')} for name,_,_,_ in specs}
    peak={k:max(r['capacityUseT'][k]/r['days'] for r in rows) for k in CAPACITIES}
    # Keep energies and physical co-products in their original process ledgers, never combine them as sales or avoided burdens.
    route_totals={tech:record['result']['totals'] for tech,record in records.items()}
    record=dict(schema='oe-science-portfolio/1',source=src,query=deepcopy(q),result=dict(status='CAPACITY_SCREENING',basis='REPRESENTED_DAY_AVERAGE_PRE_DECAY',annual=rows,totals=total,peakCapacityUseTDay=peak,routeTotals=route_totals,limitations=LIMITS,scientificAcceptance='NOT_ASSERTED',baselineChanged=False,projectWritten=False))
    record['sha256']=sha(record);need(len(encode(record))<=bio.MAX_PROCESS_RECORD,'Portfolio record size');return record

def restore(raw,parent,b):
    r=parse(raw,bio.MAX_PROCESS_RECORD);fields(r,'schema source query result sha256');need(r['schema']=='oe-science-portfolio/1' and r['sha256']==sha({k:v for k,v in r.items() if k!='sha256'}),'Portfolio checksum mismatch')
    q=validate(r['query']);reason='Portfolio belongs to a different study, plan or algorithm'
    # An old plan may not exist in the new study. Check identity before resolving
    # plan/material references, while retaining full source and code comparison.
    need(isinstance(r['source'],dict) and r['source'].get('studyBinding')==parent['binding'],reason)
    need(sum(p['id']==q['plan'] for p in parent['plans'])==1,reason)
    need(all(sum(m['id']==route['material'] for m in parent['files']['site.json']['materials'])==1 for route in q['routes']),reason)
    need(r['source']==source(parent,b,q),reason);return {**q,'acknowledged':False}
