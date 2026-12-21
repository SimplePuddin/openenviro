"""Exhaustive rational checks of wet-tonne invoices and exact winner intervals.

First replay the physical teaching case and its two charges independently.
Use the verified, issued annual quantities for exact market ties. This tests
numerical consistency, without claiming that a facility accepts these loads.
"""
import argparse
from copy import deepcopy
from fractions import Fraction as F
from itertools import combinations
from pathlib import Path

from investment_audit import PRESET, verify
from outlet_quotes_audit import DELIVERED, FREIGHT, verify_quotes
from secondary_outlet_audit import rank
from bounds import encode, need
from city_desk import CityDesk, adapter, pack, snapshot


RANGES = dict(priceMin='12.5', priceMax='120', kmMin='10', kmMax='1000', source='Örnek aralık · 2031')
MARKETS = ('base', 'stress', 'regret')


def invoices(reference, q):
    """Independently value all loads except the second receiver, then meter its tonnes."""
    terms = {k: F(v) for k, v in q['settings'].items()}
    stream = q['outlet']['stream']
    cap = F(q['outlet']['capacity'])
    fixed, volumes = {}, {}
    for plan in reference['plans']:
        share = plan['share']
        eligible = plan['feasible']
        base = stressed = F(str(plan['volume'])) * terms['capital']
        volume = F(0)
        for period, y in enumerate(plan['years'], 1):
            def amount(key):
                return F(str(y[key]))
            excess = max(0, amount(stream)-terms[stream+'Limit'])
            eligible &= excess <= cap
            routed = min(excess, cap)
            factor = (100/(100+terms['rate']))**period
            volume += routed * factor
            burden = (amount('cake')+amount('liquid')-routed)*terms['digestate']
            burden += amount('diverted')*terms['adCost'] + amount('compost')*terms['compostCost']
            burden += amount('common')*terms['disposal'] - amount('sold')*terms['sale']
            if plan['volume']:
                burden += terms['fixed']
            power = amount('netElectric')*terms['power']
            base += (burden-power)*factor
            stressed += (burden-power+max(0, power)*terms['stress']/100)*factor
        volumes[share] = volume
        if eligible:
            fixed[share] = (base, stressed)
    return fixed, volumes


def verify_axis(result, fixed, volume, lo, hi, fee, rate):
    """All pairs of loss lines bound every possible ordering, including regret.

    Enumerate the full arrangement for this five-plan oracle. At each point
    and between adjacent points, rank directly against every rival in both
    markets. Do not sample on a grid or use reported switches as boundaries.
    """
    values = {s: tuple((cost+volume[s]*fee, volume[s]*rate) for cost in pair)
              for s, pair in fixed.items()}
    lines = {line for pair in values.values() for line in pair}
    for left in values.values():
        for right in values.values():
            for (a, b), (c, d) in zip(left, right):
                lines.add((a-c, b-d))
    events = {lo, hi}
    for (a, b), (c, d) in combinations(lines, 2):
        if b != d:
            point = (c-a)/(b-d)
            if lo < point < hi:
                events.add(point)
    cuts = sorted(events)

    def best(x):
        return rank({s: {k: a+b*x for k, (a, b) in zip(MARKETS, pair)}
                     for s, pair in values.items()})

    for key, x in (('low', lo), ('high', hi)):
        need(result[key] == best(x) and all(v is None or type(v) is int for v in result[key].values()),
             'Wrong interval endpoint ranking')
    sides = [None]+[best((a+b)/2) for a, b in zip(cuts, cuts[1:])]+[None]
    changes = []
    for i, point in enumerate(cuts):
        now = best(point)
        for k in MARKETS:
            before = sides[i][k] if sides[i] is not None else None
            after = sides[i+1][k] if sides[i+1] is not None else None
            if any(s is not None and s != now[k] for s in (before, after)):
                changes.append(dict(criterion=k, at=float(point), exact=str(point),
                                    before=before, atWinner=now[k], after=after))
    need(encode(result['switches']) == encode(changes), 'Unexpected switch, tie or interval')


