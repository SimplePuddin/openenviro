"""Compare complete windows of one length. Keep prices and one share fixed per plan."""
from fractions import Fraction as F

from bounds import fields, need
from reservation import _best, prepare
from reservation_term import _terms
from split_service import _amount


def _coverage(plan, flows, first, primary, old, extra, length, stream):
    # Every positive demand for extra capacity must lie inside the window.
    # The added tonnes used by a feasible plan are therefore invariant to start.
    blocked = [v for v in plan['violations'] if v['code'] != stream]
    demand = []
    for i, (year, generated) in enumerate(flows):
        need(year == first+i, 'conflict')
        above = F(generated)-primary-old
        if above > 0:
            demand.append((year, above))
    excess = next(((year, v-extra) for year, v in demand if v > extra), None)
    used = sum(v for _, v in demand)
    last = flows[-1][0]

    def check(start):
        end = start+length-1
        gap = excess
        if demand and demand[0][0] < start:
            gap = demand[0]
        elif demand and demand[-1][0] > end:
            tail = next(item for item in demand if item[0] > end)
            if gap is None or gap[0] >= tail[0]:
                gap = tail
        ok = not blocked and gap is None
        return dict(share=plan['share'], feasible=ok, blocked=blocked,
                    firstGap=gap[0] if gap else None, shortfall=_amount(gap[1]) if gap else 0,
                    unused=_amount(extra*length-used) if ok else None,
                    idleYears=length-len(demand) if ok else None)
    return [check(start) for start in range(first, last-length+2)]


def _rank(windows, current, full, prices, mode, full_fee, fees):
    baseline = {}
    for key, plans, fee in [('current', current, 0), ('full', full, full_fee)]:
        cost, plan = _best(plans, prices, mode)
        if plan is not None:
            baseline[key] = cost+fee
    reference = min(baseline, key=baseline.get, default=None)
    totals = {'annual': {}, 'upfront': {}}
    for window, payments in zip(windows, fees, strict=True):
        allowed = {p['share']: full[p['share']] for p in window['plans'] if p['feasible']}
        cost, plan = _best(allowed, prices, mode)
        if plan is None:
            window['markets'][mode] = None
            continue
        amounts = {}
        for kind, fee in payments.items():
            total = cost+fee
            totals[kind][window['start']] = total
            amounts[kind] = dict(total=_amount(total), saving=_amount(baseline[reference]-total))
        window['markets'][mode] = dict(**plan, **amounts)
    best = {}
    for kind, costs in totals.items():
        minimum = min(costs.values(), default=None)
        best[kind] = [year for year, total in costs.items() if total == minimum]
    lowest = min((v for group in totals.values() for v in group.values()), default=None)
    winners = [kind for kind, costs in totals.items() if lowest in costs.values()]
    return dict(reference=reference, referenceCost=_amount(baseline[reference]) if reference else None,
                starts=best, winners=winners, minimum=None if lowest is None else _amount(lowest))


def prepare_windows(desk, q, operation):
    """Build the approved study once. Retain exact charges for either comparison."""
    fields(q, 'op id revision basis recovery settings focus outlet freight ranges review offer term')
    need(q['op'] == operation, 'report')
    start, end, annual, upfront = _terms(q['term'])
    inputs = {k: v for k, v in q.items() if k not in ('op', 'term')}
    flows = {}
    study, _, fee, extra, current, full, prices = prepare(
        desk, dict(inputs, op='outlet-reservation'), quantities=flows)
    delivery = study['proposed']['quotes']['delivered']
    first, last = delivery['firstYear'], delivery['endYear']
    need(first <= start <= end <= last, 'input:term')
    length = end-start+1
    stream = q['outlet']['stream']
    primary, old = F(q['settings'][stream+'Limit']), F(q['outlet']['capacity'])
    by_share = []
    for plan in delivery['plans']:
        series = flows[plan['share']]
        need(len(series) == last-first+1, 'conflict')
        by_share.append(_coverage(plan, series, first, primary, old, extra, length, stream))

    # End-of-year fees retain the original valuation clock for every shift.
    rate = F(q['settings']['rate'])/100
    cumulative = [F(0)]
    for i in range(1, last-first+2):
        cumulative.append(cumulative[-1]+(1+rate)**-i)
    windows, fees = [], []
    for i, plans in enumerate(zip(*by_share, strict=True)):
        eligible = {p['share'] for p in plans if p['feasible']}
        need(current.keys() <= eligible <= full.keys(), 'reprice')
        present = annual*(cumulative[i+length]-cumulative[i])
        fees.append(dict(annual=present, upfront=upfront))
        windows.append(dict(start=first+i, end=first+i+length-1, annualPV=_amount(present),
                            plans=list(plans), markets={}))
    need(len(windows) == last-first-length+2, 'conflict')
    return inputs, first, last, length, extra, windows, current, full, prices, fee*cumulative[-1], fees


def analyze(desk, q):
    (inputs, first, last, length, extra, windows, current, full, prices, full_fee,
     fees) = prepare_windows(desk, q, 'outlet-timing')
    upfront = fees[0]['upfront']
    markets = {mode: _rank(windows, current, full, prices, mode, full_fee, fees)
               for mode in ('base', 'stress')}
    return dict(schema='oe-outlet-timing/1', inputs=inputs, term=q['term'].copy(),
                firstYear=first, endYear=last, length=length, extra=_amount(extra),
                timing='REAL_EUR_UPFRONT_T0_OR_YEAR_END', upfrontPV=_amount(upfront),
                markets=markets, windows=windows, projectWritten=False, externalAcceptance='NOT_ASSERTED')
