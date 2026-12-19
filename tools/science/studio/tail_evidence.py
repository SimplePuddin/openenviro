"""Verify downstream exports by rebuilding the network from an OE-CITY/4 copy."""
import csv
from decimal import Decimal as D, localcontext
from io import StringIO
from math import isfinite
import re

from bounds import fields, need
from city_format import read_history
from flow_evidence import AMOUNTS, BINS, YEAR, margin, oracle, vector
from routing_evidence import replay_document, sha, val
from project_archive import js_trim


ANNUAL = dict(
    generated='generated_t', received='primary_receiver_t', otherProducts='other_products_t',
    residual='sorting_residual_t', requested='requested_t', direct='direct_t',
    capacity='available_t', moisture='moisture_fraction', cn='carbon_nitrogen_ratio',
    accepted='secondary_receiver_t', refused='quality_refused_t', bypass='bypass_t',
    common='network_disposal_t', unresolved='network_unresolved_t', margin='disposal_margin_t',
    waste='waste_m3', coverVolume='cover_m3', occupied='occupied_m3', cumulative='cumulative_m3',
    remaining='remaining_m3', designMargin='design_margin_m3', stressMargin='all_disposal_margin_m3',
    intake='intake_eur', haul='disposal_haul_eur', disposal='disposal_eur',
    primary='primary_receiver_eur', secondary='secondary_receiver_eur',
    kwh='secondary_kwh', power='secondary_power_eur', total='network_eur',
    baseline='sorting_baseline_eur', delta='change_eur')
WATER = dict(
    initial='initial_storage_m3', rain='precipitation_m3', runoff='runoff_m3',
    evap='actual_et_m3', external='external_m3', stored='final_storage_m3',
    collected='collected_m3', leakage='leakage_m3', capacity='treatment_capacity_m3',
    treated='treated_m3', bypass='bypass_m3', recovered='recovered_m3', concentrate='concentrate_m3',
    codIn='cod_in_kg', codBypass='cod_bypass_kg', codRecovered='cod_recovered_kg',
    codConcentrate='cod_concentrate_kg', codResidual='cod_residual_kg',
    kwh='treatment_kwh', power='treatment_power_eur', total='treatment_eur')
OPS = ('tail-years', 'tail-ledger', 'tail-water')
STREAMS = ('excess', 'reject', 'bypass')
ZERO = D(0)


def header(op):
    need(op in OPS, 'Unknown downstream export')
    if op == 'tail-years':
        columns = ['status', 'reason', 'limits', 'uncertain', *ANNUAL.values()]
    elif op == 'tail-water':
        columns = list(WATER.values())
    else:
        columns = ['row', 'direct_t', 'accepted_t', 'refused_t', 'bypass_t', *AMOUNTS.split()]
    return ['year', 'gate', *columns, 'revision', 'price_year', 'recovery_sha256']


def _rows(years, gate, op):
    """Use positional identifiers so user-entered text never becomes a spreadsheet cell."""
    for y in years:
        start = [str(y['year']), gate]
        if op == 'tail-years':
            need(type(y['uncertain']) is bool, 'Missing disposal confidence')
            labels = [y['status'], y['reason'], '|'.join(y['flags']), str(int(y['uncertain']))]
            yield start + labels, [y[key] for key in ANNUAL]
        elif op == 'tail-water':
            yield start, [y[key] for key in WATER]
        else:
            for i, part in enumerate(y['parts'], 1):
                yield [*start, 'part'+str(i)], [*part, *([None]*12)]
            for name, quantities in zip(BINS, y['bins'], strict=True):
                yield [*start, name], [*([None]*4), *quantities]


def _identity(state, recovery):
    return [str(state['doc']['revision']), state['routing']['priceYear'], sha(recovery)]


