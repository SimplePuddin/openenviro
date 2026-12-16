"""Independent finance and finite-selection arithmetic for the actual browser record.

Uses the previously independently checked joint physical download, not the new
accounting evaluator. The browser fixture deliberately contains an incomplete
alternative and two complete ones, of which the high compost share has the
lower declared emissions and the lower share has lower gross cost.
"""
from copy import deepcopy
from hashlib import sha256
from math import fsum
from bounds import need, near, parse
from portfolio_evidence import open_parent
from portfolio_accounting import restore

CAPS=('rawDisposal','solidTreatment','solidDisposal','liquidTreatment','gasTreatment')
# Independent fixture mapping. Every non-raw stream is assigned to treatment;
# the raw residue is assigned to disposal. No site acceptance is claimed.
DEST={'rawResidual':'rawDisposal','compost.product':'solidTreatment','ad.cake':'solidTreatment','ad.liquid':'liquidTreatment','wte.bottomAsh':'solidTreatment','wte.apcResidue':'solidTreatment','pyrolysis.char':'solidTreatment','pyrolysis.organicCondensate':'liquidTreatment','pyrolysis.noncondensableGas':'gasTreatment','pyrolysis.aqueous':'liquidTreatment','gasification.solidResidue':'solidTreatment','gasification.tar':'liquidTreatment','gasification.aqueous':'liquidTreatment','gasification.rawGas':'gasTreatment'}


