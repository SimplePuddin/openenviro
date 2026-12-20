"""Finite alternatives for an approved biological receiver, in real start-year EUR.

The city remains authoritative for physical flows. This read-only overlay replaces
the price basis, never adds a second copy of the original operating account.
"""
from decimal import Decimal as D, localcontext
import re

from bounds import fields, need
from bridge import digest
from buyer_impact import _checked
from city_desk import pack, snapshot
from routing_evidence import replay_document, val
from split_service import LIMITS, _amount, _annual, _context, _divide, _options
from tail_evidence import replay_tail


SHARES = (0, 25, 50, 75, 100)
BOUNDS = dict(rate=100, budget=10**12, capital=10**7, fixed=10**9, compostCost=10**6,
              adCost=10**6, disposal=10**6, digestate=10**6, sale=10**6, power=100,
              stress=100, methaneCap=10**12, sideLimit=10**9)
PROCESS = tuple(k for k in LIMITS if k != 'share')


def _settings(raw, count):
    fields(raw, ' '.join(('horizon', *BOUNDS, *PROCESS)))
    periods = raw['horizon']
    need(type(periods) is str and re.fullmatch('[1-9][0-9]{0,2}', periods)
         and int(periods) <= count, 'input:horizon')
    values = {}
    for name, limit in BOUNDS.items():
        v = raw[name]
        need(type(v) is str and re.fullmatch(r'(?:0|[1-9][0-9]{0,12})(?:\.[0-9]{1,6})?', v)
             and D(v) <= limit, 'input:'+name)
        values[name] = D(v)
    process = _options(dict(share='0', **{k: raw[k] for k in PROCESS}))
    return int(periods), values, process


def _physical(row, terms):
    """Retain conditional amounts even when a plan has no admissible cost."""
    ad = row['ad']
    year = {k: row[k] for k in ('year', 'accepted', 'diverted', 'compost', 'common',
                                'sold', 'netElectric', 'closing', 'remaining', 'designMargin')}
    year.update(volume=ad['volume'], emitted=ad['emitted'], cake=ad['cake'], liquid=ad['liquid'],
                side=ad['sideMass'], flags=row['flags'].copy(), networkLimits=row['networkLimits'],
                costs=None)
    excess = dict(adCapacity=row['spill'], reactor=-row['reactorMargin'], cake=row['cakeOpen'],
                  liquid=row['liquidOpen'], full=-row['remaining'], reserve=-row['designMargin'])
    for key, quantity, ceiling in [('methane', 'emitted', 'methaneCap'), ('side', 'side', 'sideLimit')]:
        delta = D(str(year[quantity])) - terms[ceiling]
        if delta > 0:
            year['flags'].append(key)
            excess[key] = _amount(delta)
    return year, excess


def _cash(year, terms, installed, period):
    """Value net power once. Only exported electricity is exposed to the cut."""
    def q(k):
        return D(str(year[k]))
    fixed = terms['fixed'] if installed else D(0)
    processing = q('compost')*terms['compostCost'] + q('diverted')*terms['adCost']
    disposal = q('common')*terms['disposal']
    digestate = (q('cake')+q('liquid'))*terms['digestate']
    sales = q('sold')*terms['sale']
    electric = q('netElectric')*terms['power']
    stressed = electric - max(D(0), electric)*terms['stress']/100
    before_power = fixed + processing + disposal + digestate - sales
    base, stress = before_power-electric, before_power-stressed
    factor = (1 + terms['rate']/100)**(-period)
    return dict(fixed=fixed, processing=processing, disposal=disposal, digestate=digestate,
                sales=sales, electric=electric, stressElectric=stressed, base=base, stress=stress,
                factor=factor, pvBase=base*factor, pvStress=stress*factor)


