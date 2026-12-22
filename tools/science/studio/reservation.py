"""Value one real annual payment for extra capacity at the same outlet.

No booking in the current case. The proposal is paid in full every year,
including idle years. Existing limits and the initial capital test stay in force.
"""
from datetime import date
from fractions import Fraction as F
import re

from bounds import fields, need
from investment_service import BOUNDS
from outlet_needs import analyze as needs
from secondary_outlet import _number, _text
from split_service import _amount


def _offer(raw):
    fields(raw, 'annual date source')
    _text(raw, 'source')
    stamp = raw['date']
    need(type(stamp) is str and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', stamp), 'input:date')
    try:
        date.fromisoformat(stamp)
    except ValueError as exc:
        raise ValueError('input:date') from exc
    fee = _number(raw, 'annual', BOUNDS['fixed'])
    need(re.fullmatch(r'[0-9]+(?:\.[0-9]{1,2})?', raw['annual']), 'input:annual')
    return F(fee)


def _best(plans, prices, market):
    """Minimize full present cost. Break exact ties by share, then delivered."""
    choices = [(cash[market]+wet*price, share, tariff)
               for share, (cash, wet) in plans.items() for tariff, price in prices.items()]
    if not choices:
        return None, None
    cost, share, tariff = min(choices)
    return cost, dict(share=share, tariff=tariff, cost=_amount(cost))


def _compare(current, expanded, prices, market, fee, factor):
    old, before = _best(current, prices, market)
    new, after = _best(expanded, prices, market)
    result = dict(current=before, proposed=after, includingFee=None, breakEven=None,
                  ceiling=None, saving=None, decision='unavailable')
    if new is None:
        return result
    result['includingFee'] = _amount(new+fee*factor)
    if old is None:
        result['decision'] = 'no-comparator'
        return result
    # Increasing capacity cannot remove any eligible option or alter the
    # charges on that option. A negative gross saving is an invariant failure.
    need(old >= new, 'reprice')
    limit = (old-new)/factor
    saving = old-new-fee*factor
    cents = (limit*100)//1
    result.update(breakEven=_amount(limit), ceiling=f'{cents//100}.{cents%100:02d}',
                  saving=_amount(saving), decision='reserve' if saving > 0 else 'keep' if saving < 0 else 'tie')
    return result


def prepare(desk, q, *, quantities=None):
    fields(q, 'op id revision basis recovery settings focus outlet freight ranges review offer')
    need(q['op'] == 'outlet-reservation', 'report')
    fee = _offer(q['offer'])
    fields(q['review'], 'capacity source')
    inputs = {k: v for k, v in q.items() if k not in ('op', 'offer')}
    collected = []
    study = needs(desk, dict(inputs, op='outlet-needs'), pricing=collected, quantities=quantities)
    d = study['baseline']['quotes']['delivered']
    increment = F(q['review']['capacity']) - F(d['outlet']['capacity'])
    need(increment > 0, 'input:capacity')
    current, expanded = collected
    need(all(expanded.get(k) == val for k, val in current.items()), 'reprice')
    freight = q['freight']
    prices = dict(delivered=F(q['outlet']['price']),
                  split=F(freight['gate'])+F(freight['km'])*F(freight['rate']))
    return study, inputs, fee, increment, current, expanded, prices


def analyze(desk, q):
    study, inputs, fee, increment, current, expanded, prices = prepare(desk, q)
    d = study['baseline']['quotes']['delivered']
    rate = F(d['settings']['rate'])/100
    years = []
    factor = F(0)
    for period, year in enumerate(range(d['firstYear'], d['endYear']+1), 1):
        weight = (1+rate)**(-period)
        factor += weight
        years.append(dict(year=year, factor=_amount(weight), present=_amount(weight*fee)))
    need(len(years) == int(q['settings']['horizon']), 'report')
    markets = {}
    for market in ('base', 'stress'):
        markets[market] = {key: _compare(current, expanded, quotes, market, fee, factor)
                           for key, quotes in [('best', prices), ('delivered', {'delivered': prices['delivered']}),
                                               ('split', {'split': prices['split']})]}
    return dict(schema='oe-outlet-reservation/1', inputs=inputs, offer=q['offer'].copy(),
                firstYear=d['firstYear'], endYear=d['endYear'], extra=_amount(increment),
                terms='REAL_EUR_EACH_YEAR_END', years=years, factor=_amount(factor),
                present=_amount(fee*factor), markets=markets, projectWritten=False,
                externalAcceptance='NOT_ASSERTED')
