"""Independent teaching-city invoices for delivered and separately priced wet tonnes."""
import argparse
from copy import deepcopy
from fractions import Fraction as F
from math import isclose
from pathlib import Path

from investment_audit import PRESET, SHARES, check, outputs, replay, verify
from secondary_outlet_audit import OFFER, rank, verify_outlet
from bounds import encode, need
from city_desk import CityDesk, adapter, pack, snapshot


FREIGHT = dict(gate='9', km='30', rate='0.1', source='Teaching gate and loaded freight, 2031')
DELIVERED = dict(OFFER, capacity='100', price='15')


def precise(item, **expected):
    # A six-place rate times a six-place distance can change the price by 1e-12.
    # No absolute tolerance may hide that charge or price difference.
    for key, amount in expected.items():
        value = item[key]
        need(type(value) in (int, float) and isclose(value, amount, rel_tol=2e-11, abs_tol=0),
             'Wrong quote amount '+key)


def verify_quotes(result, q, reference, growth):
    freight, offer = q['freight'], q['outlet']
    need(result['schema'] == 'oe-outlet-quotes/1' and result['projectWritten'] is False
         and result['externalAcceptance'] == 'NOT_ASSERTED' and result['freight'] == freight,
         'Wrong quote scope or source')
    delivered = result['delivered']
    single = dict(q, op='secondary-outlet')
    del single['freight']
    verify_outlet(delivered, single, reference, growth)
    gate, km, rate = (F(freight[k]) for k in ('gate', 'km', 'rate'))
    inclusive = F(offer['price'])
    separate = gate + km*rate
    # Each exact rational is rounded once for the JSON boundary.
    for key, expected in (('splitRate', separate), ('unitDelta', separate-inclusive)):
        need(type(result[key]) in (int, float) and result[key] == float(expected), 'Rounded '+key)
    cheaper = 'tie' if inclusive == separate else 'split' if separate < inclusive else 'delivered'
    need(result['preferred'] == cheaper, 'Wrong unit price comparison')
    if rate and gate <= inclusive:
        need(result['crossing'] == 'finite', 'Missing nonnegative crossing')
        precise(result, breakEvenKm=(inclusive-gate)/rate)
    else:
        constant = 'always-equal' if cheaper == 'tie' else 'always-'+cheaper
        need(result['breakEvenKm'] is None and result['crossing'] == constant, 'Spurious crossing')

    terms = {k: F(v) for k, v in q['settings'].items()}
    control = {k: F(v) for k, v in reference['settings'].items()}
    stream = offer['stream']
    limit, capacity = terms[stream+'Limit'], F(offer['capacity'])
    need(len(result['years']) == terms['horizon'], 'Wrong number of annual invoices')
    prices = {}
    for share, plan, original in zip(SHARES, result['plans'], delivered['plans'], strict=True):
        need(type(plan['share']) is int and plan['share'] == share and
             plan['feasible'] is original['feasible'], 'Freight changed the physical screen')
        comparison = next(p for p in reference['plans'] if p['share'] == share)
        costs = replay(comparison, control, growth)
        distance, difference, replacement = F(0), F(0), F(0)
        for period in range(1, int(terms['horizon'])+1):
            wet = F(4500)
            if growth:
                wet = 18250*F('.18')*F('1.02')**period if period <= 6 else F(0)
            fed = min(wet*share/100, terms['capacity']*300)
            mass = outputs(fed, wet-fed, terms['aux'])[stream]
            sent = min(mass, limit+capacity) - min(mass, limit)
            load = sent*km
            invoice = sent*gate + load*rate
            change = invoice - sent*inclusive
            discount = (1+terms['rate']/100)**period
            distance += load
            difference += change/discount
            # Start with the unconstrained original digestate fee. Replace it once
            # on tonnes above the primary limit, independently of the delivered price.
            replacement += (invoice - sent*terms['digestate'])/discount
            if share == q['focus']:
                row = result['years'][period-1]
                need(type(row['year']) is int and row['year'] == 2030+period, 'Wrong invoice year')
                precise(row, tonneKm=load, gateCharge=sent*gate,
                        haulCharge=load*rate, splitCharge=invoice, delta=change, pvDelta=change/discount)
        precise(plan, tonneKm=distance, pvDelta=difference)
        if plan['feasible']:
            need(costs is not None, 'Ineligible control plan')
            prices[share] = {k: costs[k]+replacement for k in ('base', 'stress')}
        else:
            need(all(plan[k] is None for k in ('base', 'stress', 'regret')), 'Excluded plan priced')
    need(result['winners'] == rank(prices)
         and all(v is None or type(v) is int for v in result['winners'].values()), 'Freight ranking mismatch')
    for plan in result['plans']:
        if plan['feasible']:
            check(plan, **prices[plan['share']])