def verify_accounting(study_raw,portfolio_raw,accounting_raw):
    parent,b=open_parent(study_raw);original=parse(portfolio_raw,2*1024*1024);record=parse(accounting_raw,2*1024*1024);q=restore(accounting_raw,parent,b);r=record['result']
    need(q['priceYear']==2030 and q['objective']=='climate' and q['limits']=={} and q['acknowledged'] is False,'Accounting fixture review')
    need(q['source']=='Synthetic teaching factors; not measured or market data' and q['boundary']=='Residual subsystem, no avoided burden or revenue; synthetic receiving boundary, not site acceptance','Accounting declared sources')
    need(q['routes']=={k:dict(capitalEUR=100000,capitalKgCO2e=20000,fixedEURYear=5000,variableEURt=10,otherKgCO2eT=5,inboundKm=8) for k in ('compost','ad','wte','pyrolysis','gasification')},'Accounting explicit facility factors')
    need(q['destinations']=={k:dict(feeEURt=2,kgCO2eT=20,loadedKm=4) for k in CAPS},'Accounting explicit receiving factors')
    expected=deepcopy(original['query']);expected['capacities']=dict.fromkeys(CAPS,1000)
    need(q['alternatives'][0]==expected,'Accounting incomplete physical alternative')
    expected['fates']={k:dict(treatment=0 if k=='rawResidual' else 1,disposal=1 if k=='rawResidual' else 0) for k in DEST}
    need(q['alternatives'][1]==expected,'Accounting complete high-throughput alternative')
    next(x for x in expected['routes'] if x['technology']=='compost')['fraction']=.05
    need(q['alternatives'][2]==expected,'Accounting complete lower-throughput alternative')
    need(r['scope']=='DECLARED_RESIDUAL_GROSS_ACCOUNTING' and r['status']=='FINITE_SELECTION' and r['scientificAcceptance']=='NOT_ASSERTED' and r['projectWritten'] is False and r['baselineChanged'] is False and r['currency']=='EUR' and r['priceYear']==2030,'Accounting screening scope')
    near(r['realDiscount'],.04,'Accounting discount basis');near(r['freightEURtkm'],.14,'Accounting freight basis');near(r['freightKgCO2etkm'],.085,'Accounting freight climate basis')
    need(len(r['alternatives'])==3 and r['rank']==[2,3] and r['selected']==2 and r['pareto']==[2,3],'Accounting finite rank and Pareto')
    values=[]
    for idx,a in enumerate(r['alternatives']):
        need(a['alternative']==idx+1 and a['routeCount']==5 and a['eligible']==(idx>0) and a['status']==('DECLARED_BOUNDARY_COMPLETE' if idx else 'INCOMPLETE_UNASSIGNED_FATES') and not a['violations'],'Accounting alternative identity')
        expected_annual=[]
        for i,(old,row) in enumerate(zip(original['result']['annual'],a['annual'],strict=True)):
            # Previous verified physical record has five 3650-t routes. Lower
            # compost share uses the known analytic food inventory and yield.
            compost=3650 if idx<2 else min(91250*1.01**i*.35*.05,3650)
            processed=14600+compost;raw=old['baselineResidualT']-processed
            mass={k:v['massT'] for k,v in old['outlets'].items()};mass['rawResidual']=raw;mass['compost.product']=compost*.4*.7/.6
            assigned=fsum(v*(q['alternatives'][idx]['fates'][k]['treatment']+q['alternatives'][idx]['fates'][k]['disposal']) for k,v in mass.items())
            unresolved=fsum(mass.values())-assigned;tkm=processed*8+assigned*4
            var=processed*10;receive=assigned*2;haul=tkm*.14;other=processed*5;recv_ghg=assigned*20;haul_ghg=tkm*.085;fixed=25000;discount=1.04**(-i-1)
            expense=fixed+var+receive+haul;emissions=other+recv_ghg+haul_ghg
            e=dict(year=2030+i,processedT=processed,unresolvedT=unresolved,fixedEUR=fixed,variableEUR=var,receivingEUR=receive,freightEUR=haul,loadedTkm=tkm,otherProcessKgCO2e=other,modelledFossilWtEKgCO2=0,receivingKgCO2e=recv_ghg,freightKgCO2e=haul_ghg,knownOperatingEUR=expense,knownOperatingKgCO2e=emissions,discount=discount,knownDiscountedEUR=expense*discount)
            need(set(row)==set(e),'Accounting annual ledger inventory')
            for k,v in e.items():near(row[k],v,'Accounting independent '+k,1e-5)
            expected_annual.append(e)
        totals={k:fsum(x[k] for x in expected_annual) for k in expected_annual[0] if k not in ('year','discount')};totals.update(capitalEUR=500000,capitalKgCO2e=100000,knownGrossEUR=500000+totals['knownDiscountedEUR'],knownClimateKgCO2e=100000+totals['knownOperatingKgCO2e'])
        need(set(totals)==set(a['totals']),'Accounting total ledger inventory')
        for k,v in totals.items():near(a['totals'][k],v,'Accounting independent total '+k,1e-5)
        if idx:
            need(set(a['metrics'])=={'grossCost','climate','processed'},'Accounting eligible metrics');near(a['metrics']['grossCost'],totals['knownGrossEUR'],'Accounting gross objective');near(a['metrics']['climate'],totals['knownClimateKgCO2e'],'Accounting climate objective');near(a['metrics']['processed'],totals['processedT'],'Accounting processed objective')
        else:need(a['metrics'] is None and totals['unresolvedT']>0,'Incomplete accounting cannot rank')
        values.append(totals)
    need(values[1]['knownGrossEUR']>values[2]['knownGrossEUR'] and values[1]['knownClimateKgCO2e']<values[2]['knownClimateKgCO2e'],'Independent climate/cost tradeoff')
    return dict(status='PASS',scope='ISSUED_PORTFOLIO_ACCOUNTING_VERIFICATION',studyBinding=parent['binding'],accountingSha256=sha256(accounting_raw).hexdigest(),alternatives=3,eligible=2,selected=2,pareto=[2,3],grossEUR=[v['knownGrossEUR'] for v in values],climateKgCO2e=[v['knownClimateKgCO2e'] for v in values],projectWritten=False,baselineChanged=False,scientificAcceptance='NOT_ASSERTED')
