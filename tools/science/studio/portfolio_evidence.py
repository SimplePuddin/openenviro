"""Independent arithmetic for actual browser conversion and portfolio downloads.

Do not invoke the conversion or portfolio solvers here. The original biological
and WtE downloads are independently checked by their existing evidence gates.
"""
from hashlib import sha256
from math import fsum
from bounds import parse,near,need
from gate_evidence import archive_members
from profile_evidence import FILES
from conversion_review import restore as restore_conversion, examples
from portfolio_review import restore as restore_portfolio

NAMES={'pyrolysis':('char','organicCondensate','noncondensableGas','aqueous'),
       'gasification':('solidResidue','tar','aqueous','rawGas')}

def open_parent(study):
    data=archive_members(study,FILES,8*1024*1024)
    return parse(data['study/study-results.json'],8*1024*1024),parse(data['profile-binding.json'])

def scope(r,status):
    need(r['status']==status and r['basis']=='REPRESENTED_DAY_AVERAGE_PRE_DECAY' and r['scientificAcceptance']=='NOT_ASSERTED' and r['projectWritten'] is False and r['baselineChanged'] is False and len(r['annual'])==25,'Physical review scope')

def verify_conversions(study_raw,pyro_raw,gas_raw):
    parent,b=open_parent(study_raw);result={}
    # Independent per-kg wet teaching fixture: explicit mass sums and LHV values.
    # Values below are not read from the solver or the result being checked.
    for tech,raw,energy,agent,mass in [('pyrolysis',pyro_raw,(3,2,1,0),0,(.1594,.0863,.0683,.686)),('gasification',gas_raw,(2,1,0,2),.25,(.1294,.0392,.7554,.326))]:
        q=restore_conversion(raw,parent,b);need(q['plan']==parent['plans'][0]['id'] and q['material']=='Food' and q['technology']==tech and q['fraction']==.25 and q['capacityTDay']==20 and q['settings']==examples()[tech] and q['acknowledged'] is False,'Conversion fixture query')
        r=parse(raw,2*1024*1024)['result'];scope(r,'SCREENING');rows=r['annual'];total=r['totals']
        # Atomic masses independently written for the water partition; raw-gas
        # mass sum is 0.08+0.006+0.04+0.01+0.09+0.1 = 0.326 kg/kg wet.
        wh=2*1.008/(2*1.008+16);elements=dict(C=.18,H=.024+.6*wh,O=.14+.6*(1-wh),N=.01,S=.0008,Cl=.0012,ash=.044)
        if tech=='gasification':elements['H']+=.1*wh;elements['O']+=.05+.1*(1-wh);elements['N']+=.1
        for i,a in enumerate(rows):
            days=365;m=20*days;available=91250*1.01**i*.35;stored=91250*1.01**i-240*.35*days
            need(a['year']==2030+i and a['days']==days,'Conversion annual basis')
            expected=dict(availableT=available,requestedT=available*.25,processedT=m,capacityBypassT=available*.25-m,unselectedT=available*.75,otherResidueT=stored-available,residualOutsideProcessT=stored-m,feedDryT=m*.4,feedWaterT=m*.6,agentT=m*agent,feedChemicalKWh=m*1000*8/3.6,deliveredHeatKWh=m*1000/3.6,importedElectricKWh=m*40,productChemicalKWh=m*1000*sum(energy)/3.6,unallocatedLhvKWh=m*1000*(9-sum(energy))/3.6)
            for n,v,e in zip(NAMES[tech],mass,energy,strict=True):expected[n+'T']=m*v;expected[n+'ChemicalKWh']=m*1000*e/3.6
            for k,v in elements.items():expected['input_'+k+'T']=expected['output_'+k+'T']=m*v
            if tech=='gasification':
                expected.update(oxygenT=m*.05,nitrogenT=m*.1,steamT=m*.1)
                expected.update({'rawGas_'+k+'T':m*v for k,v in dict(CO=.08,H2=.006,CO2=.04,CH4=.01,N2=.09,H2O=.1,H2S=0,NH3=0,HCl=0,O2=0).items()})
            need(set(a)=={'year','days',*expected},'Conversion row fields')
            for k,v in expected.items():near(a[k],v,'independent conversion '+k,1e-5)
            near(m*(1+agent),fsum(a[n+'T'] for n in NAMES[tech]),'Independent total conversion mass')
        need(set(total)==set(rows[0])-{'year','days'},'Conversion totals fields')
        for k,v in total.items():near(v,fsum(a[k] for a in rows),'Conversion total '+k,1e-5)
        result[tech+'Sha256']=sha256(raw).hexdigest();result[tech+'ProcessedT']=total['processedT'];result[tech+'ProductChemicalKWh']=total['productChemicalKWh']
    return dict(status='PASS',scope='ISSUED_CONVERSION_RECORD_VERIFICATION',studyBinding=parent['binding'],scientificAcceptance='NOT_ASSERTED',projectWritten=False,baselineChanged=False,**result)