def audit():
    desk, references, checks = CityDesk(), {}, []

    def approve(staged):
        view = desk.commit(dict(op='commit', ticket=staged['ticket'], confirm=True))['view']
        ref = dict(id=view['doc']['id'], revision=view['doc']['revision'])
        context = desk.request(dict(op='split-context', **ref), None)
        return dict(ref, basis=context['basis'], recovery=context['recovery'])

    project = approve(desk.request(dict(op='plant-example'), None))
    growing = deepcopy(snapshot(desk.books[project['id']]['current']))
    growing['doc']['id'] = 'quote-growth'
    growing['doc']['parameters']['basePopulation']['value'] = 50000
    growing['doc']['parameters']['annualPopulationGrowth']['value'] = .02
    growing['tail']['end'] = '2036'
    other = approve(desk.stage(adapter(op='review', **growing)))

    def files():
        return {key: pack(book) for key, book in desk.books.items()}

    saved = files()

    def test(name, focus=25, stream='cake', limit='400', growth=False, capacity='100', price='15',
             gate='9', km='30', rate='0.1', discount='5', **settings):
        ref = other if growth else project
        offer = dict(DELIVERED, stream=stream, capacity=capacity, price=price)
        freight = dict(FREIGHT, gate=gate, km=km, rate=rate)
        terms = dict(PRESET, rate=discount, **settings)
        terms[stream+'Limit'] = limit
        q = dict(op='outlet-quotes', **ref, settings=terms, focus=focus, outlet=offer, freight=freight)
        control = dict(op='investment', id=ref['id'], revision=ref['revision'], basis=ref['basis'],
                       settings=dict(terms, **{stream+'Limit': '1000000000'}))
        key = encode(control)
        if key not in references:
            reference = desk.request(deepcopy(control), None)
            verify(reference, control['settings'], growth)
            references[key] = reference
        request = deepcopy(q)
        result = desk.request(request, None)
        need(request == q, 'Quote request changed')
        verify_quotes(result, q, references[key], growth)
        if not checks:
            legacy = dict(q, op='secondary-outlet')
            del legacy['freight']
            need(encode(result['delivered']) == encode(desk.request(legacy, None)), 'Delivered replay differs')
        need(files() == saved and not desk.pending, 'Quote changed the approved project')
        checks.append(name)
        return result

    first = test('cake-distance')
    test('liquid-distance', stream='liquid', limit='550', km='37.25', gate='8.125', rate='0.2325')
    test('crossing-tie', km='60')
    test('crossing-origin', km='0', gate='15')
    test('flat-equal', rate='0', gate='15')
    test('flat-delivered', rate='0', gate='16')
    test('flat-split', rate='0', gate='0')
    test('above-delivered', price='0', gate='1')
    test('micro-rate', km='0.000001', gate='15', rate='0.000001')
    high = test('expensive-reversal', km='1000', rate='0.2')
    need(high['delivered']['winners']['base'] == 25 and high['winners']['base'] == 0,
         'Expected a change in the lowest-cost share')
    test('zero-distance', km='0', rate='1000000')
    test('zero-discount', discount='0')
    test('idle-outlet', limit='2000')
    test('no-capacity', capacity='0')
    test('unserved', capacity='50')
    test('budget', budget='124999.999999')
    test('growing', growth=True, limit='300', capacity='65')
    empty = test('no-eligible', horizon='20', focus=75)
    need(all(v is None for v in empty['winners'].values()), 'Ranked an excluded plan')
    test('max-unit-rate', gate='0', km='100000', rate='10')

    request = dict(op='outlet-quotes', **project, settings=dict(PRESET, cakeLimit='400'),
                   focus=25, outlet=DELIVERED, freight=FREIGHT)
    invalid = []
    for key in FREIGHT:
        invalid.append(dict(request, freight={k:v for k,v in FREIGHT.items() if k != key}))
        for value in (None, False, '', '  ', 0):
            invalid.append(dict(request, freight=dict(FREIGHT, **{key:value})))
    for key in ('gate', 'km', 'rate'):
        for value in ('-1', '1e1', '0.0000001', 'NaN', 'Infinity', ' 3', '1,5', '01', '.1', '1.'):
            invalid.append(dict(request, freight=dict(FREIGHT, **{key:value})))
    for change in (dict(source='x'*101), dict(source='X\nY'), dict(source=' Offer'), dict(source='Offer '),
                   dict(km='100000.000001', rate='0'), dict(gate='1000000.000001', rate='0'),
                   dict(km='0', rate='1000000.000001'), dict(gate='1000000', km='0.000001', rate='0.000001'),
                   dict(price='12'), dict(splitRate='1')):
        invalid.append(dict(request, freight=dict(FREIGHT, **change)))
    for change in (dict(freight=None), dict(freight=[]), dict(outlet=None), dict(revision=True),
                   dict(revision=project['revision']+1), dict(basis=other['basis']), dict(recovery=other['recovery']),
                   dict(focus=False), dict(focus=20), dict(plans=[]), dict(delivered=first['delivered']),
                   dict(settings=dict(PRESET, rate='')), dict(outlet=dict(DELIVERED, price=''))):
        invalid.append(dict(request, **change))
    invalid.append({k:v for k,v in request.items() if k != 'freight'})
    for bad in invalid:
        try:
            desk.request(deepcopy(bad), None)
        except ValueError:
            need(files() == saved and not desk.pending, 'Rejected offer changed city')
        else:
            raise ValueError('Invalid freight request accepted')

    example = dict(share=25, price=15, gate=9, km=30, rate=.1, deliveredWinners=first['delivered']['winners'],
                   totalPvDelta=first['plans'][1]['pvDelta'], **first['years'][0],
                   **{k:first[k] for k in ('splitRate','unitDelta','preferred','crossing','breakEvenKm','winners')})
    return dict(schemaVersion=1, scope='OUTLET_QUOTES_SCREENING', status='PASS', cases=len(checks),
                checks=checks, refused=len(invalid), example=example, projectWritten=False, externalAcceptance='NOT_ASSERTED')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    result = audit()
    with args.out.open('xb') as out:
        out.write(encode(result)+b'\n')
    print('OUTLET QUOTES PASS', result['cases'], result['refused'])
