"""Audit the teaching city's second receiver with rational dispatch and replacement fees."""
import argparse
from copy import deepcopy
from fractions import Fraction as F
from pathlib import Path

from investment_audit import PRESET, SHARES, check, outputs, replay, verify
from bounds import encode, need
from city_desk import CityDesk, adapter, pack, snapshot


OFFER = dict(stream='cake', destination='B · synthetic', treatment='Off-site treatment',
             source='Teaching offer including delivery, real 2031 EUR', capacity='400', price='12')


def rank(priced):
    # Compare both markets against every admissible competitor, including the plan itself.
    for cost in priced.values():
        cost['regret'] = max(cost[k]-other[k] for other in priced.values() for k in ('base', 'stress'))
    return {key: min(priced, key=lambda share: (priced[share][key], share), default=None)
            for key in ('base', 'stress', 'regret')}


def verify_outlet(report, q, reference, growth):
    need(report['schema'] == 'oe-secondary-outlet/1' and report['projectWritten'] is False
         and report['externalAcceptance'] == 'NOT_ASSERTED' and report['scenario'] == 'SYNTHETIC_SCREENING'
         and all(report[k] == v for k, v in q.items() if k != 'op'), 'Study or offer changed')
    terms = {k: F(v) for k, v in q['settings'].items()}
    offer = q['outlet']
    stream = offer['stream']
    limit, capacity, price = terms[stream+'Limit'], F(offer['capacity']), F(offer['price'])
    horizon = int(terms['horizon'])
    need((report['firstYear'], report['endYear'], len(report['years'])) == (2031, 2030+horizon, horizon),
         'Wrong study period')
    plans = report['plans']
    need([p['share'] for p in plans] == list(SHARES) and all(type(p['share']) is int for p in plans),
         'Expected five distinct shares')
    before, after = {}, {}
    unrestricted = {k: F(v) for k, v in reference['settings'].items()}
    for item in plans:
        share = item['share']
        original = next(p for p in reference['plans'] if p['share'] == share)
        # Reconstruct all non-outlet constraints and cash flows with the existing
        # rational teaching ledger. Only this one receiver was unconstrained.
        costs = replay(original, unrestricted, growth)
        blocks = {v['code']: v for v in original['violations']}
        need(stream not in blocks, 'Reference receiver unexpectedly constrained')
        annual = []
        for t in range(1, horizon+1):
            admitted = F(4500)
            if growth:
                admitted = 18250*F('.18')*F('1.02')**t if t <= 6 else F(0)
            diverted = min(admitted*share/100, 300*terms['capacity'])
            mass = outputs(diverted, admitted-diverted, terms['aux'])[stream]
            residual = max(0, mass-limit-capacity)
            routed = max(0, mass-limit) - residual
            # Rebuild the two invoices rather than adding another full charge.
            original_fee = mass*terms['digestate']
            charge = routed*price
            adjustment = (mass-routed)*terms['digestate'] + charge - original_fee
            annual.append(dict(year=2030+t, generated=mass, primary=min(limit, mass), secondary=routed,
                               unserved=residual, charge=charge, adjustment=adjustment,
                               pvAdjustment=adjustment*(100/(100+terms['rate']))**t))
            if residual:
                blocks.setdefault(stream, dict(year=2030+t, excess=residual))
        if q['focus'] == share:
            for row, expected in zip(report['years'], annual, strict=True):
                check(row, **expected)
                check(row, generated=row['primary']+row['secondary']+row['unserved'])
        totals = {k: sum(y[k] for y in annual)
                  for k in ('generated', 'primary', 'secondary', 'unserved', 'pvAdjustment')}
        check(item, **totals)
        if costs is not None and not (totals['secondary'] or totals['unserved']):
            before[share] = costs.copy()
        need(item['wasFeasible'] is (share in before) and item['feasible'] is (not blocks),
             'Wrong original or revised eligibility')
        need(sorted(b['code'] for b in item['violations']) == sorted(blocks), 'Unresolved constraints')
        for b in item['violations']:
            expected = blocks[b['code']]
            need(b['year'] == expected['year'], 'Wrong first breach')
            check(b, excess=expected['excess'])
        if blocks:
            need(all(item[k] is None for k in ('base', 'stress', 'regret')), 'Priced excluded plan')
        else:
            after[share] = {k: costs[k]+totals['pvAdjustment'] for k in ('base', 'stress')}
    for key, priced in [('before', before), ('winners', after)]:
        need(report[key] == rank(priced) and all(v is None or type(v) is int for v in report[key].values()),
             'Ranking mismatch')
    for item in plans:
        if item['feasible']:
            check(item, **after[item['share']])


