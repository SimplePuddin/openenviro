"""Rebuild every feasible arrangement, then compare both invoices with every rival."""
import argparse
from copy import deepcopy
from fractions import Fraction as F
from pathlib import Path

from investment_audit import PRESET, check, verify
from outlet_needs_audit import OFFER, FREIGHT, REVIEW
from quote_ranges_audit import RANGES, invoices
from reservation_audit import OFFER_FEE
from term_audit import TERM, invalid_terms
from bounds import encode, need
from city_desk import CityDesk, adapter, pack, snapshot
from reservation_regret import _compare


def reconcile(doc, q, control):
    term, outlet = q['term'], q['outlet']
    first, last = control['firstYear'], control['endYear']
    length = int(term['end'])-int(term['start'])+1
    need(doc['inputs']=={k:v for k,v in q.items() if k not in ('op','term')}
         and doc['term']==term and doc['schema']=='oe-outlet-regret/1'
         and doc['criterion']=='MINIMAX_REGRET_REAL_EUR' and doc['timing']=='REAL_EUR_UPFRONT_T0_OR_YEAR_END'
         and doc['projectWritten'] is False and doc['externalAcceptance']=='NOT_ASSERTED','Scope')
    old, high = F(outlet['capacity']), F(q['review']['capacity'])
    check(doc, firstYear=first, endYear=last, length=length, extra=high-old)
    # Price all possible starts separately, including expensive dates the UI groups out.
    rate = F(q['settings']['rate'])/100
    years = range(first,last+1)
    weights = {year:(1+rate)**(first-1-year) for year in years}
    primary = F(q['settings'][outlet['stream']+'Limit'])
    costs, tonnes = invoices(control,dict(q,outlet=dict(outlet,capacity='1000000000')))
    freight = q['freight']
    tariff = dict(delivered=F(outlet['price']), split=F(freight['gate'])+F(freight['km'])*F(freight['rate']))
    periods = [('current',None,(),F(0)), ('full',None,years,F(q['offer']['annual'])*sum(weights.values()))]
    for start in range(first,last-length+2):
        span = range(start,start+length)
        periods.extend([('annual',start,span,F(term['annual'])*sum(weights[y] for y in span)),
                        ('upfront',start,span,F(term['upfront']))])
    ledger = {}
    for kind, start, span, payment in periods:
        for plan in control['plans']:
            s = plan['share']
            if s not in costs or any(F(str(y[outlet['stream']]))>primary+(high if y['year'] in span else old)
                                     for y in plan['years']):
                continue
            for name, price in tariff.items():
                ledger[(kind,s,name,start)] = (costs[s][0]+tonnes[s]*price+payment,
                                               costs[s][1]+tonnes[s]*price+payment,payment)
    need(doc['evaluated']==len(ledger),'Missing feasible combination')
    def amount(got, expected):
        if expected is None:
            need(got is None,'Invented cost')
        else:
            check(dict(value=got),value=expected)
    for i,m in enumerate(('base','stress')):
        amount(doc['minima'][m],min((v[i] for v in ledger.values()),default=None))
    # The maximum pairwise disadvantage must equal regret against the best in each market.
    losses = {k:tuple(max(v[i]-other[i] for other in ledger.values()) for i in (0,1))
              for k,v in ledger.items()}
    worst = {k:max(x) for k,x in losses.items()}
    best = min(worst.values(),default=None)
    amount(doc['minimum'],best)
    groups = {}
    for current, label in [(True,'withoutReservation'), (False,'withReservation')]:
        groups[current] = min((v for k,v in worst.items() if (k[0]=='current')==current),default=None)
        amount(doc[label],groups[current])
    seen, winners = set(), set()
    previous = F(0)
    for row in doc['rows']:
        key = row['contract'],row['share'],row['tariff']
        need(key not in seen,'Duplicated plan')
        seen.add(key)
        keys = [k for k in ledger if k[:3]==key]
        need(keys and len(keys)==row['eligible'],'Availability')
        score = min(worst[k] for k in keys)
        tied = [k for k in keys if worst[k]==score]
        need(previous<=score and row['starts']==[k[-1] for k in tied if k[-1] is not None], 'Starts or sorting')
        previous = score
        if score==best:
            winners.update(tied)
        need(row['winner'] is (score==best) and row['groupBest'] is (score==groups[key[0]=='current']),'Wrong tie')
        for k in tied:
            base, stress, fee = ledger[k]
            a,b = losses[k]
            check(row,fee=fee,worst=score)
            check(row['cost'],base=base,stress=stress)
            check(row['regret'],base=a,stress=b)
            need(row['binding']==[m for m,v in zip(('base','stress'),(a,b)) if v==score],'Wrong worst case')
    need(seen=={k[:3] for k in ledger} and winners=={k for k,v in worst.items() if v==best},'Missing plans')