def export_tail(view, recovery, op):
    out = StringIO(newline='')
    writer = csv.writer(out)
    writer.writerow(header(op))
    study = view['tailStudy']
    need(study['model'] == 'residual-network-v1' and study['revision'] == view['doc']['revision'],
         'Stale downstream study')
    if op == 'tail-water':
        study = study['water']
        need(study is not None, 'Water study missing')
    identity = _identity(view, recovery)
    for tags, values in _rows(study['years'], view['tail']['gate'], op):
        writer.writerow([*tags, *values, *identity])
    raw = out.getvalue().encode('ascii')
    verify_tail(recovery, raw, op)
    return raw


def _settings(t, f):
    keys = ('excess reject bypass start end days capacity moisture minCN maxCN '
            'distance fee specific tariff density cover reserve space')
    fields(t, 'version kind source receiver gate names allowed fallback spill water ' + keys)
    need(type(t['version']) is int and t['version'] == 1 and t['kind'] in ('declared', 'synthetic')
         and t['gate'] == f['gate'] and t['names'] == [part['name'] for part in f['parts']],
         'Downstream input identity')
    for key, limit in (('source', 160), ('receiver', 60)):
        label = t[key]
        need(type(label) is str and label and label == js_trim(label)
             and len(label.encode('utf-16-le')) <= limit*2
             and not re.search(r'[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]', label), 'Downstream label')
    need(type(t['allowed']) is list and len(t['allowed']) == len(t['names'])
         and all(type(x) is bool for x in t['allowed']) and any(t['allowed'])
         and all(t[k] in ('common', 'unresolved') for k in ('spill', 'fallback')), 'Downstream outlets')
    limits = dict(excess=100, reject=100, bypass=100, start=9999, end=9999, days=366,
                  moisture=100, distance=100000, density=100, cover=100, reserve=100, space=10**9)
    numbers = {}
    for key in keys.split():
        s = t[key]
        size = 10 if key == 'space' else 7
        need(type(s) is str and re.fullmatch(r'(?:[0-9]{1,'+str(size)+r'}(?:[.,][0-9]{1,6})?|[.,][0-9]{1,6})', s),
             'Downstream decimal '+key)
        x = val(s)
        need(0 <= x <= limits.get(key, 10**6), 'Downstream range '+key)
        if key in ('days', 'start', 'end'):
            need(x >= 1 and x == int(x), 'Downstream calendar')
        numbers[key] = x
    need(numbers['density'] > 0 and numbers['start'] <= numbers['end']
         and numbers['minCN'] <= numbers['maxCN'], 'Downstream bounds')
    return numbers


def _check_balance(total, outputs):
    need(abs(total - sum(outputs)) <= max(D('1e-50'), total*D('1e-50')), 'Downstream balance')


def _split(year, t, n, parts, primary_rows):
    # Calculate each direct fraction separately, particularly for near-100% selections.
    direct, request = [], []
    for allowed, row in zip(t['allowed'], primary_rows, strict=True):
        rates = [n[k]/100 if allowed else ZERO for k in STREAMS]
        direct.append(sum(x*(1-p) for x, p in zip(row[1:], rates, strict=True)))
        request.append(sum(x*p for x, p in zip(row[1:], rates, strict=True)))
    requested = sum(request)
    mixture = [sum(col) for col in zip(*(vector(c, x) for c, x in zip(parts, request, strict=True)),
                                       strict=True)]
    moisture = mixture[1]/requested if requested else None
    cn = mixture[3]/mixture[6] if mixture[6] else None
    operating = n['start'] <= year <= n['end']
    capacity = n['days']*n['capacity'] if operating else ZERO
    if not requested:
        reason = 'empty'
    elif not operating:
        reason = 'closed'
    elif (cn is None or margin(n['moisture'], moisture*100) < 0
          or margin(cn, n['minCN']) < 0 or margin(n['maxCN'], cn) < 0):
        reason = 'quality'
    elif margin(capacity, requested) < 0:
        reason = 'limit'
    else:
        reason = 'within'
    accepted = requested if reason == 'within' else capacity if reason == 'limit' else ZERO
    refused = requested if reason == 'quality' else ZERO
    bypass = requested - accepted - refused

    bins = {key: [ZERO]*12 for key in BINS}
    sources = [ZERO]*12
    rows = []
    for part, feed, left, sent in zip(parts, primary_rows, direct, request, strict=True):
        outputs = [left, *(sent*x/requested if requested else ZERO for x in (accepted, refused, bypass))]
        _check_balance(sum(feed[1:]), outputs)
        rows.append(outputs)
        for j, x in enumerate(vector(part, sum(feed[1:]))):
            sources[j] += x
        for dest, amount in zip((t['fallback'], 'receiver', t['spill'], t['spill']), outputs, strict=True):
            for j, x in enumerate(vector(part, amount)):
                bins[dest][j] += x
    for i, x in enumerate(sources):
        _check_balance(x, [amounts[i] for amounts in bins.values()])
    return dict(year=year, reason=reason, residual=sources[0], requested=requested,
                direct=sum(direct), capacity=capacity, moisture=moisture, cn=cn,
                accepted=accepted, refused=refused, bypass=bypass, parts=rows, bins=list(bins.values()))


