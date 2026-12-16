"""Independent browser-fixture annual and investment ledger oracle.

The browser forces all five fixed facilities to commission in 2054 and to process
all 18,250 available design-capacity tonnes that year. Earlier years are raw-only.
The prior physical and accounting downloads are independently checked upstream.
"""
from hashlib import sha256
from math import fsum, isfinite
from bounds import need, near, parse
from portfolio_evidence import open_parent
from portfolio_planner import restore
from accounting_evidence import CAPS, DEST


def verify_planner(study_raw,portfolio_raw,accounting_raw,planner_raw):
    parent,b=open_parent(study_raw);original=parse(portfolio_raw,2*1024*1024);account=parse(accounting_raw,2*1024*1024);record=parse(planner_raw,2*1024*1024);q=restore(planner_raw,parent,b);r=record['result'];p=r['plan']
    aq=account['query'];techs=('compost','ad','wte','pyrolysis','gasification')
    expected=dict(technology='portfolio-planner',template=aq['alternatives'][1],priceYear=2030,source=aq['source'],boundary=aq['boundary'],routes=aq['routes'],destinations=aq['destinations'],objective='grossCost',limits={'processed':18250},investment={k:dict(earliestYear=2054,latestYear=2054,lifeYears=10,replacementEUR=50000,replacementKgCO2e=5000) for k in techs},acknowledged=False)
    need(q==expected,'Planner explicit fixture query differs')
    need(r['status']=='OPTIMAL_DECLARED_MODEL' and r['solverStatus']==0 and type(r['relativeGap']) in (int,float) and isfinite(r['relativeGap']) and 0<=r['relativeGap']<=1e-8 and r['scope']=='DECLARED_FIXED_DESIGN_ANNUAL_MILP' and r['priceYear']==2030 and r['projectWritten'] is False and r['baselineChanged'] is False and r['scientificAcceptance']=='NOT_ASSERTED','Planner certificate scope')
    need(p['commissioned']==dict.fromkeys(techs,2054) and len(p['annual'])==25,'Planner commissioning schedule')
    cost=[];climate=[]
    for i,(old,row) in enumerate(zip(original['result']['annual'],p['annual'],strict=True)):
        on=i==24;processed=18250 if on else 0;raw=old['baselineResidualT']-processed
        masses={k:v['massT'] if on else 0 for k,v in old['outlets'].items() if k!='rawResidual'};receiving=dict.fromkeys(CAPS,0.);receiving['rawDisposal']=raw
        for k,v in masses.items():receiving[DEST[k]]+=v
        assigned=fsum(receiving.values());tkm=processed*8+assigned*4;fixed=25000 if on else 0;cap=500000 if on else 0;emb=100000 if on else 0
        var=processed*10;fee=assigned*2;haul=tkm*.14;other=processed*5;receiving_ghg=assigned*20;haul_ghg=tkm*.085;pv=cap*1.04**(-i)+(fixed+var+fee+haul)*1.04**(-i-1);ghg=emb+other+receiving_ghg+haul_ghg
        e=dict(year=2030+i,days=365,baselineResidualT=old['baselineResidualT'],processedT=processed,rawResidualT=raw,externalT=old['externalInputsT'] if on else 0,boundaryOtherT=old['boundaryOtherT'] if on else 0,capitalEUR=cap,replacementEUR=0,fixedEUR=fixed,variableEUR=var,receivingEUR=fee,freightEUR=haul,loadedTkm=tkm,investmentKgCO2e=emb,otherProcessKgCO2e=other,fossilWtEKgCO2=0,receivingKgCO2e=receiving_ghg,freightKgCO2e=haul_ghg,discountedEUR=pv,climateKgCO2e=ghg)
        need(set(row)==set(e)|{'flowsT','receivingT','outletsT'},'Planner annual ledger inventory')
        for k,v in e.items():near(row[k],v,'Planner independent '+k,1e-5)
        for name,expect in [('flowsT',dict.fromkeys(techs,3650 if on else 0)),('receivingT',receiving),('outletsT',masses)]:
            need(set(row[name])==set(expect),'Planner '+name+' inventory')
            for k,v in expect.items():near(row[name][k],v,'Planner independent '+name+' '+k,1e-5)
        near(row['baselineResidualT']+row['externalT'],assigned+row['boundaryOtherT'],'Planner independent mass balance',1e-5)
        cost.append(pv);climate.append(ghg)
    near(p['metrics']['grossCost'],fsum(cost),'Planner independent present cost',1e-5);near(p['metrics']['climate'],fsum(climate),'Planner independent climate',1e-5);near(p['metrics']['processed'],18250,'Planner independent processed mass')
    return dict(status='PASS',scope='ISSUED_FIXED_DESIGN_PLANNER_VERIFICATION',studyBinding=parent['binding'],plannerSha256=sha256(planner_raw).hexdigest(),commissioned=5,processedT=18250,grossEUR=fsum(cost),climateKgCO2e=fsum(climate),projectWritten=False,baselineChanged=False,scientificAcceptance='NOT_ASSERTED')
