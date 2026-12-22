"""Reconcile coverage, payment dates, invoices and candidate rankings independently."""
import argparse
from copy import deepcopy
from fractions import Fraction as F
from pathlib import Path

from investment_audit import PRESET, check, verify
from outlet_needs_audit import OFFER, FREIGHT, REVIEW
from quote_ranges_audit import RANGES, invoices
from reservation_audit import OFFER_FEE, bad_offers
from bounds import encode, need
from city_desk import CityDesk, adapter, pack, snapshot

TERM = dict(start='2033', end='2038', annual='6000.00', upfront='42000.00',
            date='2031-03-01', source='Örnek dönem teklifi')


def invalid_terms(request, other):
    base = {k: v for k, v in request.items() if k != 'term'}
    yield base
    for invalid in bad_offers(dict(base, op='outlet-reservation'), other):
        yield dict(invalid, op='outlet-term', term=TERM) if 'op' in invalid else dict(invalid, term=TERM)
    for value in (None, [], 0, {}, 'term', dict(TERM, winners=[]), dict(TERM, payment='today')):
        yield dict(request, term=value)
    for key in TERM:
        yield dict(request, term={k:v for k,v in TERM.items() if k != key})
        for value in (None, True, 0, [], {}, '', ' '):
            yield dict(request, term=dict(TERM, **{key:value}))
    for key in ('start','end'):
        for value in ('2030','2041','2031.0','2e3','02031','2031\n','２０３４'):
            yield dict(request, term=dict(TERM, **{key:value}))
    for key in ('annual','upfront'):
        for value in ('1e4','-0','00.01','0.001','10,0',' 5','0\n','NaN','1000000000000.01'):
            yield dict(request, term=dict(TERM, **{key:value}))
    for change in (dict(start='2039'), dict(annual='1000000000.01'), dict(date='2031-02-29'),
                   dict(date='20310228'), dict(source='a\tb'), dict(source='x'*101)):
        yield dict(request, term=dict(TERM, **change))


