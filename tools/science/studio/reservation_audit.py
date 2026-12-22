"""Independent annual invoice, ranking and year-end payment reconciliation."""
import argparse
from copy import deepcopy
from fractions import Fraction as F
from pathlib import Path

from investment_audit import PRESET, check, verify
from outlet_needs_audit import OFFER, FREIGHT, REVIEW, malformed
from quote_ranges_audit import RANGES, invoices
from bounds import encode, need
from city_desk import CityDesk, adapter, pack, snapshot

OFFER_FEE = dict(source='Örnek sözleşme', date='2031-02-28', annual='6500.00')


def bad_offers(request, other):
    base = {k: v for k, v in request.items() if k != 'offer'}
    yield base
    for invalid in malformed(dict(base, op='outlet-needs'), other):
        yield dict(invalid, offer=OFFER_FEE) if 'op' not in invalid else dict(invalid, op='outlet-reservation', offer=OFFER_FEE)
    for review in (None, dict(REVIEW, capacity='50'), dict(REVIEW, capacity='49.99')):
        yield dict(request, review=review)
    for value in (None, [], 0, True, '6500', {}, dict(OFFER_FEE, total=42)):
        yield dict(request, offer=value)
    for k in OFFER_FEE:
        yield dict(request, offer={key:v for key,v in OFFER_FEE.items() if key != k})
        for v in (None, True, 0, [], '', ' '):
            yield dict(request, offer=dict(OFFER_FEE, **{k:v}))
    for date in ('2031-02-29','2020-00-01','2024-04-31','0000-01-01','2024-2-9','20240123','2025-W01-2'):
        yield dict(request, offer=dict(OFFER_FEE, date=date))
    for fee in ('001', '1.000', '-0', '+1', '-1', '1,00', '1e3', '1 000', '1\n', 'NaN', 'Infinity',
                '10.', '１００', '1000000000.01'):
        yield dict(request, offer=dict(OFFER_FEE, annual=fee))
    for source in ('x'*101, ' a', 'x\r', 'a\tb', 'x\u200by'):
        yield dict(request, offer=dict(OFFER_FEE, source=source))


def verify_report(doc, q, control):
    need(doc['schema']=='oe-outlet-reservation/1' and doc['projectWritten'] is False and
         doc['externalAcceptance']=='NOT_ASSERTED' and doc['terms']=='REAL_EUR_EACH_YEAR_END'
         and doc['inputs']=={k:v for k,v in q.items() if k not in ('op','offer')}
         and doc['offer']==q['offer'], 'Request or scope drift')
    horizon = int(q['settings']['horizon'])
    need(doc['firstYear']==control['firstYear'] and doc['endYear']==control['endYear']
         and len(doc['years'])==horizon, 'Term differs')
    fee = F(q['offer']['annual'])
    r = F(q['settings']['rate'])/100
    pv = (1-(1+r)**(-horizon))/r if r else F(horizon)
    check(doc, factor=pv, present=fee*pv, extra=F(q['review']['capacity'])-F(q['outlet']['capacity']))
    for t, y in enumerate(doc['years'], 1):
        check(y, year=doc['firstYear']+t-1, factor=(1+r)**(-t), present=fee/(1+r)**t)
    prices = {'delivered':F(q['outlet']['price']),
              'split':F(q['freight']['gate']) + F(q['freight']['km'])*F(q['freight']['rate'])}
    # Control removes only the audited receiver limit. Rebuild both streams'
    # invoices directly from annual flows for every eligible plan.
    sets = [invoices(control, dict(q, outlet=dict(q['outlet'], capacity=cap)))
            for cap in [q['outlet']['capacity'], q['review']['capacity']]]
    for index, market in enumerate(('base','stress')):
        for key in ('best','delivered','split'):
            row = doc['markets'][market][key]
            gross = []
            for which, (costs, wet) in zip(('current','proposed'),sets):
                candidates = [(pair[index]+wet[s]*price, s, tariff) for s,pair in costs.items()
                              for tariff,price in prices.items() if key in ('best',tariff)]
                chosen = row[which]
                if not candidates:
                    need(chosen is None, 'Ranked infeasible option')
                    gross.append(None)
                    continue
                cost, share, tariff = sorted(candidates)[0]
                need(chosen['share']==share and chosen['tariff']==tariff, 'Alternative identity')
                check(chosen, cost=cost)
                gross.append(cost)
            old, new = gross
            if new is not None:
                check(row, includingFee=new+fee*pv)
            else:
                need(row['includingFee'] is None,'Priced excluded option')
            if old is None:
                need(row['decision']==('unavailable' if new is None else 'no-comparator')
                     and all(row[k] is None for k in ('saving','ceiling','breakEven')), 'Invented benchmark')
                continue
            saving = old-(new+fee*pv)
            check(row, saving=saving, breakEven=(old-new)/pv)
            floor = F(row['ceiling'])
            need(new+floor*pv <= old < new+(floor+F(1,100))*pv, 'Unsafe cent boundary')
            need(row['decision']==('tie' if not saving else 'reserve' if saving>0 else 'keep'), 'Decision')


