"""Enumerate each year's physical limits and reprice every usable tariff independently."""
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


def reconcile(doc, q, control):
    t = q['term']
    first, last = control['firstYear'], control['endYear']
    size = int(t['end'])-int(t['start'])+1
    years = range(first, last+1)
    need(doc['inputs'] == {k:v for k,v in q.items() if k not in ('op','term')}
         and doc['term'] == t and doc['schema'] == 'oe-outlet-timing/1'
         and doc['timing'] == 'REAL_EUR_UPFRONT_T0_OR_YEAR_END'
         and doc['projectWritten'] is False and doc['externalAcceptance'] == 'NOT_ASSERTED', 'Timing scope')
    old, high = F(q['outlet']['capacity']), F(q['review']['capacity'])
    stream = q['outlet']['stream']
    primary = F(q['settings'][stream+'Limit'])
    check(doc, length=size, firstYear=first, endYear=last, extra=high-old, upfrontPV=F(t['upfront']))
    rate = F(q['settings']['rate'])/100
    weights = {y:(1+rate)**(first-y-1) for y in years}
    costs, volumes = invoices(control, dict(q, outlet=dict(q['outlet'], capacity='1000000000')))
    freight = q['freight']
    tariffs = dict(split=F(freight['gate'])+F(freight['km'])*F(freight['rate']), delivered=F(q['outlet']['price']))
    required = {p['share']:[max(0,F(str(y[stream]))-primary) for y in p['years']] for p in control['plans']}

    def winner(i, eligible):
        return min(((costs[s][i]+volumes[s]*price,s,name)
                    for s in eligible for name,price in tariffs.items()), default=None)

    starts = range(first, last-size+2)
    for i, mode in enumerate(('base','stress')):
        baseline = {}
        for name, limit in [('current',old),('full',high)]:
            best = winner(i, [s for s in costs if max(required[s]) <= limit])
            if best:
                baseline[name] = best[0]+(0 if name=='current' else F(q['offer']['annual'])*sum(weights.values()))
        ref = min(baseline, key=baseline.get, default=None)
        totals = dict(annual={}, upfront={})
        for start, window in zip(starts, doc['windows'], strict=True):
            active = range(start, start+size)
            annual = F(t['annual'])*sum(weights[y] for y in active)
            check(window, start=start, end=active[-1], annualPV=annual)
            eligible = []
            for plan, p in zip(control['plans'], window['plans'], strict=True):
                s = plan['share']
                gaps, unused, idle = [], 0, 0
                for year, demand in zip(years, required[s], strict=True):
                    limit = high if year in active else old
                    if demand > limit:
                        gaps.append((year,demand-limit))
                    if year in active:
                        unused += high-max(old,demand)
                        idle += demand <= old
                ok = not gaps and s in costs
                need(p['share']==s and p['feasible'] is ok and
                     sorted(v['code'] for v in p['blocked'])==sorted(v['code'] for v in plan['violations'])
                     and p['firstGap']==(gaps[0][0] if gaps else None),'Eligibility or gap')
                check(p, shortfall=gaps[0][1] if gaps else 0)
                if ok:
                    eligible.append(s)
                    check(p, unused=unused, idleYears=idle)
                else:
                    need(p['idleYears'] is None and p['unused'] is None,'Idle capacity for an excluded plan')
            actual = window['markets'][mode]
            if not eligible:
                need(actual is None, 'Infeasible timing ranked')
                continue
            variable, share, tariff = winner(i,eligible)
            need((actual['share'],actual['tariff'])==(share,tariff),'Tariff or share')
            check(actual,cost=variable)
            for k, fee in [('upfront',F(t['upfront'])),('annual',annual)]:
                total = variable+fee
                totals[k][start] = total
                check(actual[k],total=total,saving=baseline[ref]-total)
        ranking = doc['markets'][mode]
        low = min((v for group in totals.values() for v in group.values()), default=None)
        need(ranking['reference']==ref and ranking['winners']==[k for k,g in totals.items() if low in g.values()],
             'Reference or payment choice')
        for k, group in totals.items():
            need(ranking['starts'][k]==[y for y,cost in group.items() if all(cost<=v for v in group.values())],
                 'Missing tied start')
        for key, price in [('minimum',low), ('referenceCost',baseline.get(ref))]:
            if price is None:
                need(ranking[key] is None,'Invented cost')
            else:
                check(ranking,**{key:price})