def verify_term(doc, q, control):
    need(doc['schema']=='oe-outlet-term/1' and doc['timing']=='REAL_EUR_UPFRONT_T0_OR_YEAR_END'
         and doc['projectWritten'] is False and doc['externalAcceptance']=='NOT_ASSERTED'
         and doc['inputs']=={k:v for k,v in q.items() if k not in ('op','term')}
         and doc['term']==q['term'],'Term scope')
    contract = q['term']
    start, end = int(contract['start']), int(contract['end'])
    first, last = control['firstYear'], control['endYear']
    rate = F(q['settings']['rate'])/100
    a, b = start-first, end-first+1
    length = last-first+1
    def annuity(n):
        return (1-(1+rate)**-n)/rate if rate else F(n)
    covered = annuity(b)-annuity(a)
    annual, advance = F(contract['annual']), F(contract['upfront'])
    full = F(q['offer']['annual'])
    old, high = F(q['outlet']['capacity']), F(q['review']['capacity'])
    check(doc, firstYear=first, endYear=last, extra=high-old,
          annualEquivalent=advance/covered, upfrontEquivalent=annual*covered)
    fees = dict(current=F(0),full=full*annuity(length),annual=annual*covered,upfront=advance)
    check(doc['fees'], **fees)
    need(len(doc['years'])==length, 'Year count')
    limits = []
    for i, y in enumerate(doc['years']):
        active = a <= i < b
        discount = (1+rate)**(-i-1)
        limits.append(high if active else old)
        need(y['covered'] is active and F(y['capacity'])==limits[-1], 'Outside term limit')
        check(y, year=first+i, factor=discount, fullPV=full*discount, annualPV=annual*discount if active else 0)

    # Control removes only the selected receiver bound. Rebuild the variable
    # invoice from annual quantities, applying each physical limit separately.
    cash, volume = invoices(control, dict(q,outlet=dict(q['outlet'],capacity='1000000000')))
    stream = q['outlet']['stream']
    primary = F(q['settings'][stream+'Limit'])
    options = {k:[] for k in fees}
    freight = q['freight']
    tariffs = [('split', F(freight['gate'])+F(freight['rate'])*F(freight['km'])),
               ('delivered', F(q['outlet']['price']))]
    for plan, actual in zip(control['plans'],doc['plans'],strict=True):
        s = plan['share']
        demand = [max(0,F(str(y[stream]))-primary) for y in plan['years']]
        gaps = [max(0,v-cap) for v,cap in zip(demand,limits,strict=True)]
        first_gap = next((first+i for i,v in enumerate(gaps) if v),None)
        need(s==actual['share'] and actual['firstGap']==first_gap and actual['gaps']==list(map(float,gaps))
             and actual['feasible'] is (s in cash and not any(gaps))
             and sorted(actual['blocked'])==sorted(v['code'] for v in plan['violations']), 'Plan coverage')
        if s not in cash:
            continue
        for k, fits in [('current',max(demand)<=old),('full',max(demand)<=high),
                        ('annual',not any(gaps)),('upfront',not any(gaps))]:
            if fits:
                for name, price in tariffs:
                    options[k].append((s,name,[v+volume[s]*price for v in cash[s]]))
    for i, mode in enumerate(('base','stress')):
        result = doc['markets'][mode]
        prices = {}
        for k, rows in options.items():
            row = result['options'][k]
            if not rows:
                need(row is None, 'Cost for excluded plan')
                continue
            gross, share, tariff = min((v[i],s,t) for s,t,v in rows)
            prices[k] = gross+fees[k]
            need((row['share'],row['tariff'])==(share,tariff),'Wrong plan')
            check(row,cost=gross,fee=fees[k],total=prices[k])
            if 'current' in prices:
                check(row,saving=prices['current']-prices[k])
            else:
                need(row['saving'] is None,'Invented savings')
        winners = [k for k,v in prices.items() if all(v<=x for x in prices.values())]
        ref = min((k for k in ('current','full') if k in prices),key=prices.get,default=None)
        need(winners==result['winners'] and ref==result['reference'],'Ranking')
        for key, factor in [('annual',covered),('upfront',F(1))]:
            limit = result[key+'Limit']
            if key not in prices or prices[key]-fees[key]>prices[ref]:
                need(limit is None,'Break-even for excluded option')
            else:
                room = prices[ref]-prices[key]+fees[key]
                need(F(limit)*factor <= room < (F(limit)+F(1,100))*factor,'Unsafe cent limit')


