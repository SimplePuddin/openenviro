"""Read-only sensitivity of a second outlet under fixed physical dispatch.

Each eligible plan has one affine present cost per market. Work with exact
fractions of the solver's annual inputs through intersection and tie-breaking.
Only the final JSON display values are converted to floating point.
"""
from fractions import Fraction as F
from itertools import combinations, pairwise

from bounds import fields, need
from investment_service import BOUNDS, _rank
from secondary_outlet import _evaluate, _freight, _number, _spec, _text
from split_service import _amount


_MARKETS = ('base', 'stress')


def _inputs(q):
    fields(q, 'op id revision basis recovery settings focus outlet freight ranges')
    need(q['op'] == 'outlet-ranges', 'report')
    ranges = q['ranges']
    fields(ranges, 'priceMin priceMax kmMin kmMax source')
    _text(ranges, 'source')
    ceiling = BOUNDS['digestate']
    prices = tuple(F(_number(ranges, k, ceiling)) for k in ('priceMin', 'priceMax'))
    distances = tuple(F(_number(ranges, k, 100000)) for k in ('kmMin', 'kmMax'))
    need(prices[0] <= prices[1], 'input:priceMax')
    need(distances[0] <= distances[1], 'input:kmMax')
    _, _, delivered = _spec(q['outlet'])
    (gate, _, rate), _ = _freight(q['freight'], delivered)
    gate, rate = F(gate), F(rate)
    need(gate + distances[1]*rate <= ceiling, 'input:kmMax')
    return prices, distances, gate, rate


def _coefficients(terms, trace):
    """Recover the cost at zero secondary fee and its slope in discounted wet tonnes."""
    capital, rows = trace
    factor = F(1)
    growth = 1 + F(terms['rate'])/100
    old_fee = F(terms['digestate'])
    wet = F(0)
    costs = dict.fromkeys(_MARKETS, F(capital))
    for _, sent, cash in rows:
        factor /= growth
        mass = F(sent)*factor
        wet += mass
        # Remove only the old fee on transferred tonnes. All primary charges stay.
        for market in _MARKETS:
            costs[market] += F(cash[market])*factor - mass*old_fee
    return costs, wet


def _crossings(lines, low, high):
    """All interior intersections of affine (intercept, slope) pairs."""
    for (a, b), (c, d) in combinations(lines, 2):
        if b != d:
            x = (c-a)/(b-d)
            if low < x < high:
                yield x


def _axis(eligible, low, high, offset=0, rate=1):
    """Solve the full price or distance interval, including isolated winners."""
    lines = {market: {share: (cost[market] + wet*offset, wet*rate)
                      for share, (cost, wet) in eligible.items()} for market in _MARKETS}

    def winners(x):
        # _rank mutates only this temporary list after selecting unrounded winners.
        plans = []
        for share in eligible:
            plan = dict(share=share, feasible=True)
            for market in _MARKETS:
                intercept, slope = lines[market][share]
                plan[market] = intercept + slope*x
            plans.append(plan)
        return _rank(plans)

    points = {low, high}
    for market in _MARKETS:
        points.update(_crossings(lines[market].values(), low, high))
    if eligible:
        # Between market crossings each benchmark is fixed. Every plan's
        # maximum regret is the upper envelope of two affine differences.
        # Crossing these differences also catches switches hidden inside an
        # interval where both market winners remain unchanged.
        for left, right in pairwise(sorted(points)):
            best = winners((left+right)/2)
            differences = set()
            for market in _MARKETS:
                c, d = lines[market][best[market]]
                differences.update((a-c, b-d) for a, b in lines[market].values())
            points.update(_crossings(differences, left, right))

    cuts = sorted(points)
    inside = [winners((left+right)/2) for left, right in pairwise(cuts)]
    exact = [winners(x) for x in cuts]
    changes = []
    for i, x in enumerate(cuts):
        for key, at in exact[i].items():
            before = inside[i-1][key] if i else None
            after = inside[i][key] if i < len(inside) else None
            if any(v is not None and v != at for v in (before, after)):
                changes.append(dict(criterion=key, at=_amount(x), exact=str(x),
                                    before=before, atWinner=at, after=after))
    return dict(low=exact[0], high=exact[-1], switches=changes)


def analyze(desk, q, *, annual=None, pricing=None):
    """Recompute the paired quote and extract all sensitivities in the same solve."""
    prices, distances, gate, rate = _inputs(q)
    request = {k: v for k, v in q.items() if k != 'ranges'}
    request['op'] = 'outlet-quotes'
    quotes, terms, traces = _evaluate(desk, request, with_traces=True, annual=annual)
    coefficients = {share: _coefficients(terms, trace) for share, trace in traces.items()}
    eligible = {plan['share']: coefficients[plan['share']]
                for plan in quotes['delivered']['plans'] if plan['feasible']}
    if pricing is not None:
        # Retain exact coefficients inside this request only, before JSON rounding.
        pricing.append(eligible)
    wet = coefficients[q['focus']][1]

    # Unit price equality is independent of flow, feasibility and the chosen plan.
    price_low, price_high = prices
    km_low, km_high = distances
    split_low, split_high = gate+rate*km_low, gate+rate*km_high
    lower, upper = split_low-price_high, split_high-price_low
    touches = lower <= 0 <= upper
    first = last = None
    if touches:
        first = _amount(max(km_low, (price_low-gate)/rate) if rate else km_low)
        last = _amount(min(km_high, (price_high-gate)/rate) if rate else km_high)

    delta_min = delta_max = None
    if q['focus'] not in eligible:
        preferred = 'excluded'
    else:
        delta_min, delta_max = _amount(wet*lower), _amount(wet*upper)
        if not wet:
            preferred = 'none'
        elif lower == upper == 0:
            preferred = 'tie'
        elif upper <= 0:
            preferred = 'split'
        elif lower >= 0:
            preferred = 'delivered'
        else:
            preferred = 'mixed'

    return dict(schema='oe-outlet-ranges/1', quotes=quotes, ranges=q['ranges'].copy(),
                projectWritten=False, externalAcceptance='NOT_ASSERTED',
                discountedWetT=_amount(wet), deltaMin=delta_min, deltaMax=delta_max,
                preferred=preferred, touchesTie=touches,
                splitMin=_amount(split_low), splitMax=_amount(split_high),
                equalityMinKm=first, equalityMaxKm=last,
                price=_axis(eligible, *prices), distance=_axis(eligible, *distances, gate, rate))
