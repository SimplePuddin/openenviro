"""Replay a compost receiver and its stock ledger from OE-CITY/5 inputs alone."""
import csv
from decimal import Decimal as D, localcontext
from io import StringIO
from math import isfinite
import re

from bounds import fields, need
from city_format import read_history
from flow_evidence import margin
from outlet_evidence import settle, validate_outlet
from routing_evidence import sha, val
from tail_evidence import replay_tail
from project_archive import js_trim


PROCESS = dict(
    feed='accepted_wet_t', dry='feed_dry_t', water='feed_water_t', bio='biodegradable_dry_t',
    loss='apparent_dry_loss_t', retained='retained_dry_t', gross='gross_wet_t',
    productWater='gross_water_t', addition='added_water_t', removed='removed_water_t',
    screen='screen_reject_t', product='product_wet_t', activeVolume='active_m3',
    curingVolume='curing_m3', activeCount='active_windrows', curingCount='curing_windrows',
    area='required_m2', landMargin='land_margin_m2', chon='oxidized_chon_t',
    oxygen='oxygen_demand_t', co2='proxy_co2_t', nh3='proxy_nh3_t', reaction='reaction_water_t',
    air='design_air_m3', hourly='air_m3_per_h', fanMargin='fan_margin_m3_per_h',
    kwh='blower_kwh', budget='secondary_budget_kwh', powerMargin='budget_margin_kwh')
MARKET = dict(
    opening='opening_t', available='available_t', sold='sold_t', closing='closing_t',
    overflow='overflow_t', returned='returned_t', open='open_t', common='network_disposal_t',
    unresolved='network_unresolved_t', margin='disposal_margin_t', occupied='occupied_m3',
    cumulative='cumulative_m3', remaining='remaining_m3', designMargin='design_margin_m3',
    stressMargin='all_disposal_margin_m3', revenue='pickup_revenue_eur',
    waterCost='added_water_eur', haul='return_haul_eur', disposal='return_disposal_eur',
    baseline='downstream_baseline_eur', total='network_eur', net='net_eur', delta='change_eur')
OPS = ('plant-process', 'plant-market')
ZERO = D(0)


def _settings(p, tail):
    limits = dict(loss=100, moisture=100, screen=100, density=100, active=365, cure=365,
                  reduction=100, support=100, base=10000, top=10000, height=10000,
                  length=10000, aisle=10000, end=10000, land=10**9, oxygen=100,
                  airDensity=100, factor=100, hours=24, fan=10**9, specific=10**6)
    fields(p, 'version kind source receiver gate storage outlet distance waterRate buyer ' + ' '.join(limits))
    need(type(p['version']) is int and p['version'] == 1 and p['kind'] in ('declared', 'synthetic')
         and p['gate'] == tail['gate'] and p['receiver'] == tail['receiver'], 'Compost receiver identity')
    # The linked receiver name was checked by replay_tail.
    s = p['source']
    need(type(s) is str and s and s == js_trim(s) and len(s.encode('utf-16-le')) <= 320
         and not re.search(r'[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]', s), 'Compost source')
    n = {}
    for key, upper in limits.items():
        s = p[key]
        size = '10' if upper == 10**9 else '7'
        need(type(s) is str and re.fullmatch(r'(?:[0-9]{1,'+size+r'}(?:[.,][0-9]{1,6})?|[.,][0-9]{1,6})', s),
             'Compost decimal '+key)
        x = val(s)
        need(0 <= x <= upper, 'Compost range '+key)
        if key in ('active', 'cure'):
            need(x == int(x), 'Compost duration '+key)
        n[key] = x
    need(all(n[k] > 0 for k in ('active', 'density', 'base', 'height', 'length', 'oxygen', 'airDensity', 'hours'))
         and n['factor'] >= 1 and n['top'] <= n['base'] and n['moisture'] < 100, 'Compost bounds')
    return n


def _balance(left, right, label):
    # Relative only, including trace quantities. Equality guards can discard a few ulps.
    need(abs(left-right) <= max(abs(left), abs(right))*D('1e-14'), 'Compost balance '+label)


def _windrows(required, volume):
    # Only a small positive excess of an integer count needs the core snap rule.
    ratio = required / volume
    whole = int(ratio)
    tolerance = min(D('1e-9'), max(D(1), ratio) / 2**49)
    if ratio > whole and (not whole or ratio-whole > tolerance):
        whole += 1
    return D(whole)


def _pad(n, feed, days):
    throughput = feed / (n['density'] * days)
    active = throughput*n['active']
    curing = throughput*n['cure']*(100-n['reduction'])/100
    volume = n['height']*n['length']*(n['top']+n['base'])/2
    a, c = _windrows(active, volume), _windrows(curing, volume)
    need(a+c < 2**53, 'Windrow count exceeds model limits')
    area = (a+c)*(n['base']+n['aisle'])*(n['length']+2*n['end'])*(100+n['support'])/100
    return dict(activeVolume=active, curingVolume=curing, activeCount=a, curingCount=c,
                area=area, landMargin=margin(n['land'], area))


