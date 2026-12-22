"""Choose one fixed outlet arrangement before the electricity price is known.

All regrets share the same two unrestricted, physically feasible cost minima.
A no-purchase alternative uses the existing outlet and still pays its tariff.
"""
from fractions import Fraction as F

from bounds import need
from reservation_timing import prepare_windows
from split_service import _amount


MARKETS = ('base', 'stress')


def _alternatives(current, full, prices, full_fee, windows, fees):
    """Keep all tied starts. A higher fee for identical flows loses in both cases."""
    contracts = []
    for share, invoice in current.items():
        contracts.append(('current', share, invoice, F(0), [], 1))
    for share, invoice in full.items():
        contracts.append(('full', share, invoice, full_fee, [], 1))
        dates = [(w['start'], f) for w, f in zip(windows, fees, strict=True)
                 if any(p['share'] == share and p['feasible'] for p in w['plans'])]
        if not dates:
            continue
        for kind in ('annual', 'upfront'):
            lowest = min(f[kind] for _, f in dates)
            starts = [y for y, f in dates if f[kind] == lowest]
            contracts.append((kind, share, invoice, lowest, starts, len(dates)))
    for kind, share, (cash, tonnes), fee, starts, count in contracts:
        for tariff, price in prices.items():
            cost = {mode: cash[mode]+tonnes*price+fee for mode in MARKETS}
            yield (dict(contract=kind, share=share, tariff=tariff, fee=_amount(fee),
                        starts=starts, eligible=count), cost)


def _compare(current, full, prices, full_fee, windows, fees):
    choices = list(_alternatives(current, full, prices, full_fee, windows, fees))
    best = {m:min((cost[m] for _, cost in choices), default=None) for m in MARKETS}
    groups = dict(current=None, reserved=None)
    ranked = []
    for option, cost in choices:
        diff = {m:cost[m]-best[m] for m in MARKETS}
        worst = max(diff.values())
        need(min(diff.values()) >= 0, 'reprice')
        group = 'current' if option['contract'] == 'current' else 'reserved'
        if groups[group] is None or worst < groups[group]:
            groups[group] = worst
        ranked.append((worst, group, dict(**option,
            cost={m:_amount(v) for m,v in cost.items()}, regret={m:_amount(v) for m,v in diff.items()},
            worst=_amount(worst), binding=[m for m in MARKETS if diff[m] == worst])))
    minimum = min((v for v in groups.values() if v is not None), default=None)
    # Determine every tie on exact costs before converting amounts for display.
    rows = [dict(**row, winner=worst == minimum, groupBest=worst == groups[group])
            for worst, group, row in sorted(ranked, key=lambda item:item[0])]
    def amount(value):
        return None if value is None else _amount(value)
    return dict(minima={m:amount(v) for m,v in best.items()}, minimum=amount(minimum),
                withoutReservation=amount(groups['current']), withReservation=amount(groups['reserved']),
                evaluated=sum(row['eligible'] for row in rows), rows=rows)


def analyze(desk, q):
    (inputs, first, last, length, extra, windows, current, full, prices, full_fee,
     fees) = prepare_windows(desk, q, 'outlet-regret')
    return dict(schema='oe-outlet-regret/1', inputs=inputs, term=q['term'].copy(),
                firstYear=first, endYear=last, length=length, extra=_amount(extra),
                criterion='MINIMAX_REGRET_REAL_EUR', timing='REAL_EUR_UPFRONT_T0_OR_YEAR_END',
                **_compare(current, full, prices, full_fee, windows, fees),
                projectWritten=False, externalAcceptance='NOT_ASSERTED')