def controlled(checks):
    """Artificial invoice pairs exercise decisions that need no city fixture."""
    def invoice(a,b):
        return (dict(base=F(a),stress=F(b)),F(0))
    def compare(name, current, expanded, charge):
        result = _compare(current,expanded,dict(split=1,delivered=1),F(charge),[],[])
        checks.append(name)
        return result
    options = {0:invoice(0,100),25:invoice(40,60),50:invoice(50,50)}
    case = compare('compromise-neither-market-winner',options,options,5)
    need(case['minimum']==40 and [p['share'] for p in case['rows'] if p['winner']]==[25,25], 'Wrong compromise')
    case = compare('only-purchase',{},options,3)
    need(case['withoutReservation'] is None and case['withReservation']==40,'Invented comparator')
    options = {0:invoice(-100,-50),50:invoice(-75,-75)}
    case = compare('negative-cost-and-four-way-tie',options,options,2)
    need(case['minimum']==25 and sum(p['winner'] for p in case['rows'])==4,'Negative costs')
    options = {0:invoice(10**10,10**10),25:invoice(F(10**10)+F(1,10**10),F(10**10)+F(1,10**10))}
    case = compare('identical-display-distinct-regret',options,options,1)
    need({p['share'] for p in case['rows'] if p['winner']}=={0},'Rounded tie')