def _network(day, doc, r, f, t, n):
    # Rebuild the primary sorter, then substitute the new disposition for its three residuals.
    _, values, components, _ = oracle(day, doc, r, f)
    base = dict(zip(YEAR, values, strict=True))
    row = _split(day['year'], t, n, f['parts'], components)
    generated = D(str(day['dailyGenerated']))*doc['parameters']['daysInYear']['value']
    price = val(r['freight'])
    accepted = row['accepted']
    received = base['received']
    common = row['bins'][1][0]
    unresolved = row['bins'][2][0]
    intake = haul = ZERO
    flags = []
    for i, site in enumerate(r['sites']):
        gate = 'ABCDEF'[i]
        mass = generated*val(site['share'])/100
        intake += mass*(val(site['fee']) + val(site['km'])*price)
        if margin(val(site['capacity'])*val(site['days']), mass) < 0:
            flags.append(gate)
        if gate == f['gate']:
            disposed = row['bins'][1][0]
        elif site['mode'] == 'unknown':
            unresolved += mass
            continue
        elif site['mode'] == 'reject':
            continue
        else:
            disposed = mass*(1-val(site['yield'])/100) if site['mode'] == 'sort' else mass
            common += disposed
        haul += disposed*val(site['onward'])*price
    _check_balance(generated, [received, base['otherProducts'], accepted, common, unresolved])
    spare = margin(val(r['capacity'])*val(r['days']), common)
    if spare < 0:
        flags.append('common')
    kwh = accepted*n['specific']
    row.update(generated=generated, received=received, otherProducts=base['otherProducts'],
               common=common, unresolved=unresolved, flags=flags, margin=spare,
               intake=intake, haul=haul, disposal=common*val(r['rate']),
               primary=received*(val(f['fee'])+val(f['distance'])*price),
               secondary=accepted*(n['fee']+n['distance']*price), kwh=kwh,
               power=kwh*n['tariff'], baseline=base['total'])
    return row


