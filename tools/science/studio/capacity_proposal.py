"""Review a bounded local forecast with a fixed rating for each mixed-feed gate.

The existing annual engine and CityDesk own all calculations and writes. Sizing
uses decimal ratios of the engine's annual loads, never rounded display values.
"""
from copy import deepcopy
from datetime import date
from fractions import Fraction
import re
from bounds import encode, fields, need
from bridge import digest
from city_desk import HISTORY, adapter, pack, snapshot

SCALE = 10**6
CITY = ('basePopulation', 'baseWasteRate', 'annualPopulationGrowth', 'annualWasteRateGrowth')
PROMPTS = {
    'tr': ('Nüfus {} kişi olursa?', 'Atık {} kg/kişi/gün olursa?', 'Nüfus artışı {} %/yıl olursa?'),
    'en': ('What if population is {} people?', 'What if waste is {} kg/person/day?', 'What if population growth is {} %/year?'),
    'de': ('Was wäre bei {} Personen?', 'Was wäre bei {} kg/Person/Tag?', 'Was wäre bei {} %/Jahr Bevölkerungswachstum?'),
}


def formatted(x):
    return str(x // SCALE) + (('.%06d' % (x % SCALE)).rstrip('0') if x % SCALE else '')


def ratio(value):
    return Fraction(str(value).replace(',', '.'))


def numeric(value, key, maximum, *, growth=False, integer=False):
    need(type(value) is str and len(value) <= 24 and value, 'missing:'+key)
    syntax = (r'-?' if growth else '') + r'[0-9]{1,16}' + ('' if integer else r'(?:[.,][0-9]{1,6})?')
    need(re.fullmatch(syntax, value), 'number:'+key)
    n = ratio(value)
    need((-100 if growth else 0) <= n <= maximum, 'range:'+key)
    return n


def city_edits(q, view):
    values = q['city']
    need(type(values) is dict and set(values) <= set(CITY), 'fields')
    language, question = q['lang'], q['question']
    need(type(language) is str and language in PROMPTS and type(question) is str and len(question) <= 140, 'fields')
    if question:
        need(not values, 'question:question')
        for key, pattern in zip(CITY, PROMPTS[language]):
            start, end = pattern.split('{}')
            if question.startswith(start) and question.endswith(end):
                values = {key: question[len(start):-len(end)]}
                break
        else:
            raise ValueError('question:question')
    updated = dict(view['fields'])
    changed = {}
    for k, raw in values.items():
        key = 'question' if question else k
        population = k == 'basePopulation'
        n = numeric(raw, key, 2**53-1 if population else 10**6,
                    growth=k.endswith('Growth'), integer=population)
        if n != ratio(updated[k]):
            updated[k] = raw
            changed[k] = [view['fields'][k], raw]
    return updated, changed


def gates(route):
    return {**dict(zip('ABCDEF', route['sites'])), 'common': route}


def demands(view):
    route, data = view['routing'], view['routeStudy']
    fractions = {k: ratio(s['share'])/100 for k, s in gates(route).items() if k != 'common'}
    fractions['common'] = sum(fractions[k]*(1-ratio(s['yield'] or 0)/100)
                              for k, s in gates(route).items() if k != 'common' and s['mode'] != 'unknown')
    days = int(view['fields']['daysInYear'])
    return {k: [ratio(row['load'])*days*f for row in data['years']] for k, f in fractions.items()}


def ratings(study, policy):
    need(type(policy) is dict and policy.get('mode') in ('cover','manual','hold'), 'fields')
    mode = policy['mode']
    route = deepcopy(study['routing'])
    places = gates(route)
    mass = demands(study)
    if mode == 'manual':
        fields(policy, 'mode gate value unit days')
        k = policy['gate']
        need(type(k) is str and k in places, 'range:gate')
        unit = policy['unit']
        need(unit in ('t/year','t/open-day'), 'range:unit')
        days = numeric(policy['days'], 'days', 366, integer=True)
        need(days > 0, 'range:days')
        n = numeric(policy['value'], 'value', 366000000 if unit == 't/year' else 1000000)
        duty = n/days if unit == 't/year' else n
        # Do not enlarge a declared maximum to fit the six-place route format.
        need(duty <= 10**6 and (duty*SCALE).denominator == 1, 'annual:value')
        places[k].update(capacity=formatted(int(duty*SCALE)), days=str(days))
    else:
        fields(policy, 'mode')
    if mode == 'cover':
        need(not any(row['unknown'] for row in study['routeStudy']['years']), 'unresolved:mode')
        for k, gate in places.items():
            if not any(k in y['limits'] for y in study['routeStudy']['years']):
                continue
            required = max(mass[k])*SCALE / ratio(gate['days'])
            rounded = -(-required.numerator // required.denominator)
            need(rounded <= 10**6*SCALE, 'ceiling:mode')
            gate['capacity'] = formatted(rounded)
    return route, mass


def summary(original, demand, result, mass):
    before = gates(original['routing'])
    now = gates(result['routing'])
    years = demand['routeStudy']['years']
    previous = demands(original)
    rows = []
    for k, spec in now.items():
        old = before[k]
        peak = max(mass[k])
        a, b = (ratio(s['capacity'])*ratio(s['days']) for s in (old,spec))
        rows.append(dict(gate=k, peakYear=years[mass[k].index(peak)]['year'],
                         peak=float(peak), oldAnnual=float(a), annual=float(b),
                         oldDays=old['days'], days=spec['days'], oldRate=old['capacity'], rate=spec['capacity'],
                         changed=(a != b or ratio(old['days']) != ratio(spec['days']))))
    annual = []
    for i, (base, requested, final) in enumerate(zip(original['routeStudy']['years'], years,
                                                   result['routeStudy']['years'], strict=True)):
        need(base['year']==requested['year']==final['year'] and requested['load']==final['load'], 'basis')
        def spare(day, k, config):
            gate = config[k]
            row = day['common'] if k=='common' else day['sites'][ord(k)-65]
            return row['margin']*int(ratio(gate['days']))
        annual.append(dict(year=final['year'], oldLimits=base['limits'], projected=requested['limits'],
                           limits=final['limits'], unresolved=final['unknown']>0,
                           gates={k:dict(old=float(previous[k][i]), demand=float(mass[k][i]),
                                   prior=spare(requested,k,before), margin=spare(final,k,now)) for k in now}))
    return rows, annual


def preview(desk, book, q):
    fields(q, 'op id revision city question lang policy source date')
    base = book['current']
    need('routing' in base, 'route')
    need(type(q['source']) is str and q['source'].strip() and len(q['source']) <= 80 and
         not re.search(r'[\x00-\x1f\x7f-\x9f\ud800-\udfff\u2028\u2029]', q['source']), 'missing:source')
    try:
        need(type(q['date']) is str and len(q['date'])==10 and
             date.fromisoformat(q['date']).isoformat()==q['date'], 'range:date')
    except ValueError:
        raise ValueError('range:date') from None
    source = q['date'] + ' · ' + q['source'].strip()
    need(len(source.encode('utf-16-le')) <= 240, 'range:source')
    updated, changes = city_edits(q, base)
    projected = adapter(op='edit', **snapshot(base), fields=updated, note=source) if changes else base
    route, mass = ratings(projected, q['policy'])
    changed = any(any(ratio(s[k]) != ratio(gates(base['routing'])[i][k]) for k in ('capacity','days'))
                  for i,s in gates(route).items())
    if changed:
        route['source'] = source
        # Always start from the original. A joint proposal consumes one revision.
        result = adapter(op='route', **snapshot(base), fields=updated, note=source, next=route)
    else:
        result = projected
    if q['policy']['mode']=='cover':
        need(all(not y['limits'] for y in result['routeStudy']['years']), 'ceiling:mode')
    gates_out, annual = summary(base, projected, result, mass)
    result_id = result['doc']['revision']
    need(result['doc']['id']==q['id'] and result_id==q['revision']+int(bool(changed or changes)), 'conflict')
    report = dict(model=base['routeStudy']['model'], id=q['id'], revision=q['revision'], target=result_id,
                  base=digest(pack(book)), changes=changes, gates=gates_out, annual=annual,
                  citation=source, policy=q['policy'], oldSource=base['routing']['source'],
                  newSource=result['routing']['source'], kind=route['kind'])
    if not (changed or changes):
        return dict(report=report, ticket=None, binding=None)
    # A revision that cannot be saved must never displace an exportable one.
    packed = pack(dict(current=result, past=(book['past']+[snapshot(base)])[-HISTORY:], future=[]))
    report['recovery'] = digest(packed)
    binding = digest(encode(report))
    result['origin'] = 'capacity'
    ticket = desk.stage(result, (q['id'],q['revision']))['ticket']
    desk.pending[ticket]['capacity'] = (report['base'],binding,report['recovery'])
    return dict(ticket=ticket, binding=binding, report=report)


def apply_review(desk, book, q):
    fields(q, 'op id revision ticket binding confirm')
    need(q['confirm'] is True and type(q['ticket']) is str and type(q['binding']) is str, 'preview')
    item = desk.pending.get(q['ticket'])
    need(item and item.get('base')==(q['id'],q['revision']) and 'capacity' in item, 'conflict')
    before, binding, after = item['capacity']
    need(q['binding']==binding and digest(pack(book))==before, 'conflict')
    proposed = dict(current=item['view'], past=(book['past']+[snapshot(book['current'])])[-HISTORY:], future=[])
    need(digest(pack(proposed))==after, 'conflict')
    return desk.commit(dict(op='commit',ticket=q['ticket'],confirm=True), reviewed=binding)
