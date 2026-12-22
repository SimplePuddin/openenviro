"""Compare mutually exclusive coverage and payment terms on one outlet.

An upfront quote is paid at valuation time, even for a deferred start. It
buys the same window as the separate annual quote. Neither fee is equipment
capital. A fixed plan must pass every year, including both uncovered tails.
"""
from fractions import Fraction as F
import re

from bounds import fields, need
from reservation import _best, _offer, prepare
from secondary_outlet import _number
from split_service import _amount


def _terms(raw):
    fields(raw, 'start end annual upfront date source')
    for key in ('start', 'end'):
        need(type(raw[key]) is str and re.fullmatch('[1-9][0-9]{3}', raw[key]), 'input:'+key)
    start, end = int(raw['start']), int(raw['end'])
    need(start <= end, 'input:end')
    annual = _offer({key: raw[key] for key in ('annual', 'date', 'source')})
    upfront = _number(raw, 'upfront', 10**12)
    need(re.fullmatch(r'[0-9]+(?:\.[0-9]{1,2})?', raw['upfront']), 'input:upfront')
    return start, end, annual, F(upfront)


def _floor(value):
    if value < 0:
        return None
    cents = (100*value)//1
    return f'{cents//100}.{cents%100:02d}'


def _comparison(current, full, term, prices, market, fees, factor):
    """Rank exact present costs, preserving all equal contract alternatives."""
    choices = {}
    totals = {}
    for key, plans in [('current', current), ('full', full), ('annual', term), ('upfront', term)]:
        cost, plan = _best(plans, prices, market)
        if plan is None:
            choices[key] = None
            continue
        total = cost+fees[key]
        totals[key] = total
        choices[key] = dict(**plan, fee=_amount(fees[key]), total=_amount(total),
                            saving=_amount(totals['current']-total) if 'current' in totals else None)
    winners = [k for k in totals if totals[k] == min(totals.values())]
    reference = min((k for k in ('current', 'full') if k in totals), key=totals.get, default=None)
    annual_limit = upfront_limit = None
    if 'annual' in totals:
        # A feasible window also satisfies the more generous full contract.
        room = totals[reference] - (totals['annual']-fees['annual'])
        annual_limit, upfront_limit = _floor(room/factor), _floor(room)
    return dict(options=choices, winners=winners, reference=reference,
                annualLimit=annual_limit, upfrontLimit=upfront_limit)


def analyze(desk, q):
    fields(q, 'op id revision basis recovery settings focus outlet freight ranges review offer term')
    need(q['op'] == 'outlet-term', 'report')
    start, end, annual, upfront = _terms(q['term'])
    inputs = {k: v for k, v in q.items() if k not in ('op', 'term')}
    study, _, fee, extra, current, full, prices = prepare(desk, dict(inputs, op='outlet-reservation'))
    d = study['baseline']['quotes']['delivered']
    first, last = d['firstYear'], d['endYear']
    need(first <= start <= end <= last, 'input:term')
    rate = F(d['settings']['rate'])/100
    years = []
    total_factor = term_factor = F(0)
    for i, year in enumerate(range(first, last+1), 1):
        active = start <= year <= end
        factor = (1+rate)**(-i)
        total_factor += factor
        if active:
            term_factor += factor
        years.append(dict(year=year, covered=active,
                          capacity=(q['review'] if active else q['outlet'])['capacity'],
                          factor=_amount(factor), fullPV=_amount(fee*factor),
                          annualPV=_amount(annual*factor) if active else 0))
    need(len(years) == int(q['settings']['horizon']), 'report')
    window = {}
    plans = []
    stream = q['outlet']['stream']
    expanded = {p['share']: p for p in study['proposed']['quotes']['delivered']['plans']}
    for plan in study['plans']:
        share = plan['share']
        gaps = []
        for y, load in zip(years, plan['years'], strict=True):
            need(y['year'] == load['year'], 'conflict')
            # Both deficits were computed before conversion to JSON. _amount
            # refuses underflow, so no display rounding can erase a shortfall.
            gaps.append(load['remaining'] if y['covered'] else load['shortfall'])
        blocked = [v['code'] for v in expanded[share]['violations'] if v['code'] != stream]
        if not any(gaps) and not blocked:
            # Every feasible year routes exactly the required overflow. Its
            # variable invoice is identical to that of the full-capacity plan.
            need(share in full, 'reprice')
            window[share] = full[share]
        plans.append(dict(share=share, feasible=share in window, blocked=blocked,
                          firstGap=next((first+i for i, gap in enumerate(gaps) if gap), None),
                          gaps=gaps))
    need(current.keys() <= window.keys() <= full.keys(), 'reprice')
    fees = dict(current=F(0), full=fee*total_factor, annual=annual*term_factor, upfront=upfront)
    markets = {mode: _comparison(current, full, window, prices, mode, fees, term_factor)
               for mode in ('base', 'stress')}
    return dict(schema='oe-outlet-term/1', inputs=inputs, term=q['term'].copy(),
                firstYear=first, endYear=last, extra=_amount(extra), years=years, plans=plans,
                timing='REAL_EUR_UPFRONT_T0_OR_YEAR_END', markets=markets,
                fees={k: _amount(v) for k, v in fees.items()},
                annualEquivalent=_amount(upfront/term_factor), upfrontEquivalent=_amount(annual*term_factor),
                projectWritten=False, externalAcceptance='NOT_ASSERTED')