def verify_joint(study_raw,portfolio_raw,previous):
    parent,b=open_parent(study_raw);q=restore_portfolio(portfolio_raw,parent,b)
    r=parse(portfolio_raw,2*1024*1024)['result'];scope(r,'CAPACITY_SCREENING')
    need(q['plan']==parent['plans'][0]['id'] and q['acknowledged'] is False and {x['technology'] for x in q['routes']}==set(previous),'Portfolio route identities')
    need(q['capacities']==dict(rawDisposal=500,solidTreatment=30,solidDisposal=0,liquidTreatment=0,gasTreatment=0),'Portfolio fixture capacities')
    expected_fates={'rawResidual':(0,.5),'compost.product':(.5,0),'ad.cake':(0,0),'ad.liquid':(0,0),'wte.bottomAsh':(0,0),'wte.apcResidue':(0,0),'pyrolysis.char':(.5,0),'pyrolysis.organicCondensate':(0,0),'pyrolysis.noncondensableGas':(0,0),'pyrolysis.aqueous':(0,0),'gasification.solidResidue':(.5,0),'gasification.tar':(0,0),'gasification.aqueous':(0,0),'gasification.rawGas':(0,0)}
    need(q['fates']=={k:dict(treatment=x,disposal=y) for k,(x,y) in expected_fates.items()},'Portfolio explicit fixture fates')
    old={tech:parse(raw,2*1024*1024) for tech,raw in previous.items()}
    scale={tech:10/old[tech]['query']['capacityTDay'] for tech in old}
    for route in q['routes']:
        tech=route['technology'];ref=old[tech]['query'];need(route['fraction']==.2 and route['capacityTDay']==10 and route['material']=='Food' and route['settings']==ref['settings'] and route['plan']==ref['plan'] and route['source']==ref['source'],'Portfolio staged route settings')
    groups={'compost.product':('compost','wetProductT'),'ad.cake':('ad','cakeT'),'ad.liquid':('ad','liquidT'),'wte.bottomAsh':('wte','bottomAshT'),'wte.apcResidue':('wte','apcResidueT'),'pyrolysis.char':('pyrolysis','charT'),'pyrolysis.organicCondensate':('pyrolysis','organicCondensateT'),'pyrolysis.noncondensableGas':('pyrolysis','noncondensableGasT'),'pyrolysis.aqueous':('pyrolysis','aqueousT'),'gasification.solidResidue':('gasification','solidResidueT'),'gasification.tar':('gasification','tarT'),'gasification.aqueous':('gasification','aqueousT'),'gasification.rawGas':('gasification','rawGasT')}
    rows=r['annual'];total=r['totals'];peak=r['peakCapacityUseTDay']
    for i,a in enumerate(rows):
        m=3650;stored=91250*1.01**i-240*.35*365;raw=stored-5*m;need(a['year']==2030+i and a['days']==365,'Portfolio annual basis')
        for k,v in dict(baselineResidualT=stored,processedT=5*m,rawResidualT=raw).items():near(a[k],v,'Portfolio independent '+k)
        near(a['materialRemainingT']['Food'],91250*1.01**i*.35-5*m,'Portfolio independent Food inventory');near(fsum(a['materialRemainingT'].values()),raw,'Portfolio independent remainder')
        need(set(a['routes'])==set(old),'Portfolio annual routes')
        for tech,x in a['routes'].items():
            near(x['processedT'],m,'Portfolio route mass');near(x['requestedT'],91250*1.01**i*.35*.2,'Portfolio share');near(x['capacityBypassT'],x['requestedT']-m,'Portfolio bypass')
        mass={'rawResidual':raw};external=0.;other=0.
        for k,(tech,key) in groups.items():mass[k]=old[tech]['result']['annual'][i][key]*scale[tech]
        for tech,record in old.items():
            z=record['result']['annual'][i]
            external+=scale[tech]*fsum(z[k] for k in (('addedWaterT',) if tech in ('compost','ad') else ('airT','reagentT') if tech=='wte' else ('agentT',)))
            other+=scale[tech]*fsum(z[k] for k in (('apparentDryLossT','apparentWaterRemovalT') if tech=='compost' else ('methaneT','carbonDioxideT','ammoniaSideT','sulfideSideT') if tech=='ad' else ('stackGasT','stackDustT') if tech=='wte' else ()))
        near(a['externalInputsT'],external,'Portfolio independent external mass');near(a['boundaryOtherT'],other,'Portfolio independent boundary mass');need(set(a['outlets'])==set(mass),'Portfolio outlet inventory')
        for k,v in mass.items():
            f,d=expected_fates[k];expected=dict(massT=v,treatmentT=v*f,disposalT=v*d,unresolvedT=v*(1-f-d))
            need(set(a['outlets'][k])==set(expected),'Portfolio outlet fields')
            for n,val in expected.items():near(a['outlets'][k][n],val,'Independent portfolio '+k+' '+n,1e-5)
        treatment=fsum(mass[k]*expected_fates[k][0] for k in mass);disposal=raw*.5;unresolved=fsum(mass.values())-treatment-disposal
        for k,v in dict(treatmentT=treatment,disposalT=disposal,unresolvedT=unresolved).items():near(a[k],v,'Portfolio independent '+k,1e-5)
        near(stored+external,treatment+disposal+unresolved+other,'Portfolio independent entire mass',1e-5)
        caps=dict(rawDisposal=disposal,solidTreatment=treatment,solidDisposal=0,liquidTreatment=0,gasTreatment=0);need(set(a['capacityUseT'])==set(caps),'Portfolio shared capacity fields')
        for k,v in caps.items():near(a['capacityUseT'][k],v,'Portfolio capacity use');need(v/365<=q['capacities'][k],'Portfolio capacity exceeded')
    for k,v in total.items():
        if k in ('outlets','routes'):continue
        near(v,fsum(a[k] for a in rows),'Portfolio total '+k,1e-5)
    for tech,v in total['routes'].items():near(v,3650*25,'Portfolio lifetime route')
    for k,values in total['outlets'].items():
        for n,v in values.items():near(v,fsum(a['outlets'][k][n] for a in rows),'Portfolio outlet total',1e-5)
    for k,v in peak.items():near(v,max(a['capacityUseT'][k]/a['days'] for a in rows),'Portfolio peak')
    return dict(status='PASS',scope='ISSUED_JOINT_PORTFOLIO_VERIFICATION',studyBinding=parent['binding'],portfolioSha256=sha256(portfolio_raw).hexdigest(),processedT=total['processedT'],rawResidualT=total['rawResidualT'],treatmentT=total['treatmentT'],disposalT=total['disposalT'],unresolvedT=total['unresolvedT'],routes=len(total['routes']),scientificAcceptance='NOT_ASSERTED',projectWritten=False,baselineChanged=False)
