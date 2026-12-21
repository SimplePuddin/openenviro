"""Read-only comparison of one additional annual wet digestate outlet.

The existing investment solver owns all physical outputs. This scenario assigns
only excess cake or excess liquid to a declared treatment destination. It does
not simulate that treatment, validate a contract or award a recovery credit.
"""
from decimal import Decimal as D, localcontext
import re

from bounds import fields, need
from bridge import digest
from city_desk import pack
from investment_service import BOUNDS, SHARES, _cash, _rank, _settings, solve
from split_service import LIMITS, _amount


def _text(data, key):
    value = data[key]
    need(type(value) is str and 0 < len(value) <= 100 and value == value.strip()
         and value.isprintable(), 'input:'+key)


def _number(data, key, limit):
    value = data[key]
    need(type(value) is str and re.fullmatch(r'(?:0|[1-9][0-9]{0,12})(?:\.[0-9]{1,6})?', value)
         and D(value) <= limit, 'input:'+key)
    return D(value)


def _spec(outlet):
    fields(outlet, 'stream destination treatment source capacity price')
    stream = outlet['stream']
    need(stream in ('cake', 'liquid'), 'input:stream')
    for key in ('destination', 'treatment', 'source'):
        _text(outlet, key)
    return stream, _number(outlet, 'capacity', LIMITS[stream+'Limit']), _number(outlet, 'price', BOUNDS['digestate'])


def _freight(data, delivered):
    """One loaded journey per transferred wet tonne. Compare in exact unit prices."""
    fields(data, 'gate km rate source')
    _text(data, 'source')
    gate = _number(data, 'gate', BOUNDS['digestate'])
    km = _number(data, 'km', 100000)
    rate = _number(data, 'rate', 10**6)
    total = gate + km * rate
    need(total <= BOUNDS['digestate'], 'input:splitRate')
    delta = total - delivered
    preferred = 'split' if delta < 0 else 'delivered' if delta > 0 else 'tie'
    crossing, distance = 'finite', None
    if gate > delivered:
        crossing = 'always-delivered'
    elif not rate:
        crossing = 'always-equal' if gate == delivered else 'always-split'
    else:
        distance = _amount((delivered - gate) / rate)
    return (gate, km, rate), dict(splitRate=_amount(total), unitDelta=_amount(delta),
                                 breakEvenKm=distance, crossing=crossing, preferred=preferred)


def _compare(plan, terms, stream, limit, capacity, price, trace=None):
    """Reroute one stream without changing any other constraint or annual flow."""
    ledger = []
    totals = dict.fromkeys(('generated', 'primary', 'secondary', 'unserved', 'pvAdjustment'), D(0))
    original = {v['code']: v for v in plan['violations']}
    blocks = {}
    base = stress = D(str(plan['volume'])) * terms['capital']
    for period, row in enumerate(plan['years'], 1):
        mass = D(str(row[stream]))
        primary = min(mass, limit)
        secondary = min(mass-primary, capacity)
        unserved = mass-primary-secondary
        need(0 <= primary <= mass and 0 <= secondary <= capacity and unserved >= 0 and
             mass == primary+secondary+unserved, 'invalidFeed')
        need((mass > limit) == (stream in row['flags']), 'invalidFeed')
        for code in row['flags']:
            if code != stream:
                blocks.setdefault(code, original[code])
            elif unserved:
                blocks.setdefault(code, dict(code=code, year=row['year'], excess=_amount(unserved)))

        # The original charge already covers all cake and liquid. Replace
        # the old rate only for transferred tonnes, before year-end discount.
        cash = _cash(row, terms, plan['volume'] > 0, period)
        charge = secondary * price
        adjustment = charge - secondary * terms['digestate']
        if trace is not None:
            # Keep exact tonnes and undiscounted costs for the alternate tariff.
            trace.append((row['year'], secondary, cash))
        factor = cash['factor']
        base += (cash['base'] + adjustment) * factor
        stress += (cash['stress'] + adjustment) * factor
        amounts = dict(generated=mass, primary=primary, secondary=secondary, unserved=unserved,
                       pvAdjustment=adjustment*factor)
        for key in totals:
            totals[key] += amounts[key]
        ledger.append(dict(year=row['year'], charge=_amount(charge), adjustment=_amount(adjustment),
                           **{k: _amount(v) for k, v in amounts.items()}))

    if 'budget' in original:
        blocks['budget'] = original['budget']
    if plan['feasible']:
        need(not blocks and (_amount(base), _amount(stress)) == (plan['base'], plan['stress']), 'reprice')
    result = dict(share=plan['share'], wasFeasible=plan['feasible'], feasible=not blocks,
                  violations=list(blocks.values()), base=None, stress=None, regret=None,
                  **{k: _amount(v) for k, v in totals.items()})
    if not blocks:
        result.update(base=base, stress=stress)
    return result, ledger


