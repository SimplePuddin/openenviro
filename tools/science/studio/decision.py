"""Constrained decision review of an issued annual study; no new numerical model.

Thresholds are lifetime totals on the exact source and price basis. Only optimal
solutions independently reconciled by the existing physical ledger are issued.
"""
from pathlib import Path
from math import fsum
from bounds import fields, need, num, near, sha, parse, encode
from bridge import binding, build_inputs, bounded_file, checksums, digest

# Stable presentation contract; assert agreement with the existing solver when used.
METRICS={'npc':'EUR','capex':'EUR','opex':'EUR undiscounted','climate':'kg CO2e',
         'product':'wet t','stored':'wet t','water':'m3 withdrawn',
         'freight':'loaded t km','net':'kWh over operation'}
MAXIMIZE={'product','net'}
MAX_RECORD=2*1024*1024


def query(value, require_ack=True):
    fields(value,'objective limits acknowledged')
    need(type(value['objective']) is str and value['objective'] in METRICS,'Unknown decision objective')
    limits=value['limits']
    need(type(limits) is dict and 1<=len(limits)<=len(METRICS) and set(limits)<=set(METRICS),'Choose at least one explicit lifetime threshold')
    for key,v in limits.items():num(v,-1e14 if key in ('npc','net') else 0,1e14,key)
    need(type(value['acknowledged']) is bool and (not require_ack or value['acknowledged']),'Explicit decision acknowledgement required')
    return value


def source(parent,b):
    return dict(studyBinding=parent['binding'],profileSha256=b['profileSha256'],archiveSha256=b['archiveSha256'],
        reviewSha256=b['reviewSha256'],project=b['project'],revision=b['revision'],priceYear=b['priceYear'],
        referencePlan=parent['plans'][0]['id'],algorithm='oe-constrained-review/1',
        codeSha256=digest(Path(__file__).read_bytes()))


def read_parent(folder,c,raw):
    from report import verified
    folder=Path(folder);need((folder/'study/study-results.json').is_file(),'Select a feasible issued study')
    for root in (folder,folder/'study'):
        need(bounded_file(root/'SHA256SUMS',65536)==checksums(root),'Issued study checksum mismatch')
    parent=parse(bounded_file(folder/'study/study-results.json',16*1024*1024),16*1024*1024)
    verified(parent,sha(parent))
    r=parse(bounded_file(folder/'review-input.json',1048576));files=build_inputs(c,r)
    b=parse(bounded_file(folder/'profile-binding.json',1048576))
    need(b==binding(c,r,files,parent) and b['studyStatus']=='PREVIEW','Issued study binding mismatch')
    need(bounded_file(folder/'profile.oeprofile.json',240000)==raw and bounded_file(folder/'study/baseline.openenviro',1048576)==c['archive'],'Issued source changed')
    need(parent['years']==c['years'] and all(parent['files'][k]==v for k,v in files.items()),'Issued inputs changed')
    return parent, b, files


def evaluate(parent,b,files,q):
    from assessment import Study, reconcile, METRICS as existing, MAXIMIZE as directions
    from planning import solve
    from physical import chain
    query(q);need(existing==METRICS and directions==MAXIMIZE,'Decision metric contract changed')
    st=Study(files['network.json'],files['site.json'],parent['years'])
    need(st.source==parent['source']['study'],'Reconstructed study differs')
    src=source(parent,b);ref=parent['plans'][0]['audit']['metrics']
    cert=solve(st,q['objective'],q['limits'])
    report={k:cert[k] for k in ('status','objective','epsilon','message','relativeGap','dualBound','rawStatus')}
    result=dict(status=cert['status'],certificate=report,plan=None,reference=ref,units=METRICS,
        limitations=[*parent['limitations'],'Constraints refer to this exact base scenario, not stress-case robustness.',
                     'Material composition is before decay; separated bales are not verified final recycling.'],projectWritten=False)
    if cert['status']=='OPTIMAL':
        p=cert['plan'];need(p is not None and cert['relativeGap'] is not None and cert['relativeGap']<=1e-8,'Missing optimality certificate')
        a=p['audit'];m=a['metrics']
        physical=chain(st.s,st.n,st.geo,st.years,p['flows'],sha([src,q,p['id']]))
        reconcile(st,a,physical)
        for k,v in q['limits'].items():
            need((v-m[k] if k in MAXIMIZE else m[k]-v)<=1e-6+abs(v)*1e-9,'Decision threshold violated: '+k)
        annual=[]
        for row,phy in zip(a['annual'],physical['annual'],strict=True):
            near(row['inletT'],row['product']+row['stored'],'decision wet balance')
            near(phy['wetT'],phy['dryT']+phy['waterT'],'decision residual composition')
            annual.append({**{k:row[k] for k in ('year','inletT','product','stored','discountedCost','net','water')},
                           **{k:phy[k] for k in ('dryT','waterT','bioDryT','occupiedM3')}})
        result['plan']=dict(id=p['id'],built=p['built'],metrics=m,delta={k:m[k]-ref[k] for k in METRICS},
            annual=annual,physical=dict(residueDryT=fsum(x['dryT'] for x in annual),residueWaterT=fsum(x['waterT'] for x in annual),
            biodegradableDryT=fsum(x['bioDryT'] for x in annual),occupiedM3=annual[-1]['occupiedM3'],
            postClosureCH4kg=a['postClosureCH4kg'],climateEndYear=a['climateEndYear']))
    record=dict(schema='oe-science-decision/1',source=src,query=q,result=result)
    record['sha256']=sha(record)
    need(len(encode(record))<=MAX_RECORD,'Decision record limit')
    return record


def restore(raw,expected_source):
    r=parse(raw,MAX_RECORD);fields(r,'schema source query result sha256')
    need(r['schema']=='oe-science-decision/1' and r['sha256']==sha({k:v for k,v in r.items() if k!='sha256'}),'Decision record checksum mismatch')
    need(r['source']==expected_source,'Decision belongs to a different study, assumptions or algorithm')
    # This is not authentication of historical results. Never load them into current UI.
    return {**query(r['query']), 'acknowledged':False}