def _screen(share, rows, terms):
    years, blocks = [], {}
    for row in rows:
        year, excess = _physical(row, terms)
        years.append(year)
        for code in year['flags']:
            blocks.setdefault(code, dict(code=code, year=year['year'], excess=excess.get(code)))
    volume = max(y['volume'] for y in years)
    capital = D(str(volume))*terms['capital']
    if capital > terms['budget']:
        blocks['budget'] = dict(code='budget', year=None, excess=_amount(capital-terms['budget']))
    totals = {k: _amount(sum(D(str(y[k])) for y in years))
              for k in ('common', 'emitted', 'netElectric', 'sold', 'diverted')}
    plan = dict(share=share, volume=volume, capex=_amount(capital), feasible=not blocks,
                violations=list(blocks.values()), years=years, base=None, stress=None,
                regret=None, **totals)
    if not blocks:
        base = stress = capital
        for t, year in enumerate(years, 1):
            cash = _cash(year, terms, volume > 0, t)
            year['costs'] = {k: _amount(v) for k, v in cash.items()}
            base += cash['pvBase']
            stress += cash['pvStress']
        plan.update(base=base, stress=stress)
    return plan


def _rank(plans):
    # Compare unrounded present costs. No probabilities or composite ESG score.
    viable = [p for p in plans if p['feasible']]
    if not viable:
        return dict(base=None, stress=None, regret=None)
    def best(metric):
        return min(viable, key=lambda p: (p[metric], p['share']))
    base, stress = best('base'), best('stress')
    for p in viable:
        p['regret'] = max(p['base']-base['base'], p['stress']-stress['stress'])
    winners = dict(base=base['share'], stress=stress['share'], regret=best('regret')['share'])
    for plan in viable:
        for key in winners:
            plan[key] = _amount(plan[key])
    return winners


def evaluate(desk, q):
    return solve(desk, q)[0]


def solve(desk, q, focus=None):
    """Expose the matching annual ledger to read-only reports in the same solve."""
    ledger = None
    fields(q, 'op id revision basis settings')
    book = desk.current(q['id'], q['revision'])
    view = book['current']
    need('plant' in view, 'plant')
    state = snapshot(view)
    info = _context(view, state, digest(pack(book)))
    need(q['op'] == 'investment' and q['basis'] == info['basis'], 'conflict')
    count, terms, process = _settings(q['settings'], len(info['years']))
    plans = []
    with localcontext() as ctx:
        ctx.prec = 90
        # Check the whole approval first, then settle inventory from year one
        # through the declared horizon. No capacity or sales from later years.
        base = _checked(view, replay_document(state['doc'])['annual'])[:count]
        feed = replay_tail({k: v for k, v in state.items() if k != 'plant'})[:count]
        gate = state['routing']['sites']['ABCDEF'.index(info['gate'])]
        for share in SHARES:
            cfg = dict(process, share=D(share))
            compost, ad = _divide(state, feed, cfg, info['days'])
            rows = [_annual(y, y['generated']*val(gate['share'])/100, b, p, a, cfg)
                    for y, b, p, a in zip(feed, base, compost, ad['years'], strict=True)]
            need([r['year'] for r in rows] == info['years'][:count], 'invalidFeed')
            if share == focus:
                ledger = rows
            plans.append(_screen(share, rows, terms))
        winners = _rank(plans)
    info.update(schema='oe-investment/1', scenario='SYNTHETIC_SCREENING', projectWritten=False,
                settings=q['settings'].copy(), plans=plans, winners=winners, endYear=feed[-1]['year'],
                units=dict(money='EUR', mass='wet t', side='t equivalents', energy='kWh',
                           gas='dry Nm3 CH4', space='m3', capital='EUR/m3', power='EUR/kWh',
                           rates='%', capacity='wet t/operating day'),
                sources={k: state[k]['source'] for k in ('routing', 'flow', 'tail', 'plant')},
                assumptions=dict(priceYear=info['firstYear'], process=ad['assumptions'],
                                 currency='REAL_EUR', timing='PEAK_VOLUME_UP_FRONT_END_YEAR_FLOWS',
                                 physicalModel='oe-feed-split/1', objectives='MIN_COST_MIN_MAX_REGRET',
                                 shareGrid=list(SHARES), tie='LOWEST_SHARE', risk='EXPORT_PRICE_CUT_ONLY',
                                 priceBasis='INDEPENDENT_SCREENING_RATES_REPLACE_CITY_AMOUNTS',
                                 includes='PROCESS_WATER_HEAT_SIDE_TREATMENT_IN_PROCESS_RATE',
                                 excludes='UPSTREAM_FIXED_FLOWS_TAX_FINANCING_TERMINAL_CREDITS_AND_LCA',
                                 externalAcceptance='NOT_ASSERTED'))
    return info, ledger