def audit():
    desk = CityDesk()
    checks = []
    references = {}

    def approve(ticket):
        view = desk.commit(dict(op='commit', ticket=ticket['ticket'], confirm=True))['view']
        ref = dict(id=view['doc']['id'], revision=view['doc']['revision'])
        context = desk.request(dict(op='split-context', **ref), None)
        return dict(ref, basis=context['basis'], recovery=context['recovery'])

    project = approve(desk.request(dict(op='plant-example'), None))
    growing = deepcopy(snapshot(desk.books[project['id']]['current']))
    growing['doc']['id'] = 'varying-flow'
    growing['doc']['parameters']['basePopulation']['value'] = 50000
    growing['doc']['parameters']['annualPopulationGrowth']['value'] = .02
    growing['tail']['end'] = '2036'
    other = approve(desk.stage(adapter(op='review', **growing)))

    def archives():
        return {key: pack(book) for key, book in desk.books.items()}

    saved = archives()

    def test(name, focus=25, stream='cake', limit='100', capacity='400', price='12', growth=False, **terms):
        ref = other if growth else project
        outlet = dict(OFFER, stream=stream, capacity=capacity, price=price)
        settings = dict(PRESET, **terms)
        settings[stream+'Limit'] = limit
        q = dict(op='secondary-outlet', **ref, settings=settings, focus=focus, outlet=outlet)
        # A control uses the original investment endpoint with just the target
        # outlet relaxed. Verify that control independently before using it.
        control = dict(op='investment', id=ref['id'], revision=ref['revision'], basis=ref['basis'],
                       settings=dict(settings, **{stream+'Limit': '1000000000'}))
        key = encode(control)
        if key not in references:
            reference = desk.request(deepcopy(control), None)
            verify(reference, control['settings'], growth)
            references[key] = reference
        result = desk.request(deepcopy(q), None)
        verify_outlet(result, q, references[key], growth)
        need(archives() == saved and not desk.pending, 'Offer changed an approved city')
        checks.append(name)
        return result

    r = test('cake-offer')
    row = r['years'][0]
    check(row, primary=100, secondary=371.87882618578124, unserved=0,
          charge=4462.545914229375, adjustment=2603.1517833004687, pvAdjustment=2479.192174571875)
    need(r['before'] == dict(base=0, stress=0, regret=0) and r['winners'] == dict(base=25, stress=0, regret=0),
         'Expected teaching-city reversal')
    expensive = test('expensive-offer', price='100')
    need(expensive['winners']['base'] == 0, 'Price-insensitive ranking')
    test('liquid-credit', stream='liquid', limit='300', capacity='400', price='0')
    test('unchanged-rate', price='5')
    test('no-overflow', limit='2000')
    test('zero-capacity', capacity='0')
    test('partly-served', capacity='300.125')
    test('zero-discount', rate='0', limit='0', capacity='500')
    test('parallel-limits', liquidLimit='100', budget='100000', reactor='400')
    test('budget-equality', budget='125000', horizon='1')
    test('changing-throughput', growth=True, limit='300', capacity='65')
    closed = test('no-feasible-share', horizon='20', focus=75)
    need(all(v is None for v in closed['winners'].values()), 'Closed landfill ranked')

    invalid = []
    request = dict(op='secondary-outlet', **project, settings=dict(PRESET, cakeLimit='100'), focus=25, outlet=OFFER)
    for key in OFFER:
        invalid.append(dict(request, outlet={k:v for k,v in OFFER.items() if k != key}))
        for value in (None, False, '', '   '):
            invalid.append(dict(request, outlet=dict(OFFER, **{key:value})))
    for key in ('capacity', 'price'):
        for value in (0, '-1', '1e2', 'NaN', '0.0000001', '1,5', '1000000001'):
            invalid.append(dict(request, outlet=dict(OFFER, **{key:value})))
    for key in ('destination', 'source', 'treatment'):
        for value in ('x'*101, 'A\nB'):
            invalid.append(dict(request, outlet=dict(OFFER, **{key:value})))
    for change in (dict(stream='mixed'), dict(price='1000000.000001'), dict(capacity='999999900.000001'),
                   dict(winners={})):
        invalid.append(dict(request, outlet=dict(OFFER, **change)))
    for change in (dict(focus=False), dict(focus=20), dict(outlet=None), dict(revision=project['revision']+1),
                   dict(basis=other['basis']), dict(recovery=other['recovery']), dict(plans=r['plans']),
                   dict(settings=dict(PRESET, digestate=''))):
        invalid.append(dict(request, **change))
    for bad in invalid:
        try:
            desk.request(deepcopy(bad), None)
        except ValueError:
            need(archives() == saved and not desk.pending, 'Rejected offer changed city')
        else:
            raise ValueError('Invalid offer accepted')
    example = dict(share=25, price=12, before=r['before'], winners=r['winners'],
                   **{k:row[k] for k in ('year', 'primary', 'secondary', 'unserved',
                                         'charge', 'adjustment', 'pvAdjustment')})
    return dict(schemaVersion=1, scope='SECONDARY_OUTLET_SCREENING', status='PASS', cases=len(checks),
                checks=checks, refused=len(invalid), example=example, projectWritten=False,
                externalAcceptance='NOT_ASSERTED')


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--out', type=Path, required=True)
    args = cli.parse_args()
    result = audit()
    with args.out.open('xb') as output:
        output.write(encode(result)+b'\n')
    print('SECONDARY OUTLET PASS', result['cases'], result['refused'])
