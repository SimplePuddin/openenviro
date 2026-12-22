"""Screen annual wet-tonne requirements at a second digestate receiver.

Capacity applies separately in every operating year. There is no banking,
expansion cost, treatment yield or guarantee of acceptance in this scenario.
"""
from decimal import Decimal as D, ROUND_CEILING, localcontext

from bounds import fields, need
from investment_service import SHARES
from quote_ranges import analyze as ranges
from secondary_outlet import _number, _spec, _text
from split_service import LIMITS, _amount


def _minimum(peak, ceiling):
    """Smallest admissible six-decimal input that covers the peak load."""
    if peak > ceiling:
        return None
    value = peak.quantize(D('0.000001'), rounding=ROUND_CEILING)
    return format(value, 'f').rstrip('0').rstrip('.')


def _plan(share, annual, primary, ceiling, current, proposed):
    years = []
    peak = D(0)
    first = peak_year = first_remaining = None
    short_years = 0
    for year, generated in annual:
        required = max(D(0), generated-primary)
        if required > peak:
            peak, peak_year = required, year
        shortfall = max(D(0), required-current)
        if shortfall:
            short_years += 1
            if first is None:
                first = year
        remaining = None
        if proposed is not None:
            remaining = max(D(0), required-proposed)
            if remaining and first_remaining is None:
                first_remaining = year
        years.append(dict(year=year, generated=_amount(generated), required=_amount(required),
                          shortfall=_amount(shortfall), remaining=None if remaining is None else _amount(remaining)))
    return dict(share=share, required=_amount(peak), minimum=_minimum(peak, ceiling),
                extra=_amount(max(D(0), peak-current)), firstYear=first, peakYear=peak_year, shortYears=short_years,
                remaining=None if proposed is None else _amount(max(D(0), peak-proposed)),
                firstRemaining=first_remaining, years=years)


def analyze(desk, q, *, pricing=None, quantities=None):
    """Replay the approved inputs. Only the second annual limit may change."""
    fields(q, 'op id revision basis recovery settings focus outlet freight ranges review')
    need(q['op'] == 'outlet-needs', 'report')
    stream, current, _ = _spec(q['outlet'])
    limit_key = stream+'Limit'
    review = q['review']
    revised = None
    if review is not None:
        fields(review, 'capacity source')
        _text(review, 'source')
        revised = _number(review, 'capacity', LIMITS[limit_key])

    request = {k: v for k, v in q.items() if k != 'review'}
    request['op'] = 'outlet-ranges'
    annual = {}
    baseline = ranges(desk, request, annual=annual, pricing=pricing)
    need(tuple(annual) == SHARES, 'invalidFeed')
    proposed = None
    if review is not None:
        # Recheck the entire offer and eligibility, including unrelated limits.
        outlet = dict(q['outlet'], capacity=review['capacity'])
        replay = {}
        proposed = ranges(desk, dict(request, outlet=outlet), annual=replay, pricing=pricing)
        need(annual == replay, 'conflict')

    if quantities is not None:
        quantities.update(annual)  # Original Decimal flows for the start-year scan.
    with localcontext() as ctx:
        ctx.prec = 90
        primary = D(q['settings'][limit_key])
        ceiling = LIMITS[limit_key]-primary
        plans = [_plan(s, annual[s], primary, ceiling, current, revised) for s in SHARES]
    return dict(schema='oe-outlet-needs/1', baseline=baseline, proposed=proposed,
                review=None if review is None else review.copy(), plans=plans,
                projectWritten=False, externalAcceptance='NOT_ASSERTED')