def _split_price(plan, terms, feasible, trace, delivered, tariff):
    """Replace the original digestate fee on overflow once. Never add to the quote."""
    gate, km, rate = tariff
    base = stress = D(str(plan['volume'])) * terms['capital']
    total_km = total_pv = D(0)
    ledger = []
    for year, tonnes, cash in trace:
        tonne_km = tonnes * km
        receiving = tonnes * gate
        haul = tonne_km * rate
        charge = receiving + haul
        adjustment = charge - tonnes * terms['digestate']
        delta = charge - tonnes * delivered
        factor = cash['factor']
        base += (cash['base'] + adjustment) * factor
        stress += (cash['stress'] + adjustment) * factor
        total_km += tonne_km
        total_pv += delta * factor
        ledger.append(dict(year=year, tonneKm=_amount(tonne_km), gateCharge=_amount(receiving),
                           haulCharge=_amount(haul), splitCharge=_amount(charge), delta=_amount(delta),
                           pvDelta=_amount(delta * factor)))
    return dict(share=plan['share'], feasible=feasible, base=base if feasible else None,
                stress=stress if feasible else None, regret=None, pvDelta=_amount(total_pv),
                tonneKm=_amount(total_km)), ledger


def evaluate(desk, q):
    """Rebuild the approved copy and compare a single delivered quote."""
    fields(q, 'op id revision basis recovery settings focus outlet')
    need(q['op'] == 'secondary-outlet', 'report')
    return _evaluate(desk, q)


def compare_quotes(desk, q):
    """Compare mutually exclusive rates for one destination on identical flows."""
    fields(q, 'op id revision basis recovery settings focus outlet freight')
    need(q['op'] == 'outlet-quotes', 'report')
    return _evaluate(desk, q)


def _evaluate(desk, q, *, with_traces=False, annual=None):
    need(type(q['focus']) is int and q['focus'] in SHARES, 'report')
    stream, capacity, price = _spec(q['outlet'])
    current = desk.current(q['id'], q['revision'])
    need(digest(pack(current)) == q['recovery'], 'conflict')
    view = current['current']
    need('plant' in view, 'plant')
    _, terms, process = _settings(q['settings'], len(view['plantStudy']['years']))
    limit = process[stream+'Limit']
    with localcontext() as ctx:
        ctx.prec = 90
        need(limit+capacity <= LIMITS[stream+'Limit'], 'input:capacity')
        tariff = None
        if 'freight' in q:
            tariff, comparison = _freight(q['freight'], price)
        query = {k: q[k] for k in ('id', 'revision', 'basis', 'settings')}
        study, _ = solve(desk, dict(op='investment', **query))
        need(study['recovery'] == q['recovery'], 'conflict')
        plans, years = [], None
        split_plans, split_years = [], None
        traces = {}
        for plan in study['plans']:
            if annual is not None:
                # Keep each plan's production before either receiver takes material.
                annual[plan['share']] = [(y['year'], D(str(y[stream]))) for y in plan['years']]
            trace = [] if tariff else None
            item, ledger = _compare(plan, terms, stream, limit, capacity, price, trace)
            plans.append(item)
            if item['share'] == q['focus']:
                years = ledger
            if tariff:
                if with_traces:
                    # Retain the solver's annual cash and dispatch before JSON rounding.
                    traces[plan['share']] = (D(str(plan['volume'])) * terms['capital'], trace)
                split, rows = _split_price(plan, terms, item['feasible'], trace, price, tariff)
                split_plans.append(split)
                if item['share'] == q['focus']:
                    split_years = rows
        winners = _rank(plans)
        if tariff:
            split_winners = _rank(split_plans)
    need(years and digest(pack(desk.current(q['id'], q['revision']))) == q['recovery'], 'conflict')
    delivered = dict(schema='oe-secondary-outlet/1', id=study['id'], revision=study['revision'],
                     basis=study['basis'], recovery=study['recovery'], settings=study['settings'],
                     focus=q['focus'], outlet=q['outlet'].copy(), firstYear=study['firstYear'],
                     endYear=study['endYear'], projectWritten=False, externalAcceptance='NOT_ASSERTED',
                     scenario=study['scenario'], before=study['winners'], winners=winners,
                     plans=plans, years=years)
    if not tariff:
        return delivered
    quote = dict(schema='oe-outlet-quotes/1', delivered=delivered, freight=q['freight'].copy(),
                 winners=split_winners, plans=split_plans, years=split_years,
                 projectWritten=False, externalAcceptance='NOT_ASSERTED', **comparison)
    return (quote, terms, traces) if with_traces else quote