def audit():
    desk = CityDesk()
    def approve(preview):
        view = desk.commit(dict(op='commit',ticket=preview['ticket'],confirm=True))['view']
        key = dict(id=view['doc']['id'],revision=view['doc']['revision'])
        context = desk.request(dict(op='split-context',**key),None)
        return dict(key,basis=context['basis'],recovery=context['recovery'])
    project = approve(desk.request(dict(op='plant-example'),None))
    growing = deepcopy(snapshot(desk.books[project['id']]['current']))
    growing['doc']['id'] = 'term-growth'
    growing['doc']['parameters']['basePopulation']['value'] = 50000
    growing['doc']['parameters']['annualPopulationGrowth']['value'] = .02
    growing['tail']['end'] = '2036'
    other = approve(desk.stage(adapter(op='review',**growing)))
    def books():
        return {key:pack(book) for key,book in desk.books.items()}
    original = books()
    checks, controls = [], {}
    request = dict(op='outlet-term',**project,focus=25,settings=dict(PRESET,cakeLimit='400'),
                   outlet=OFFER,freight=FREIGHT,ranges=RANGES,review=REVIEW,offer=OFFER_FEE,term=TERM)

    def test(name,start=2033,end=2038,annual='6000.00',upfront='42000.00',full='6500.00',
             primary='400',stream='cake',capacity='50',proposed='71.878827',growth=False,
             freight=FREIGHT,focus=25,**edits):
        settings = dict(PRESET,**edits)
        settings[stream+'Limit'] = primary
        q = dict(request,**(other if growth else project),focus=focus,settings=settings,
                 outlet=dict(OFFER,stream=stream,capacity=capacity),freight=freight,
                 review=dict(REVIEW,capacity=proposed),offer=dict(OFFER_FEE,annual=full),
                 term=dict(TERM,start=str(start),end=str(end),annual=annual,upfront=upfront))
        source = dict(op='investment',id=q['id'],revision=q['revision'],basis=q['basis'],
                      settings=dict(settings,**{stream+'Limit':'1000000000'}))
        key = encode(source)
        if key not in controls:
            control = desk.request(source,None)
            verify(control,source['settings'],growth)
            controls[key] = control
        result = desk.request(deepcopy(q),None)
        verify_term(result,q,controls[key])
        need(not desk.pending and books()==original,'Changed project')
        checks.append(name)
        return result

    gap = test('both-uncovered-tails')
    need(gap['plans'][1]['firstGap']==2031 and gap['markets']['base']['winners']==['full'],'Missed early gap')
    all_years = test('upfront-wins',2031,2040)
    need(all_years['markets']['base']['winners']==['upfront'] and
         all_years['markets']['stress']['winners']==['current'],'Market reversal')
    test('annual-wins',2031,2040,upfront='50000')
    test('only-first',2031,2031)
    test('only-final',2040,2040)
    test('late-start',2032,2040)
    tail = test('early-end',2031,2039)
    need(tail['plans'][1]['firstGap']==2040,'Missed expiry')
    test('free-window',annual='0',upfront='0')
    test('all-tied',annual='0',upfront='0',full='0',primary='2000')
    test('zero-discount',2031,2040,rate='0',upfront='60000')
    test('deferred-zero-rate',rate='0')
    test('single-year',2031,2031,horizon='1')
    test('maximum-fees',annual='1000000000',upfront='1000000000000')
    test('equal-annual',2031,2040,annual='6500.00',upfront='51000')
    test('equal-tariffs',2031,2040,freight=dict(FREIGHT,gate='15',rate='0'))
    test('price-reversal',2031,2040,freight=dict(FREIGHT,gate='25'))
    test('lower-than-peak',2031,2040,proposed='71.878826')
    test('capital-block',budget='124999.999999')
    test('other-stream-block',liquidLimit='100')
    test('liquid',2031,2040,stream='liquid',primary='550',proposed='56')
    test('multiple-shares',2031,2040,proposed='1600',budget='1000000',focus=100)
    test('growing',2034,2036,growth=True,primary='300',proposed='88')
    window = test('growing-window-wins',2034,2036,growth=True,primary='300',capacity='66',
                  proposed='88',annual='3500',power='0.60')
    need(window['plans'][1]['feasible'] and window['markets']['base']['winners']==['annual'],
         'Deferred window should cover peak loads')
    test('post-closure',2037,2040,growth=True,capacity='0',stream='liquid',primary='450',proposed='48')
    test('no-feasible',proposed='2000',horizon='20')
    test('steep-rate',rate='100')
    for k in ['annual','upfront']:
        row = all_years['markets']['base']
        for change in [0,1]:
            cents = int(F(row[k+'Limit'])*100)+change
            params = dict(annual='50000',upfront='1000000')
            params[k] = f'{cents//100}.{cents%100:02d}'
            trial = test(k+'-cent-'+str(change),2031,2040,**params)
            need((k in trial['markets']['base']['winners'])==(change==0),'Cent crossing')
    refusals = list(invalid_terms(request,other))
    for i,bad in enumerate(refusals):
        try:
            desk.request(deepcopy(bad),None)
        except ValueError:
            need(books()==original and not desk.pending,'Refusal changed city')
        else:
            raise ValueError('Invalid term accepted '+str(i))
    return dict(schemaVersion=1,status='PASS',scope='TERM_AUDIT',checks=checks,cases=len(checks),
                refused=len(refusals),example={k:v for k,v in gap.items() if k!='inputs'},
                projectWritten=False,externalAcceptance='NOT_ASSERTED')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,required=True)
    result = audit()
    with parser.parse_args().out.open('xb') as file:
        file.write(encode(result)+b'\n')
    print('TERM PASS',result['cases'],result['refused'])
