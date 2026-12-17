"""Independent acceptance arithmetic for the two actual finance downloads.

Use the previously checked size and material ledgers. No finance evaluation,
optimizer imports or browser-supplied expected numbers in the verification path.
"""
import csv
from hashlib import sha256
from io import StringIO
from math import fsum
from bounds import parse, need, near
from portfolio_evidence import open_parent
from portfolio_finance import restore

COLUMNS = ('year inletT processedT capitalEUR expansionEUR replacementEUR investmentEUR fixedEUR '
           'variableEUR maintenanceEUR originalFreightEUR originalReceivingEUR displacedEUR '
           'unsoldEUR bufferEUR deliveryEUR operatingEUR salesEUR gateEUR closureEUR salvageEUR '
           'endCashEUR netEUR nominalInvestmentEUR nominalEndCashEUR pvEUR').split()


def verify_finance(study, sizes, raw, csv_raw):
    parent,b = open_parent(study)
    fixed = parse(sizes,2*1024*1024)
    record = parse(raw,2*1024*1024)
    q = restore(raw,parent,b)
    market = dict.fromkeys(['ad.cake','compost.product','electricity','heat',
                           'pyrolysis.char','pyrolysis.organicCondensate'])
    market['gasification.rawGas'] = dict(buyer='Teaching buyer', quality='Declared feedstock',
        source='Teaching quote', price=200, annualLimit=1000, qualified=1, internal=0,
        deliveryEUR=0, bufferShare=0, bufferEUR=0, growth=0)
    life = {k:dict(lastYear=2054,maintenanceEUR=0,closureEUR=0,salvageEUR=0)
            for k in fixed['query']['planner']['routes']}
    need(q==dict(technology='portfolio-finance',design={**fixed['query'],'acknowledged':False},
                 source='Teaching case',kind='SYNTHETIC',priceYear=2030,currency='EUR',fxEUR=1,
                 fxSource='EUR',inflation=.02,gateEURt=0,life=life,markets=market,
                 stress={'price':.1,'demand':.5,'yield':.75},acknowledged=False),'Finance assumptions')
    reader = csv.DictReader(StringIO(csv_raw.decode('utf-8')))
    need(reader.fieldnames==['case','scenario','priceYear',*COLUMNS],'Finance CSV header')
    data = list(reader)
    need(len(data)==225, 'Annual CSV count')
    r = record['result']
    order = [3,0,1]
    need(r['ranking']==dict(base=[0,3,1],stress=order,noBuyer=order,gross=order)
         and r['scientificAcceptance']=='NOT_ASSERTED' and r['status']=='RANKED'
         and r['projectWritten'] is False and r['baselineChanged'] is False
         and r['scope']=='FIXED_SCHEDULE_PROJECT_FINANCE' and r['priceYear']==2030, 'Finance ranking')
    near(r['nominalRate'],.0608,'nominal'); near(r['realRate'],.04,'real')
    benchmark = fixed['result']['plan']['annual']
    ton = fsum(a['baselineResidualT']/1.04**(i+1) for i,a in enumerate(benchmark))
    pos = 0
    for i,(c,old) in enumerate(zip(r['cases'],fixed['result']['cases'],strict=True)):
        need(c['index']==i and c['alternatives']==old['alternatives'] and
             c['capacities']==old['capacityTDay'] and c['commissioned']==old['commissioned'],'Design identity')
        if i==2:
            need(c['status']=='INFEASIBLE' and c['scenarios']=={} and c['grossPV'] is None,'Excluded design')
            continue
        gross = old['metrics']['grossCost']
        near(c['grossPV'],gross,'Gross cost')
        need(c['status']=='EVALUATED' and set(c['scenarios'])=={'base','stress','noBuyer'},'Finance inventory')
        # 0.326 wet t raw gas per wet tonne feed. Outlet fee 2 plus 4 km at 0.14.
        amount = (3650 if i==0 else 1825)*.326
        for name,price,limit,quality in [('base',200,1000,1),('stress',20,500,.75),('noBuyer',200,0,1)]:
            z = c['scenarios'][name]
            m = z['metrics']
            sold = min(limit,amount*quality)
            expected = -gross+sold*(price+2.56)/1.04**25
            near(m['npvEUR'],expected,'Net value',1e-5)
            near(m['salesPV'],sold*price/1.04**25,'Product sales',1e-5)
            near(m['breakEvenEURt'],-expected/ton,'Intake fee')
            near(m['costPV'],gross-sold*2.56/1.04**25,'Cost after sale',1e-5)
            need(m['irr'] is None and m['irrStatus']=='NO_ROOT' and m['paybackYears'] is None
                 and m['discountedPaybackYears'] is None, 'No positive recovery')
            for j,(a,physical) in enumerate(zip(z['annual'],benchmark,strict=True)):
                row = data[pos]
                pos += 1
                need((row['case'],row['scenario'],row['priceYear'])==(str(i+1),name,'2030')
                     and None not in row and a['year']==2030+j, 'CSV row identity')
                for key in COLUMNS:
                    near(float(row[key]),a[key],key,1e-6)
                near(a['inletT'],physical['baselineResidualT'],'Inlet')
                last = int(j==24)
                capex = {0:500000,1:520000,3:460000}[i]*last
                gas = a['products']['gasification.rawGas']
                near(gas['output'],amount*last,'Gas amount')
                near(gas['sold'],sold*last,'Contract limit')
                near(gas['unsold'],(amount-sold)*last,'Remaining gas')
                near(gas['unsoldEUR'],(amount-sold)*last*2.56,'Remaining management')
                near(a['salesEUR'],sold*price*last,'Sale revenue')
                near(a['displacedEUR'],sold*last*2.56,'Displaced management')
                near(a['investmentEUR'],capex,'Start year')
                near(a['nominalInvestmentEUR'],capex*1.02**j,'Nominal investment')
                near(a['nominalEndCashEUR'],a['endCashEUR']*1.02**(j+1),'Nominal operations')
                near(a['pvEUR'],(a['endCashEUR']/1.04-capex)/1.04**j,'Annual value')
                if not last:
                    near(a['pvEUR'],-physical['discountedEUR'],'Unchanged earlier years')
            near(fsum(a['pvEUR'] for a in z['annual']),expected,'Annual reconciliation',1e-5)
    return dict(status='PASS', scope='ISSUED_FINANCE_VERIFICATION',studyBinding=parent['binding'],
                financeSha256=sha256(raw).hexdigest(),csvSha256=sha256(csv_raw).hexdigest(),
                csvRows=pos, grossIndex=3, netIndex=0, stressIndex=3, noBuyerIndex=3,
                npvEUR=-fixed['result']['cases'][0]['metrics']['grossCost']+202560/1.04**25,
                scientificAcceptance='NOT_ASSERTED',projectWritten=False,baselineChanged=False)
