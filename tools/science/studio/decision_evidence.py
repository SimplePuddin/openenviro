"""Verify browser-downloaded decision records against the original study and hand oracles.
No SciPy dependency and no re-issuing a solver certificate from an imported result.
"""
from math import fsum
from hashlib import sha256
from bounds import near, need, parse
from decision import source, restore, METRICS
from gate_evidence import archive_members
from profile_evidence import FILES


def verify_decisions(study_raw, feasible_raw, infeasible_raw):
    files=archive_members(study_raw,FILES,8*1024*1024)
    parent=parse(files['study/study-results.json'],8*1024*1024);binding=parse(files['profile-binding.json'])
    expected=source(parent,binding);ref=parent['plans'][0]['audit']['metrics'];total=fsum(91250*1.01**i for i in range(25));product=500000
    def inspect(raw,limit,status):
        q=restore(raw,expected);need(q=={'objective':'water','limits':{'npc':30000000,'product':limit},'acknowledged':False},'Decision fixture limits')
        row=parse(raw,2*1024*1024)['result'];cert=row['certificate']
        need(row['status']==cert['status']==status and cert['objective']=='water' and cert['epsilon']==q['limits'] and row['reference']==ref and row['units']==METRICS and row['projectWritten'] is False,'Decision result scope')
        return row,cert
    r,cert=inspect(feasible_raw,product,'OPTIMAL');p=r['plan'];m=p['metrics'];a=p['annual'];ph=p['physical']
    need(cert['rawStatus']==0 and 0<=cert['relativeGap']<=1e-8 and p['built']==['direct','mrf'] and set(m)==set(METRICS) and len(a)==25,'Decision optimal certificate')
    near(m['water'],.08*(product/.35+total-product),'independent minimum withdrawal',1e-4);near(m['water'],cert['dualBound'],'optimal dual bound',1e-4)
    near(m['product'],product,'minimum product',1e-4);near(m['stored'],total-product,'stored total',1e-4);near(m['capex']+fsum(x['discountedCost'] for x in a),m['npc'],'discounted cost',1e-4);need(m['npc']<=30000000,'NPC constraint')
    near(ph['residueDryT'],.69*total-.8*product,'independent dry mass',1e-4);near(ph['residueWaterT'],.31*total-.2*product,'independent residue water',1e-4);near(ph['biodegradableDryT'],.361*total-.544*product,'independent biodegradable dry mass',1e-4)
    for k,v in m.items():near(p['delta'][k],v-ref[k],'reference delta '+k,1e-4)
    for i,row in enumerate(a):
        need(row['year']==2030+i,'decision year');near(row['inletT'],91250*1.01**i,'year feed');near(row['product']+row['stored'],row['inletT'],'wet mass');near(row['dryT']+row['waterT'],row['stored'],'residue mass');need(0<=row['bioDryT']<=row['dryT'],'biodegradable boundary')
    for k,kk in [('product','product'),('stored','stored'),('water','water'),('net','net')]:near(fsum(x[k] for x in a),m[kk],'annual total '+k,1e-4)
    b,bcert=inspect(infeasible_raw,800000,'INFEASIBLE');need(b['plan'] is None and bcert['rawStatus']==2 and 240*.35*365*25<800000,'Impossible recovery certificate')
    return dict(status='PASS',scope='ISSUED_DECISION_RECORD_VERIFICATION',feasibleSha256=sha256(feasible_raw).hexdigest(),infeasibleSha256=sha256(infeasible_raw).hexdigest(),studyBinding=expected['studyBinding'],waterM3=m['water'],productT=m['product'],projectWritten=False,scientificAcceptance='NOT_ASSERTED')