def audit():
    desk = CityDesk()
    def approve(preview):
        view = desk.commit(dict(op='commit',ticket=preview['ticket'],confirm=True))['view']
        key = dict(id=view['doc']['id'],revision=view['doc']['revision'])
        context = desk.request(dict(op='split-context',**key),None)
        return dict(key,basis=context['basis'],recovery=context['recovery'])
    project = approve(desk.request(dict(op='plant-example'),None))
    growing = deepcopy(snapshot(desk.books[project['id']]['current']))
    growing['doc']['id'] = 'reservation-growth'
    growing['doc']['parameters']['basePopulation']['value'] = 50000
    growing['doc']['parameters']['annualPopulationGrowth']['value'] = .02
    growing['tail']['end'] = '2036'
    other = approve(desk.stage(adapter(op='review',**growing)))
    def books():
        return {key:pack(book) for key,book in desk.books.items()}
    original = books()
    checks, controls = [], {}
    request = dict(op='outlet-reservation',**project,focus=25,settings=dict(PRESET,cakeLimit='400'),
                   outlet=OFFER,freight=FREIGHT,ranges=RANGES,review=REVIEW,offer=OFFER_FEE)

    def test(name, fee='6500.00', proposed='71.878827', primary='400', stream='cake',
             capacity='50', growth=False, freight=FREIGHT, date='2031-02-28', **edits):
        settings = dict(PRESET,**edits)
        settings[stream+'Limit'] = primary
        ref = other if growth else project
        q = dict(request, **ref, settings=settings, outlet=dict(OFFER,capacity=capacity,stream=stream),
                 freight=freight, review=dict(REVIEW,capacity=proposed), offer=dict(OFFER_FEE,annual=fee,date=date))
        source = dict(op='investment',id=q['id'],revision=q['revision'],basis=q['basis'],
                      settings=dict(settings,**{stream+'Limit':'1000000000'}))
        k = encode(source)
        if k not in controls:
            control = desk.request(source,None)
            verify(control,source['settings'],growth)
            controls[k] = control
        result = desk.request(deepcopy(q),None)
        verify_report(result,q,controls[k])
        need(not desk.pending and books()==original,'Changed project')
        checks.append(name)
        return result

    example = test('dated-offer')
    need(example['markets']['base']['best']['decision']=='reserve' and
         example['markets']['base']['delivered']['decision']=='keep' and
         example['markets']['stress']['best']['decision']=='keep', 'Tariff or market reversal')
    for fee, choice in [('6625.59','reserve'),('6625.60','keep')]:
        doc = test('cent-'+choice,fee)
        need(doc['markets']['base']['best']['decision']==choice,'Cent boundary')
    test('zero-payment','0')
    test('zero-discount',rate='0')
    test('one-year',horizon='1')
    test('maximum-fee','1000000000')
    test('leap-day',date='2024-02-29')
    test('unserved',proposed='71.878826')
    test('idle-tie','0',primary='2000')
    test('idle-paid',primary='2000')
    test('budget',budget='124999.999999')
    test('other-outlet',proposed='600',liquidLimit='100')
    test('liquid',proposed='56',stream='liquid',primary='550')
    test('multi-plan',proposed='1600',budget='1000000')
    test('growing',proposed='88',primary='300',growth=True)
    test('idle-after-closure',proposed='48',capacity='0',stream='liquid',primary='450',growth=True)
    test('tied-tariffs',freight=dict(FREIGHT,gate='15',rate='0'))
    test('delivered-cheaper',freight=dict(FREIGHT,gate='25'))
    test('no-feasible',proposed='2000',horizon='20')
    invalid = list(bad_offers(request,other))
    for i,bad in enumerate(invalid):
        try:
            desk.request(deepcopy(bad),None)
        except ValueError:
            need(books()==original and not desk.pending,'Rejected request changed city')
        else:
            raise ValueError('Accepted malformed offer '+str(i))
    return dict(schemaVersion=1,status='PASS',scope='RESERVATION_AUDIT',checks=checks,cases=len(checks),
                refused=len(invalid),example={k:v for k,v in example.items() if k!='inputs'},
                projectWritten=False,externalAcceptance='NOT_ASSERTED')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,required=True)
    result = audit()
    with parser.parse_args().out.open('xb') as file:
        file.write(encode(result)+b'\n')
    print('RESERVATION PASS', result['cases'], result['refused'])