def verify_ranges(result, q, reference, growth):
    need(result['schema'] == 'oe-outlet-ranges/1' and result['projectWritten'] is False and
         result['externalAcceptance'] == 'NOT_ASSERTED' and result['ranges'] == q['ranges'],
         'Range provenance or project scope')
    baseline = dict(q, op='outlet-quotes')
    del baseline['ranges']
    verify_quotes(result['quotes'], baseline, reference, growth)
    fixed, volume = invoices(reference, q)
    focus = q['focus']
    lo, hi, start, end = (F(q['ranges'][k]) for k in ('priceMin', 'priceMax', 'kmMin', 'kmMax'))
    gate, rate = (F(q['freight'][k]) for k in ('gate', 'rate'))
    low, high = gate+rate*start, gate+rate*end
    corners = [unit-price for price in (lo, hi) for unit in (low, high)]
    tie = min(corners) <= 0 <= max(corners)
    first = last = None
    if tie:
        first, last = start, end
        if rate:
            first = max(start, (lo-gate)/rate)
            last = min(end, (hi-gate)/rate)
    preferred = ('excluded' if focus not in fixed else 'none' if not volume[focus] else
                 'tie' if not any(corners) else 'delivered' if min(corners) >= 0 else
                 'split' if max(corners) <= 0 else 'mixed')
    need(result['preferred'] == preferred and result['touchesTie'] is tie, 'Wrong preference or contact')
    for key, amount in dict(discountedWetT=volume[focus], splitMin=low, splitMax=high,
                            equalityMinKm=first, equalityMaxKm=last,
                            deltaMin=min(corners)*volume[focus] if focus in fixed else None,
                            deltaMax=max(corners)*volume[focus] if focus in fixed else None).items():
        value = result[key]
        need(value is None if amount is None else type(value) in (int, float) and value == float(amount),
             'Wrong range amount '+key)
    verify_axis(result['price'], fixed, volume, lo, hi, F(0), F(1))
    verify_axis(result['distance'], fixed, volume, start, end, gate, rate)


