"""Audit annual outlet needs using verified investment flows and exact rational balances."""
import argparse
from copy import deepcopy
from fractions import Fraction as F
from math import ceil
from pathlib import Path

from investment_audit import PRESET, SHARES, verify
from quote_ranges_audit import RANGES, verify_ranges
from bounds import encode, fields, need
from city_desk import CityDesk, adapter, pack, snapshot


OFFER = dict(stream='cake', destination='Örnek tesis B', treatment='Kapalı kompostlama',
             source='Öğretim senaryosu · 2031', capacity='50', price='15')
FREIGHT = dict(gate='9', km='30', rate='0.1', source='Örnek tarife B · 2031')
REVIEW = dict(capacity='71.878827', source='Örnek kapasite · 2031')


def malformed(q, other):
    """Only current, fully specified inputs are admissible. Reject submitted outputs."""
    for missing in q:
        yield {key: val for key, val in q.items() if key != missing}
    for field in ('plans', 'years', 'minimum', 'firstYear', 'extra', 'remaining', 'baseline',
                  'proposed', 'schema', 'projectWritten', 'externalAcceptance', 'confirm'):
        yield dict(q, **{field: True})
    for change in (dict(id=other['id']), dict(revision=2), dict(revision=True), dict(basis=other['basis']),
                   dict(recovery=other['recovery']), dict(focus=1), dict(focus=True), dict(focus='25'),
                   dict(settings=dict(q['settings'], cakeLimit='')), dict(settings=dict(PRESET, rate='-1')),
                   dict(outlet=dict(OFFER, capacity='999999600.000001')), dict(outlet=dict(OFFER, price=None)),
                   dict(outlet=dict(OFFER, stream='solid')), dict(freight=dict(FREIGHT, km='-1')),
                   dict(freight=dict(FREIGHT, rate='1000')), dict(ranges=dict(RANGES, priceMin='121')),
                   dict(ranges=dict(RANGES, kmMax='0')), dict(ranges=dict(RANGES, source=''))):
        yield dict(q, **change)
    for invalid in ([], {}, 0, False, '100', {'source': 'x'}, {'capacity': '100'}):
        yield dict(q, review=invalid)
    for field in ('stream', 'limit', 'price', 'treatment', 'destination', 'unit', 'proposed', 'feasible'):
        yield dict(q, review=dict(REVIEW, **{field: '1'}))
    for field in REVIEW:
        for value in ('', ' ', None, 1, True, [], {}):
            yield dict(q, review=dict(REVIEW, **{field: value}))
    for invalid in ('-1', '-0', '+1', '00', '1,5', '.5', '1.', '1.0000001', '0.0000001', '1e1',
                    '1 000', ' 1', '1 ', 'NaN', 'Infinity', '１', '1\n', '1000000001', '999999600.000001'):
        yield dict(q, review=dict(REVIEW, capacity=invalid))
    for invalid in ('x'*101, ' x', 'x ', 'a\x00b', 'a\nb', 'a\tb', 'a\u2028b', 'a\u200bb'):
        yield dict(q, review=dict(REVIEW, source=invalid))


def number(value, expected):
    """The contract publishes each calculated mass once at the JSON number boundary."""
    need(value is None if expected is None else type(value) in (int, float) and value == float(expected),
         'Unexpected capacity value')


def minimum(peak, primary):
    # Integer millionths give the first expressible capacity above or equal to
    # all annual requirements, including a positive residual below one millionth.
    units = ceil(peak * 10**6)
    if primary + F(units, 10**6) > 10**9:
        return None
    whole, tail = divmod(units, 10**6)
    return f'{whole}.{tail:06d}'.rstrip('0').rstrip('.')