def audit():
    desk = CityDesk()
    def approve(preview):
        view = desk.commit(dict(op='commit',ticket=preview['ticket'],confirm=True))['view']
        key = dict(id=view['doc']['id'],revision=view['doc']['revision'])
        context = desk.request(dict(op='split-context',**key),None)
        return dict(key,basis=context['basis'],recovery=context['recovery'])
    project = approve(desk.request(dict(op='plant-example'),None))
    growing = deepcopy(snapshot(desk.books[project['id']]['current']))
    growing['doc']['id'] = 'regret-growth'
    growing['doc']['parameters']['basePopulation']['value'] = 50000
    growing['doc']['parameters']['annualPopulationGrowth']['value'] = .02
    growing['tail']['end'] = '2036'
    other = approve(desk.stage(adapter(op='review',**growing)))
    def books():
        return {key:pack(book) for key,book in desk.books.items()}
    original = books()
    checks, controls = [], {}
    request = dict(op='outlet-regret',**project,focus=25,settings=dict(PRESET,cakeLimit='400'),
                   outlet=OFFER,freight=FREIGHT,ranges=RANGES,review=REVIEW,offer=OFFER_FEE,term=TERM)

    def test(name,start=2033,end=2038,annual='6000.00',upfront='42000.00',primary='400',stream='cake',
             capacity='50',proposed='71.878827',growth=False,freight=FREIGHT,**edits):
        settings = dict(PRESET,**edits)
        settings[stream+'Limit'] = primary
        q = dict(request,**(other if growth else project),settings=settings,
                 outlet=dict(OFFER,stream=stream,capacity=capacity),freight=freight,
                 review=dict(REVIEW,capacity=proposed),
                 term=dict(TERM,start=str(start),end=str(end),annual=annual,upfront=upfront))
        source = dict(op='investment',id=q['id'],revision=q['revision'],basis=q['basis'],
                      settings=dict(settings,**{stream+'Limit':'1000000000'}))
        key = encode(source)
        if key not in controls:
            control = desk.request(source,None)
            verify(control,source['settings'],growth)
            controls[key] = control
        result = desk.request(deepcopy(q),None)
        reconcile(result,q,controls[key])
        need(not desk.pending and books()==original,'Changed project')
        checks.append(name)
        return result

    example = test('current-and-two-tariffs')
    need([p['contract'] for p in example['rows'] if p['winner']]==['current','current'],'No-purchase ties')
    same = test('anchor-invariance',2031,2036)
    need(same['rows']==example['rows'],'Duration changed')
    whole = test('ten-year-contract',2031,2040)
    test('single-year-window',2040,2040)
    test('single-year-study',2031,2031,horizon='1')
    test('zero-rate-equal-fees',rate='0',upfront='36000')
    test('one-cent-higher',rate='0',upfront='36000.01')
    test('one-cent-lower',rate='0',upfront='35999.99')
    free = test('free-starts',annual='0',upfront='0',primary='2000',stress='0')
    need(any(len(p['starts'])==5 for p in free['rows'] if p['winner']),'Omitted free starts')
    test('stress-off',2031,2040,stress='0')
    test('complete-export-cut',2031,2040,stress='100')
    test('sub-cent-ranking',annual='0.01',rate='0.000001')
    test('maximum-fees',annual='1000000000',upfront='1000000000000')
    test('below-peak',2031,2040,proposed='71.878826')
    test('budget-block',budget='124999.999999')
    test('other-stream',liquidLimit='100')
    test('liquid',stream='liquid',primary='550',proposed='56')
    test('multiple-shares',2031,2040,proposed='1600',budget='1000000')
    test('equal-unit-prices',2031,2040,freight=dict(FREIGHT,gate='15',rate='0'))
    test('delivered',2031,2040,freight=dict(FREIGHT,gate='25'))
    growth = test('growth-and-closure',2034,2036,growth=True,primary='300',capacity='66',
                  proposed='88',annual='3500',power='0.60')
    test('partly-idle',2032,2036,growth=True,primary='300',capacity='66',proposed='88',power='0.60')
    test('after-closure',2037,2040,growth=True,capacity='0',stream='liquid',primary='450',proposed='48')
    none = test('infeasible',proposed='2000',horizon='20')
    need(not none['rows'] and none['minimum'] is None and none['withoutReservation'] is None,'False plan')
    controlled(checks)
    refused = [dict(q,op='outlet-regret') if 'op' in q else q for q in invalid_terms(request,other)]
    refused += [dict(request, **{key:value}) for key,value in [
        ('length',1),('windows',[]),('winners',[]),('minima',{}),('rows',[]),('probability',0.5),('minimum',0)]]
    for i,bad in enumerate(refused):
        try:
            desk.request(deepcopy(bad),None)
        except ValueError:
            need(books()==original and not desk.pending,'Refusal changed city')
        else:
            raise ValueError('Invalid regret request accepted '+str(i))
    return dict(schemaVersion=1,status='PASS',scope='REGRET_AUDIT',checks=checks,cases=len(checks),
                refused=len(refused),example={k:v for k,v in example.items() if k!='inputs'},
                growth=[p for p in growth['rows'] if p['winner']],whole=whole['minimum'],
                projectWritten=False,externalAcceptance='NOT_ASSERTED')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,required=True)
    result = audit()
    with parser.parse_args().out.open('xb') as file:
        file.write(encode(result)+b'\n')
    print('REGRET PASS',result['cases'],result['refused'])