def _aeration(n, elements, fraction, days, budget):
    # Annual tonnes divided by atomic mass give thousands of kmol. Balance oxygen
    # atoms after assigning all oxidized C to CO2 and N to NH3. This signed
    # reaction-water account is independent of the apparent wet-product balance.
    carbon, hydrogen, bound_oxygen, nitrogen = (x*fraction for x in elements)
    chon = carbon+hydrogen+bound_oxygen+nitrogen
    c, h = carbon/D('12.01'), hydrogen/D('1.008')
    o, atom_n = bound_oxygen/16, nitrogen/D('14.01')
    oxygen = margin(4*c+h, 3*atom_n+2*o)*8
    need(oxygen >= 0, 'Negative compost oxygen demand')
    co2 = carbon + 32*c
    nh3 = nitrogen + D('3.024')*atom_n
    reaction = margin(h, 3*atom_n)*D('9.008')
    _balance(chon+oxygen, co2+nh3+reaction, 'CHON')
    air = oxygen*100000*n['factor'] / (n['oxygen']*n['airDensity'])
    hourly = air / (days*n['hours'])
    kwh = air*n['specific']/1000
    return dict(chon=chon, oxygen=oxygen, co2=co2, nh3=nh3, reaction=reaction, air=air,
                hourly=hourly, fanMargin=margin(n['fan'], hourly), kwh=kwh, budget=budget,
                powerMargin=margin(budget, kwh))


def _process(n, year, days):
    feed = year['accepted']
    mix = year['bins'][0]
    water, dry, bio = mix[1], mix[2], mix[10]
    _balance(feed, water+dry, 'accepted feed')
    need(all(x >= 0 for x in mix), 'Negative compost input')
    _balance(dry, sum(mix[3:10]), 'dry elements and remainder')
    _balance(dry, bio+mix[11], 'biodegradable partition')
    loss = bio*n['loss']/100
    retained = dry-loss
    product_water = retained*n['moisture']/(100-n['moisture'])
    gross = retained+product_water
    exchange = margin(water, product_water)
    addition, removed = max(ZERO, -exchange), max(ZERO, exchange)
    product = gross*(100-n['screen'])/100
    screen = gross-product
    _balance(feed+addition, product+screen+loss+removed, 'wet mass')
    fraction = loss/dry if dry else ZERO
    return dict(year=year['year'], feed=feed, dry=dry, water=water, bio=bio, loss=loss,
                retained=retained, gross=gross, productWater=product_water, addition=addition,
                removed=removed, screen=screen, product=product, **_pad(n, feed, days),
                **_aeration(n, mix[3:7], fraction, days, year['kwh']))


def replay_plant(current):
    """Reconstruct the receiver, then settle product ownership and charges in year order."""
    fields(current, 'doc facility routing flow tail plant')
    p, tail = current['plant'], current['tail']
    with localcontext() as ctx:
        ctx.prec = 90
        baseline = replay_tail({k: v for k, v in current.items() if k != 'plant'})
        n = _settings(p, tail)
        config = validate_outlet(p)
        days = val(tail['days'])
        rows = [_process(n, y, days) for y in baseline]
        return settle(current['routing'], tail, baseline, rows, config)


def header(op):
    need(op in OPS, 'Unknown compost export')
    columns = list(PROCESS.values()) if op == 'plant-process' else [
        *MARKET.values(), 'status', 'sale', 'limits', 'uncertain']
    return ['year', 'gate', *columns, 'revision', 'price_year', 'recovery_sha256']


def _identity(state, card):
    return [str(state['doc']['revision']), state['routing']['priceYear'], sha(card)]


def _labels(y, op):
    if op == 'plant-process':
        return []
    need(type(y['uncertain']) is bool and type(y['flags']) is list, 'Compost disposition')
    return [y['status'], y['sale'], '|'.join(y['flags']), str(int(y['uncertain']))]


def export_plant(view, card, op):
    out = StringIO(newline='')
    writer = csv.writer(out)
    writer.writerow(header(op))
    study = view['plantStudy']
    need(study['model'] == 'compost-receiver-v1' and type(study['revision']) is int
         and study['revision'] == view['doc']['revision'],
         'Stale compost study')
    keys = PROCESS if op == 'plant-process' else MARKET
    identity = _identity(view, card)
    for y in study['years']:
        writer.writerow([y['year'], view['plant']['gate'], *(y[k] for k in keys),
                         *_labels(y, op), *identity])
    raw = out.getvalue().encode('ascii')
    verify_plant(card, raw, op)
    return raw


def _compare(cell, expected, key, year):
    label = f'Compost replay {year} {key}'
    if expected is None:
        need(cell == '', label)
        return
    if key in ('activeCount', 'curingCount'):
        need(cell == str(int(expected)), label)
        return
    need(len(cell) <= 32 and re.fullmatch(r'-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:e[+-]?[0-9]{1,3})?', cell),
         label)
    x = D(cell)
    need(isfinite(float(x)) and (not x or float(x) != 0)
         and (x == 0) == (expected == 0) and (x < 0) == (expected < 0)
         and abs(x-expected) <= abs(expected)*D('1e-10'), label)


def verify_plant(card, raw, op):
    columns = header(op)
    current = read_history(card)['current']
    years = replay_plant(current)
    keys = PROCESS if op == 'plant-process' else MARKET
    gate = current['plant']['gate']
    identity = _identity(current, card)
    need(0 < len(raw) <= 4*1024*1024 and raw.endswith(b'\r\n')
         and raw.count(b'\r\n') == len(years)+1 and b'"' not in raw, 'Compost CSV shape')
    lines = raw.decode('ascii').split('\r\n')
    need(lines[0] == ','.join(columns), 'Compost CSV header')
    for line, y in zip(lines[1:-1], years, strict=True):
        row = line.split(',')
        need(len(row) == len(columns) and row[:2] == [str(y['year']), gate]
             and row[2+len(keys):] == [*_labels(y, op), *identity], 'Compost row binding '+str(y['year']))
        for cell, key in zip(row[2:2+len(keys)], keys, strict=True):
            _compare(cell, y[key], key, y['year'])
    return dict(status='PASS', revision=current['doc']['revision'], years=len(years), rows=len(years),
                gate=gate, recovery=identity[-1], sha256=sha(raw), scientificAcceptance='NOT_ASSERTED')