def verify_plan(result, plan, query):
    """Reconstruct thresholds from the independent control's annual wet masses."""
    fields(result, 'share required minimum extra firstYear peakYear shortYears remaining firstRemaining years')
    need(type(result['share']) is int and result['share'] == plan['share'], 'Share changed')
    stream = query['outlet']['stream']
    primary = F(query['settings'][stream+'Limit'])
    current = F(query['outlet']['capacity'])
    tested = F(query['review']['capacity']) if query['review'] is not None else None
    loads = {y['year']: F(str(y[stream])) for y in plan['years']}
    peak = max(0, max(loads.values()) - primary)

    def excess(y, capacity):
        return max(0, loads[y] - primary - capacity)

    def breaches(capacity):
        return [y for y in loads if excess(y, capacity)] if capacity is not None else []

    before, after = breaches(current), breaches(tested)
    for k, value in dict(peakYear=max(loads, key=loads.get) if peak else None,
                         firstYear=min(before, default=None), shortYears=len(before),
                         firstRemaining=min(after, default=None), minimum=minimum(peak, primary)).items():
        need(type(result[k]) is type(value) and result[k] == value, 'Incorrect '+k)
    number(result['required'], peak)
    number(result['extra'], max(0, peak-current))
    number(result['remaining'], None if tested is None else max(0, peak-tested))
    if result['minimum'] is not None:
        sufficient = F(result['minimum'])
        need(not breaches(sufficient) and (not sufficient or breaches(sufficient-F(1, 10**6))),
             'Capacity is insufficient or not minimal')
    for row, year in zip(result['years'], loads, strict=True):
        fields(row, 'year generated required shortfall remaining')
        need(type(row['year']) is int and row['year'] == year, 'Missing or reordered year')
        number(row['generated'], loads[year])
        number(row['required'], excess(year, 0))
        number(row['shortfall'], excess(year, current))
        number(row['remaining'], None if tested is None else excess(year, tested))


def verify_result(result, request, control, growth):
    fields(result, 'schema baseline review proposed plans projectWritten externalAcceptance')
    need(result['schema'] == 'oe-outlet-needs/1' and result['externalAcceptance'] == 'NOT_ASSERTED'
         and result['projectWritten'] is False and result['review'] == request['review'],
         'Changed review inputs or scope')
    for plan, share, issued in zip(result['plans'], SHARES, control['plans'], strict=True):
        need(issued['share'] == share, 'Unexpected control order')
        verify_plan(plan, issued, request)
    # Replay charges, all other violations, exact market ties and regret changes
    # for both physical screens, independently of the capacity calculation.
    base = dict(request, op='outlet-ranges')
    review = base.pop('review')
    verify_ranges(result['baseline'], base, control, growth)
    if review is None:
        need(result['proposed'] is None, 'Invented capacity proposal')
    else:
        revised = dict(base, outlet=dict(base['outlet'], capacity=review['capacity']))
        verify_ranges(result['proposed'], revised, control, growth)