def audit():
    desk, references, checks = CityDesk(), {}, []

    def approve(preview):
        view = desk.commit(dict(op='commit', ticket=preview['ticket'], confirm=True))['view']
        ref = dict(id=view['doc']['id'], revision=view['doc']['revision'])
        context = desk.request(dict(op='split-context', **ref), None)
        return dict(ref, basis=context['basis'], recovery=context['recovery'])

    project = approve(desk.request(dict(op='plant-example'), None))
    growing = deepcopy(snapshot(desk.books[project['id']]['current']))
    growing['doc']['id'] = 'range-growth'
    growing['doc']['parameters']['basePopulation']['value'] = 50000
    growing['doc']['parameters']['annualPopulationGrowth']['value'] = .02
    growing['tail']['end'] = '2036'
    other = approve(desk.stage(adapter(op='review', **growing)))

    def files():
        return {key: pack(book) for key, book in desk.books.items()}

    saved = files()
    request = dict(op='outlet-ranges', **project, settings=dict(PRESET, cakeLimit='400'),
                   focus=25, outlet=DELIVERED, freight=FREIGHT, ranges=RANGES)

    def test(name, prices=('12.5', '120'), km=('10', '1000'), gate='9', rate='0.1', focus=25,
             stream='cake', limit='400', capacity='100', growth=False, discount='5', **settings):
        ref = other if growth else project
        offer = dict(DELIVERED, stream=stream, capacity=capacity)
        terms = dict(PRESET, rate=discount, **settings)
        terms[stream+'Limit'] = limit
        ranges = dict(RANGES, priceMin=prices[0], priceMax=prices[1], kmMin=km[0], kmMax=km[1])
        freight = dict(FREIGHT, gate=gate, rate=rate)
        q = dict(op='outlet-ranges', **ref, settings=terms, focus=focus,
                 outlet=offer, freight=freight, ranges=ranges)
        control = dict(op='investment', id=ref['id'], revision=ref['revision'], basis=ref['basis'],
                       settings=dict(terms, **{stream+'Limit': '1000000000'}))
        key = encode(control)
        if key not in references:
            reference = desk.request(deepcopy(control), None)
            verify(reference, control['settings'], growth)
            references[key] = reference
        raw = deepcopy(q)
        result = desk.request(raw, None)
        need(raw == q, 'Range request changed')
        verify_ranges(result, q, references[key], growth)
        need(not desk.pending and files() == saved, 'Range comparison changed project')
        checks.append(name)
        return result

    first = test('cake-switch')
    need(len(first['price']['switches']) == len(first['distance']['switches']) == 1 and
         first['price']['low']['base'] == 25 and first['price']['high']['base'] == 0,
         'Expected a cost reversal')
    test('liquid-switch', prices=('0', '160'), km=('0', '1500'), stream='liquid', limit='550')
    test('growing', growth=True, limit='300', capacity='65')
    test('zero-discount', rate='0.2', discount='0')
    test('flat-tie', prices=('15', '15'), gate='15', rate='0')
    test('flat-mixed', prices=('14', '16'), gate='15', rate='0')
    test('flat-no-crossing', prices=('10', '12'), gate='15', rate='0')
    test('single-point', prices=('15', '15'), km=('60', '60'))
    test('touch-delivered', prices=('10', '15'), km=('60', '75'))
    test('touch-split', prices=('15', '20'), km=('0', '60'))
    test('free-haul', prices=('0', '10'), km=('0', '0'), gate='0')
    test('micro-delta', prices=('15', '15'), km=('0.000001', '0.000002'), gate='15', rate='0.000001')
    test('maximum', prices=('0', '1000000'), km=('0', '100000'), gate='0', rate='10')
    test('unused', limit='2000')
    test('idle-share', focus=0)
    test('unserved', capacity='50')
    test('budget', budget='124999.999999')
    test('no-feasible', horizon='20')
    varied = test('multiple-switches', prices=('0', '120'), km=('0', '1200'),
                  gate='0', stress='10', capacity='600')
    need(set(v['criterion'] for v in varied['price']['switches']) == set(MARKETS), 'Missing market change')
    test('all-tie', prices=('0', '0'), km=('0', '0'), gate='0', capacity='600',
         capital='0', fixed='0', compostCost='0', adCost='0', sale='0', power='0',
         disposal='0', digestate='0')
    adjacent = test('adjacent-switches', capacity='2000', budget='500000')
    close = [F(x['exact']) for x in adjacent['price']['switches'] if x['criterion'] == 'base']
    need(len(close) >= 2 and 0 < close[1]-close[0] < F('0.000001'), 'Merged distinct transitions')
    narrow = test('micro-switch', prices=('104.177239', '104.177240'))
    need(narrow['price']['switches'] == first['price']['switches'], 'Lost narrow threshold')

    invalid = []
    for k in RANGES:
        invalid.append(dict(request, ranges={a:b for a,b in RANGES.items() if a != k}))
        for v in (None, False, 0, '', '  ', [], {}):
            invalid.append(dict(request, ranges=dict(RANGES, **{k:v})))
    for k in ('priceMin', 'priceMax', 'kmMin', 'kmMax'):
        for v in ('-1', '01', '1e1', '1,5', '.2', '2.', ' 3', '3 ', '0.0000001', 'NaN', 'Infinity'):
            invalid.append(dict(request, ranges=dict(RANGES, **{k:v})))
    for changes in (dict(source='x'*101), dict(source='x\nsource'), dict(source=' x'), dict(source='x '),
                    dict(priceMin='120.000001'), dict(kmMin='1000.000001'), dict(kmMax='100000.000001'),
                    dict(priceMax='1000000.000001'), dict(units='km'), dict(preferred='split')):
        invalid.append(dict(request, ranges=dict(RANGES, **changes)))
    for changes in (dict(ranges=None), dict(ranges=[]), dict(focus=True), dict(focus=23), dict(basis=other['basis']),
                    dict(revision=project['revision']+1), dict(recovery=other['recovery']),
                    dict(id=other['id']), dict(quotes=first['quotes']), dict(settings=dict(PRESET, rate='')),
                    dict(freight=dict(FREIGHT, gate='999999', rate='0.001001')),
                    dict(outlet=dict(DELIVERED, price=''))):
        invalid.append(dict(request, **changes))
    invalid.append(dict(request, freight=dict(FREIGHT, gate='999999.999999', rate='0.000001', km='0'),
                        ranges=dict(RANGES, kmMin='0', kmMax='1.000001')))
    invalid.append({k:v for k,v in request.items() if k != 'ranges'})
    for index, bad in enumerate(invalid):
        try:
            desk.request(deepcopy(bad), None)
        except ValueError:
            need(not desk.pending and files() == saved, 'Rejected study changed project')
        else:
            raise ValueError('Accepted invalid range request '+str(index))

    example = {k:v for k,v in first.items() if k not in ('quotes', 'schema', 'projectWritten', 'externalAcceptance')}
    return dict(schemaVersion=1, scope='OUTLET_QUOTE_RANGES', status='PASS', cases=len(checks),
                checks=checks, refused=len(invalid), example=example, projectWritten=False, externalAcceptance='NOT_ASSERTED')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    result = audit()
    with args.out.open('xb') as out:
        out.write(encode(result)+b'\n')
    print('OUTLET RANGES PASS', result['cases'], result['refused'])