def audit():
    desk = CityDesk()
    def approve(preview):
        view = desk.commit(dict(op='commit',ticket=preview['ticket'],confirm=True))['view']
        key = dict(id=view['doc']['id'],revision=view['doc']['revision'])
        context = desk.request(dict(op='split-context',**key),None)
        return dict(key,basis=context['basis'],recovery=context['recovery'])
    project = approve(desk.request(dict(op='plant-example'),None))
    growing = deepcopy(snapshot(desk.books[project['id']]['current']))
    growing['doc']['id'] = 'timing-growth'
    growing['doc']['parameters']['basePopulation']['value'] = 50000
    growing['doc']['parameters']['annualPopulationGrowth']['value'] = .02
    growing['tail']['end'] = '2036'
    other = approve(desk.stage(adapter(op='review',**growing)))
    def books():
        return {key:pack(book) for key,book in desk.books.items()}
    original = books()
    checks, controls = [], {}
    request = dict(op='outlet-timing',**project,focus=25,settings=dict(PRESET,cakeLimit='400'),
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

    example = test('six-paid-idle-years')
    need(example['markets']['base']['starts']==dict(annual=[2035],upfront=list(range(2031,2036))),'Clock')
    again = test('same-length',2031,2036)
    need(again['windows']==example['windows'],'Anchor moved the valuation clock')
    whole = test('one-full-window',2031,2040)
    need(whole['windows'][0]['markets']['base']['share']==25 and
         whole['windows'][0]['markets']['stress']['share']==0,'Market reversal')
    test('every-single-year',2040,2040)
    test('single-year-study',2031,2031,horizon='1')
    ties = test('tied-prices',rate='0',upfront='36000')
    need(ties['markets']['base']['winners']==['annual','upfront'],'Exact payment tie')
    test('one-cent-higher',rate='0',upfront='36000.01')
    test('one-cent-lower',rate='0',upfront='35999.99')
    test('free',annual='0',upfront='0')
    test('high-rate',rate='100')
    test('sub-cent-ranking',annual='0.01',rate='0.000001')
    test('maximum-fees',annual='1000000000',upfront='1000000000000')
    test('below-peak',2031,2040,proposed='71.878826')
    test('budget-block',budget='124999.999999')
    test('other-stream',liquidLimit='100')
    test('liquid',stream='liquid',primary='550',proposed='56')
    test('multiple-shares',2031,2040,proposed='1600',budget='1000000')
    test('tied-tariffs',2031,2040,freight=dict(FREIGHT,gate='15',rate='0'))
    test('delivered',2031,2040,freight=dict(FREIGHT,gate='25'))
    growing = test('growth-and-closure',2034,2036,growth=True,primary='300',capacity='66',
                   proposed='88',annual='3500',power='0.60')
    need(growing['markets']['base']['starts']['annual']==[2034],'Deferred coverage')
    test('partly-idle',2032,2036,growth=True,primary='300',capacity='66',proposed='88',power='0.60')
    test('after-closure',2037,2040,growth=True,capacity='0',stream='liquid',primary='450',proposed='48')
    none = test('infeasible',proposed='2000',horizon='20')
    need(none['markets']['base']['minimum'] is None,'False plan')
    refused = [dict(q,op='outlet-timing') if 'op' in q else q for q in invalid_terms(request,other)]
    refused += [dict(request, **{key:value}) for key,value in [('length',1),('windows',[]),('winners',[])]]
    for i,bad in enumerate(refused):
        try:
            desk.request(deepcopy(bad),None)
        except ValueError:
            need(books()==original and not desk.pending,'Refusal changed city')
        else:
            raise ValueError('Invalid timing accepted '+str(i))
    return dict(schemaVersion=1,status='PASS',scope='TIMING_AUDIT',checks=checks,cases=len(checks),
                refused=len(refused),example={k:v for k,v in example.items() if k!='inputs'},
                growth=growing['markets'],projectWritten=False,externalAcceptance='NOT_ASSERTED')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,required=True)
    result = audit()
    with parser.parse_args().out.open('xb') as file:
        file.write(encode(result)+b'\n')
    print('TIMING PASS',result['cases'],result['refused'])