def audit():
    desk, references, checks = CityDesk(), {}, []

    def approve(preview):
        view = desk.commit(dict(op='commit', ticket=preview['ticket'], confirm=True))['view']
        key = dict(id=view['doc']['id'], revision=view['doc']['revision'])
        context = desk.request(dict(op='split-context', **key), None)
        return dict(key, basis=context['basis'], recovery=context['recovery'])

    project = approve(desk.request(dict(op='plant-example'), None))
    growing = deepcopy(snapshot(desk.books[project['id']]['current']))
    growing['doc']['id'] = 'outlet-needs-growth'
    growing['doc']['parameters']['basePopulation']['value'] = 50000
    growing['doc']['parameters']['annualPopulationGrowth']['value'] = .02
    growing['tail']['end'] = '2036'
    other = approve(desk.stage(adapter(op='review', **growing)))

    def books():
        return {key: pack(book) for key, book in desk.books.items()}

    saved = books()
    request = dict(op='outlet-needs', **project, focus=25, settings=dict(PRESET, cakeLimit='400'),
                   outlet=OFFER, freight=FREIGHT, ranges=RANGES, review=REVIEW)

    def test(name, proposed=REVIEW['capacity'], capacity='50', focus=25, stream='cake',
             primary='400', growth=False, freight=FREIGHT, ranges=RANGES, **changes):
        ref = other if growth else project
        settings = dict(PRESET, **changes)
        settings[stream+'Limit'] = primary
        review = dict(REVIEW, capacity=proposed) if proposed is not None else None
        q = dict(request, **ref, settings=settings, focus=focus, review=review, freight=freight,
                 ranges=ranges, outlet=dict(OFFER, stream=stream, capacity=capacity))
        # Remove only this receiver bound in the control, then reconstruct its
        # physical and financial values using the independent teaching ledger.
        source = dict(op='investment', id=q['id'], revision=q['revision'], basis=q['basis'],
                      settings=dict(settings, **{stream+'Limit': '1000000000'}))
        key = encode(source)
        if key not in references:
            control = desk.request(deepcopy(source), None)
            verify(control, source['settings'], growth)
            references[key] = control
        query = deepcopy(q)
        result = desk.request(query, None)
        need(query == q and not desk.pending and books() == saved, 'Study changed city or request')
        verify_result(result, q, references[key], growth)
        checks.append(name)
        return result

    diagnostic = test('diagnostic', None)
    reviewed = test('cake-increase')
    plan = reviewed['plans'][1]
    need(encode(diagnostic['baseline']) == encode(reviewed['baseline']) and
         plan['minimum'] == '71.878827' and plan['shortYears'] == 10 and plan['remaining'] == 0
         and reviewed['baseline']['preferred'] == 'excluded'
         and reviewed['proposed']['preferred'] == 'mixed', 'Teaching case or source changed')
    for axis in ('price', 'distance'):
        need(not reviewed['baseline'][axis]['switches'] and
             len(reviewed['proposed'][axis]['switches']) == 1, 'Expected a price reversal')
    low = test('one-micro-low', '71.878826')
    need(0 < low['plans'][1]['remaining'] < 1e-6 and low['proposed']['preferred'] == 'excluded',
         'Sub-microtonne shortfall disappeared')
    test('one-micro-high', '71.878828')
    same = test('unchanged', '50')
    need(encode(same['baseline']) == encode(same['proposed']), 'Identical capacity changed result')
    test('reduce', '20', capacity='100')
    test('close', '0', capacity='100')
    test('liquid-increase', '56', stream='liquid', primary='550')
    test('liquid-decrease', '50', capacity='56', stream='liquid', primary='550')
    test('growing', '88', primary='300', growth=True)
    delayed = test('first-versus-peak', '75', primary='300', capacity='60', growth=True)['plans'][1]
    need((delayed['firstYear'], delayed['peakYear'], delayed['shortYears'], delayed['firstRemaining'])
         == (2033, 2036, 4, 2035), 'First breach, peak or remaining year confused')
    closed = test('after-closure', '48', capacity='0', stream='liquid', primary='450', growth=True)
    need(all(not y['generated'] for y in closed['plans'][1]['years'][6:]), 'Unexpected flow after closure')
    test('zero-need', '0', primary='2000')
    test('idle-share', focus=0)
    test('one-year', horizon='1')
    test('maximum', '999999600', capacity='0')
    test('budget', budget='124999.999999')
    test('parallel-limits', '2000', liquidLimit='100', budget='100000', reactor='400')
    test('no-feasible', '2000', horizon='20')
    test('flat-fee', freight=dict(FREIGHT, gate='15', rate='0'))
    test('zero-discount', rate='0')
    varied = test('multiple-switches', '600', freight=dict(FREIGHT, gate='0'),
                  ranges=dict(RANGES, priceMin='0', kmMin='0', kmMax='1200'), stress='10')
    need({s['criterion'] for s in varied['proposed']['price']['switches']} ==
         {'base', 'stress', 'regret'}, 'Missing market switch after capacity change')

    invalid = list(malformed(request, other))
    for index, bad in enumerate(invalid):
        try:
            desk.request(deepcopy(bad), None)
        except ValueError:
            need(books() == saved and not desk.pending, 'Rejected inputs changed the city')
        else:
            raise ValueError('Accepted malformed outlet need '+str(index))

    example = dict(review=reviewed['review'], plan=plan)
    for side in ('baseline', 'proposed'):
        example[side] = {k: v for k, v in reviewed[side].items() if k not in
                         ('quotes', 'schema', 'projectWritten', 'externalAcceptance')}
    return dict(schemaVersion=1, scope='OUTLET_CAPACITY_NEEDS', status='PASS', cases=len(checks),
                checks=checks, refused=len(invalid), example=example,
                projectWritten=False, externalAcceptance='NOT_ASSERTED')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    result = audit()
    with args.out.open('xb') as out:
        out.write(encode(result)+b'\n')
    print('OUTLET NEEDS PASS', result['cases'], result['refused'])
