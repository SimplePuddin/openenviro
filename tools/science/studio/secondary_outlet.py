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


def _spec(outlet):
    fields(outlet, 'stream destination treatment source capacity price')
    stream = outlet['stream']
    need(stream in ('cake', 'liquid'), 'input:stream')
    for key in ('destination', 'treatment', 'source'):
        value = outlet[key]
        need(type(value) is str and 0 < len(value) <= 100 and value == value.strip()
             and value.isprintable(), 'input:'+key)
    for key, limit in [('capacity', LIMITS[stream+'Limit']), ('price', BOUNDS['digestate'])]:
        value = outlet[key]
        need(type(value) is str and re.fullmatch(r'(?:0|[1-9][0-9]{0,12})(?:\.[0-9]{1,6})?', value)
             and D(value) <= limit, 'input:'+key)
    return stream, D(outlet['capacity']), D(outlet['price'])


def _compare(plan, terms, stream, limit, capacity, price):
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


def evaluate(desk, q):
    """Rebuild the exact approved copy and all alternatives, never client results."""
    fields(q, 'op id revision basis recovery settings focus outlet')
    need(q['op'] == 'secondary-outlet' and type(q['focus']) is int and q['focus'] in SHARES, 'report')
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
        query = {k: q[k] for k in ('id', 'revision', 'basis', 'settings')}
        study, _ = solve(desk, dict(op='investment', **query))
        need(study['recovery'] == q['recovery'], 'conflict')
        plans, years = [], None
        for plan in study['plans']:
            item, ledger = _compare(plan, terms, stream, limit, capacity, price)
            plans.append(item)
            if item['share'] == q['focus']:
                years = ledger
        winners = _rank(plans)
    need(years and digest(pack(desk.current(q['id'], q['revision']))) == q['recovery'], 'conflict')
    return dict(schema='oe-secondary-outlet/1', id=study['id'], revision=study['revision'],
                basis=study['basis'], recovery=study['recovery'], settings=study['settings'],
                focus=q['focus'], outlet=q['outlet'].copy(), firstYear=study['firstYear'],
                endYear=study['endYear'], projectWritten=False, externalAcceptance='NOT_ASSERTED',
                scenario=study['scenario'], before=study['winners'], winners=winners,
                plans=plans, years=years)