def replay_tail(current):
    """Rebuild each annual row with decimal arithmetic from the current input snapshot."""
    # The upstream comparison remains available when the conversion layer is active.
    fields(current, 'doc facility routing flow tail plant' if 'plant' in current else 'doc facility routing flow tail')
    doc, r, f, t = (current[k] for k in ('doc', 'routing', 'flow', 'tail'))
    with localcontext() as ctx:
        ctx.prec = 90
        feed = replay_document(doc)
        need(feed['status'] == 'READY' and type(r) is dict and type(f) is dict
             and type(r['version']) is type(f['version']) is int and r['version'] == f['version'] == 1
             and type(r['sites']) is list and 3 <= len(r['sites']) <= 6
             and type(f['parts']) is list and 2 <= len(f['parts']) <= 8
             and f['gate'] in list('ABCDEF')[:len(r['sites'])]
             and r['sites']['ABCDEF'.index(f['gate'])]['mode'] == 'sort', 'Downstream inputs')
        for items in (r['sites'], f['parts']):
            shares = [val(v['share']) for v in items]
            need(all(0 <= x <= 100 for x in shares) and sum(shares) == 100, 'Downstream allocation')
        need(type(r['priceYear']) is str and re.fullmatch(r'[0-9]{1,4}', r['priceYear'])
             and int(r['priceYear']) > 0, 'Price year')
        n = _settings(t, f)
        ratio = (1+n['cover']/100)/n['density']
        reserve = 1+n['reserve']/100
        known = open_mass = ZERO
        result = []
        for day in feed['annual']:
            y = _network(day, doc, r, f, t, n)
            known += y['common']
            open_mass += y['unresolved']
            waste = y['common']/n['density']
            cumulative = known*ratio
            remaining = margin(n['space'], cumulative)
            status = ('over' if y['flags'] else 'full' if remaining < 0 else 'unresolved' if open_mass
                      else 'ok' if y['generated'] else 'empty')
            total = delta = None
            if status == 'ok':
                total = sum(y[k] for k in ('intake', 'haul', 'disposal', 'primary', 'secondary', 'power'))
                if y['baseline'] is not None:
                    # Price only the changed transport and gate costs. Shared terms cancel.
                    onward = val(r['sites']['ABCDEF'.index(f['gate'])]['onward'])
                    unit = (n['fee'] + n['specific']*n['tariff'] - val(r['rate'])
                            + (n['distance'] - onward)*val(r['freight']))
                    delta = unit*y['accepted']
                    _check_balance(total, [y['baseline'], delta])
            y.update(waste=waste, coverVolume=waste*n['cover']/100, occupied=y['common']*ratio,
                     cumulative=cumulative, remaining=remaining, designMargin=margin(n['space'], cumulative*reserve),
                     stressMargin=margin(n['space'], (known+open_mass)*ratio*reserve),
                     uncertain=bool(open_mass), status=status, total=total, delta=delta)
            result.append(y)
        return result


def _compare(cell, expected, label):
    if expected is None:
        need(cell == '', 'Unexpected downstream result '+label)
        return
    need(len(cell) <= 32 and re.fullmatch(r'-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:e[+-]?[0-9]{1,3})?', cell),
         'Downstream decimal '+label)
    # Reject underflow, fabricated zeros and changes to even tiny issued amounts.
    x = D(cell)
    need((x == 0) == (expected == 0) and (x < 0) == (expected < 0)
         and isfinite(float(x)) and (not x or float(x) != 0)
         and abs(x-expected) <= max(D('5e-324'), abs(expected)*D('1e-10')), 'Downstream replay '+label)


def verify_tail(recovery, raw, op):
    columns = header(op)
    current = read_history(recovery)['current']
    annual = replay_tail(current)
    years = annual
    if op == 'tail-water':
        from tail_water_evidence import water_rows
        need(current['tail']['water'] is not None, 'Water study missing')
        years = water_rows(current['tail']['water'], [y['year'] for y in annual])
    gate = current['flow']['gate']
    identity = _identity(current, recovery)
    count = len(current['flow']['parts'])
    expected = len(annual)*(count+3 if op == 'tail-ledger' else 1)
    need(0 < len(raw) <= 4*1024*1024 and raw.count(b'\r\n') == expected+1
         and raw.endswith(b'\r\n') and b'"' not in raw, 'Downstream CSV shape')
    lines = raw.decode('ascii').split('\r\n')
    need(lines[0] == ','.join(columns), 'Downstream CSV header')
    for i, (line, (tags, values)) in enumerate(zip(lines[1:-1], _rows(years, gate, op), strict=True), 1):
        row = line.split(',')
        need(len(row) == len(columns) and row[:len(tags)] == tags and row[-3:] == identity,
             'Downstream row binding '+str(i))
        for j, (cell, value) in enumerate(zip(row[len(tags):-3], values, strict=True), len(tags)):
            _compare(cell, value, str(i)+' '+columns[j])
    return dict(status='PASS', revision=current['doc']['revision'], years=len(annual), rows=expected,
                parts=count, gate=gate, recovery=identity[-1], sha256=sha(raw),
                scientificAcceptance='NOT_ASSERTED')
