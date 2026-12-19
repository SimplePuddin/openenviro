"""Rebuild annual stock, disposal and conditional EUR flows from Decimal inputs."""
from decimal import Decimal as D, localcontext
import re

from bounds import fields, need
from flow_evidence import margin
from project_archive import js_trim
from routing_evidence import val


ZERO = D(0)


def _number(raw, key, upper=10**6):
    width = 10 if upper == 10**9 else 7
    syntax = r'(?:[0-9]{1,' + str(width) + r'}(?:[.,][0-9]{1,6})?|[.,][0-9]{1,6})'
    need(type(raw) is str and re.fullmatch(syntax, raw), 'Outlet decimal ' + key)
    amount = val(raw)
    need(0 <= amount <= upper, 'Outlet range ' + key)
    return amount


def validate_outlet(plant):
    need(type(plant) is dict and {'outlet', 'storage', 'distance', 'waterRate', 'buyer'} <= plant.keys()
         and plant['outlet'] in ('common', 'unresolved'), 'Receiver outlet')
    config = dict(outlet=plant['outlet'], buyer=None,
                  storage=_number(plant['storage'], 'storage', 10**9),
                  distance=_number(plant['distance'], 'distance', 100000),
                  waterRate=_number(plant['waterRate'], 'waterRate'))
    b = plant['buyer']
    if b is None:
        return config
    fields(b, 'name source start end quality capacity price')
    for key, length in (('name', 60), ('source', 160)):
        text = b[key]
        need(type(text) is str and text and text == js_trim(text)
             and not re.search(r'[\x00-\x1f\x7f-\x9f\ud800-\udfff\u2028-\u202e\u2066-\u2069]', text)
             and len(text.encode('utf-16-le')) <= 2*length, 'Buyer ' + key)
    need(type(b['quality']) is bool, 'Buyer quality')
    start, end = (_number(b[k], k, 9999) for k in ('start', 'end'))
    need(1 <= start <= end and start == int(start) and end == int(end), 'Buyer calendar')
    config['buyer'] = dict(quality=b['quality'], start=int(start), end=int(end),
                           capacity=_number(b['capacity'], 'capacity', 10**9),
                           price=_number(b['price'], 'price'))
    return config


def _sale(buyer, year, available):
    if buyer is None:
        return 'none', ZERO
    if not buyer['quality']:
        return 'quality', ZERO
    if not buyer['start'] <= year <= buyer['end']:
        return 'closed', ZERO
    if not available:
        return 'empty', ZERO
    if margin(buyer['capacity'], available) < 0:
        return 'limit', buyer['capacity']
    return 'within', available


def _balance(incoming, *outputs, exchange_guard=ZERO):
    need(incoming >= 0 and all(x >= 0 for x in outputs)
         and abs(incoming - sum(outputs)) <= incoming*D('1e-50') + exchange_guard, 'Receiver mass balance')


def settle(routing, tail, baseline, rows, config, *, diverted=None):
    """Substitute the receiver disposition once. Separate estimates from issued totals."""
    need(0 < len(rows) == len(baseline) <= 200, 'Receiver horizon')
    with localcontext() as ctx:
        ctx.prec = max(ctx.prec, 90)
        buyer = config['buyer']
        density = val(tail['density'])
        cover = val(tail['cover'])/100
        reserve = val(tail['reserve'])/100
        space = val(tail['space'])
        occupied_to_date = pending_volume = closing = ZERO
        result = []
        # In the paired study this branch leaves the compost boundary exactly once.
        # The caller closes its separate digestion ledger. No network price is issued.
        branches = [ZERO]*len(rows) if diverted is None else diverted
        for q, row, branch in zip(baseline, rows, branches, strict=True):
            need(branch >= ZERO and (diverted is None or q['total'] is None), 'Receiver scope')
            year = row['year']
            need(type(year) is int and 1 <= year <= 9999 and year == q['year']
                 and (not result or year == result[-1]['year']+1), 'Receiver year binding')
            opening = closing
            available = opening + row['product']
            sale, sold = _sale(buyer, year, available)
            surplus = available - sold
            overflow = max(ZERO, margin(surplus, config['storage']))
            closing = surplus - overflow
            rejects = row['screen'] + overflow
            returned = rejects if config['outlet'] == 'common' else ZERO
            open_mass = rejects - returned
            common = q['common'] + returned
            unresolved = q['unresolved'] + open_mass
            _balance(available, sold, closing, overflow)
            # Only a water exchange within the receiver's equality guard
            # may disappear. It cannot account for an inventory mismatch.
            guard = max(row['water'], row['productWater']) / 2**49
            _balance(q['accepted'] + row['addition'], row['loss'], row['removed'], row['screen'],
                     row['product'], exchange_guard=guard)
            _balance(q['generated'] + opening + row['addition'], q['received'], q['otherProducts'],
                     common, unresolved, branch, row['loss'], row['removed'], sold, closing, exchange_guard=guard)

            waste = common/density
            occupied = waste + waste*cover
            occupied_to_date += occupied
            pending_volume += unresolved*(1+cover)/density
            remaining = margin(space, occupied_to_date)
            design = margin(space, occupied_to_date*(1+reserve))
            stress = margin(space, (occupied_to_date+pending_volume)*(1+reserve))
            uncertain = pending_volume > 0
            spare = margin(q['margin'], returned)
            flags = [gate for gate in q['flags'] if gate != 'common']
            for tag, capacity in (('common', spare), ('area', row['landMargin']),
                                  ('fan', row['fanMargin']), ('energy', row['powerMargin'])):
                if capacity < 0:
                    flags.append(tag)
            status = ('over' if flags else 'full' if remaining < 0 else 'unresolved' if uncertain
                      else 'ok' if q['generated'] or opening else 'empty')

            revenue = sold*buyer['price'] if buyer else ZERO
            water = row['addition']*config['waterRate']
            haul = returned*config['distance']*val(routing['freight'])
            disposal = returned*val(routing['rate'])
            total = net = delta = None
            if status == 'ok' and q['total'] is not None:
                # Reprice the changed legs as a single marginal unit charge.
                extra = water + returned*(val(routing['rate']) + config['distance']*val(routing['freight']))
                total = q['total'] + water + haul + disposal
                net = margin(total, revenue)
                delta = margin(extra, revenue)
            result.append(dict(row, opening=opening, available=available, sold=sold, closing=closing,
                               overflow=overflow, returned=returned, open=open_mass, common=common,
                               unresolved=unresolved, margin=spare, occupied=occupied, cumulative=occupied_to_date,
                               remaining=remaining, designMargin=design, stressMargin=stress, uncertain=uncertain,
                               flags=flags, sale=sale, status=status, revenue=revenue, waterCost=water, haul=haul,
                               disposal=disposal, baseline=q['total'], total=total, net=net, delta=delta))
        return result
