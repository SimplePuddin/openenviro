"""Check local report answers against rational repricing of annual teaching-city flows."""
import argparse
from base64 import b64encode
from copy import deepcopy
from fractions import Fraction as F
from hashlib import sha256
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / 'profile'), str(HERE.parent / 'study')]
from bounds import encode, need
from city_desk import CityDesk, pack
from investment_audit import PRESET
from municipal_service import build
from report_review import explain, review


CHECKS = 'X01 X02 X05 X06 X07 X09 X10 X11 X12 X13 X14 X15 X17'.split()
DECREASE = 'Elektrik satış fiyatı %80,1 düşerse ne değişir?'
LANGUAGES = {
    'tr': DECREASE,
    'en': 'What if the electricity export price drops by 80.1%?',
    'de': 'Was passiert, wenn der Stromverkaufspreis um 80,1 % fällt?',
}


def price_curves(study, settings):
    """Discount physical quantities first. No annual costs, prices or ranks from the engine."""
    c = {k: F(v) for k, v in settings.items()}
    n = int(settings['horizon'])
    weights = {2030+t: (100 / (100+c['rate']))**t for t in range(1, n+1)}
    curves = {}
    need(sorted(p['share'] for p in study['plans']) == [0, 25, 50, 75, 100], 'Missing allocation')
    for p in study['plans']:
        rows = p['years']
        share = p['share']
        need([y['year'] for y in rows] == list(weights), 'Wrong period')
        need(all(y['accepted'] == 4500 and y['diverted'] == 45*share
                 and y['compost'] == 4500 - 45*share for y in rows), 'Wet intake allocation')
        # Only capital and landfill limits can bind in these fixed teaching scenarios.
        volume = 20*share  # 45 t per point × 400 kg VS/t ÷ (300 days × 3 kg VS/m³/day).
        capital = c['capital']*volume
        need(p['capex'] == capital, 'Initial investment')
        blocks = {}
        occupied = F(0)
        for y in rows:
            occupied += F(str(y['common'])) * F(11, 8)
            for key, factor in [('full', 1), ('reserve', F(11, 10))]:
                if occupied*factor > 500000:
                    blocks.setdefault(key, y['year'])
        if capital > c['budget']:
            blocks['budget'] = None
        need(p['feasible'] is (not blocks) and len(p['violations']) == len(blocks)
             and {v['code']: v['year'] for v in p['violations']} == blocks, 'Eligibility / first year')
        if blocks:
            need(all(p[k] is None for k in ('base', 'stress', 'regret'))
                 and all(y['costs'] is None for y in rows), 'Excluded plan was priced')
            continue

        def total(k, positive=False):
            terms = (weights[y['year']] * F(str(y[k])) for y in rows)
            return sum(max(0, term) if positive else term for term in terms)

        purchases = total('netElectric', True) - total('netElectric')
        costs = capital + (c['fixed']*sum(weights.values()) if volume > 0 else 0)
        costs += c['compostCost']*total('compost') + c['adCost']*total('diverted')
        costs += c['disposal']*total('common') + c['digestate']*(total('cake') + total('liquid'))
        costs += c['power']*purchases - c['sale']*total('sold')
        curves[share] = costs, total('netElectric', True)
    return curves


def market_costs(curves, price, cut):
    return [{s: c - tariff*exports for s, (c, exports) in curves.items()}
            for tariff in (price, price*(1 - F(cut)/100))]


def evaluate(curves, price, cut):
    markets = market_costs(curves, price, cut)
    regret = {s: max(m[s]-other for m in markets for other in m.values()) for s in curves}
    order = sorted(regret, key=lambda s: (regret[s], s))
    winner = order[0] if order else None
    runner = order[1] if len(order) > 1 else None
    base, stress = [min(m, key=lambda s: (m[s], s), default=None) for m in markets]
    gap = None if runner is None else float(regret[runner]-regret[winner])
    return dict(cutPct=cut, base=base, stress=stress, winner=winner, runner=runner, gapEUR=gap,
                exportEURkWh=float(price*(1-F(cut)/100)), importEURkWh=float(price))


def display(text, lang, value, unit=''):
    """Check the localized numerical cell, including very small gaps and absent values."""
    if value is None:
        need(text == '—', 'Missing amount displayed as a number')
        return
    need(unit in text, 'Missing unit '+unit)
    compact = text.replace('\u202f', '').replace('\xa0', '').replace(' ', '')
    token = re.search(r'-?[0-9]+(?:[.,][0-9]+)*', compact)
    need(token, 'Missing numerical value')
    raw = token.group()
    number = raw.replace(',', '') if lang == 'en' else raw.replace('.', '').replace(',', '.')
    reference = F(str(value))
    precision = F('0.0000005')
    if unit == '€':
        # The UI prints cents normally and four significant digits below a cent.
        precision = abs(reference)/2000 if abs(reference) < F('0.01') else F('0.005')
    if unit == '€/kWh':
        precision = F('1e-14')
    need(abs(F(number) - reference) <= precision, f'{text} differs from {value} {unit}')


def trace(reply, key, **selectors):
    found = [row for row in reply['rows'] if key in row['path']
             and all(row.get(k) == v for k, v in selectors.items())]
    need(found, 'Missing reference '+key)
    return found[0]


def check_change(reply, old, new):
    preview = reply['preview']
    need(preview['stress'] == new['cutPct'] and type(preview['winner']) is int
         and preview['winner'] == new['winner'], 'Wrong price or choice')
    columns = [('cutPct', '%'), ('exportEURkWh', '€/kWh'), ('importEURkWh', '€/kWh'),
               ('base', '%'), ('stress', '%'), ('winner', '%'), ('gapEUR', '€')]
    for row, (key, unit) in zip(preview['comparison'], columns, strict=True):
        need(row['label'], 'Missing comparison label')
        for col, data in [('before', old), ('after', new)]:
            display(row[col], reply['context']['lang'], data[key], unit)


def audit():
    desk = CityDesk()
    evidence = {}

    def accept(**request):
        stage = desk.request(request, None)
        doc = desk.commit(dict(op='commit', ticket=stage['ticket'], confirm=True))['view']['doc']
        ctx = desk.request(dict(op='split-context', id=doc['id'], revision=doc['revision']), None)
        return {key: ctx[key] for key in ('id', 'revision', 'basis', 'recovery')}

    project = accept(op='plant-example')
    raw = pack(desk.current(project['id'], project['revision']))
    need(sha256(raw).hexdigest() == project['recovery'], 'Original recovery identity')
    base = dict(**project, focus=25, year=2031, lang='tr', settings=PRESET.copy())

    def report(settings):
        data = build(desk, dict(id=base['id'], revision=base['revision'], basis=base['basis'],
                                settings=settings.copy(), focus=25, lang='tr'))
        study = data['study']
        need(study['settings'] == settings and study['scenario'] == 'SYNTHETIC_SCREENING'
             and study['projectWritten'] is False, 'Teaching assumptions')
        return data, price_curves(study, settings)

    def unchanged():
        need(pack(desk.current(base['id'], base['revision'])) == raw and not desk.pending,
             'Assistant changed approved city or staged an operation')

    def ask(question, kind, **updates):
        context = dict(base, **updates)
        q = deepcopy(dict(context, question=question))
        reply = explain(desk, q)
        unchanged()
        need(q == dict(context, question=question) and reply['context'] == context, 'Draft or context mismatch')
        need(reply['schema'] == 'oe-report-answer/1' and reply['kind'] == kind
             and re.fullmatch('[0-9a-f]{64}', reply['signature']), 'Answer identity or intent: '+kind)
        need(reply['title'] and reply['summary'] and ('preview' in reply) == ('binding' in reply) == (kind == 'preview'),
             'Empty answer or unexpected proposal')
        need(all(r['label'] and r['value'] and r['path'] for r in reply['rows']), 'Empty evidence cell')
        if context['focus'] == 25 and context['settings'] == PRESET:
            need(reply['signature'] == original['signature'], 'Wrong numerical report')
        return reply

    original, curves = report(PRESET)
    power = F(PRESET['power'])
    first = evaluate(curves, power, '80')
    need((first['base'], first['stress'], first['winner'], first['runner']) == (75, 0, 25, 0)
         and round(first['gapEUR'], 2) == 155.06, 'Reference decision')
    why = ask('Neden %25 çürütme payı seçildi?', 'decision')
    for key in ('base', 'stress', 'regret'):
        display(trace(why, 'winners.'+key)['value'], 'tr', first['winner' if key == 'regret' else key], '%')
    display(trace(why, '.gap')['value'], 'tr', first['gapEUR'], '€')
    for share in (first['winner'], first['runner']):
        deltas = [m[share]-min(m.values()) for m in market_costs(curves, power, '80')]
        row = trace(why, f'plans[share={share}].regret', share=share)
        for cell, expected in zip(re.split(r' / | → ', row['value']), [*deltas, max(deltas)], strict=True):
            display(cell, 'tr', expected, '€')
    need('2031–2040' in why['note'] and 'olasılık' in why['note'].lower(), 'Study period or uncertainty')
    evidence['X01'] = first

    next_price = evaluate(curves, power, '80.1')
    need(next_price['winner'] == 0 and next_price['runner'] == 25
         and round(next_price['gapEUR'], 2) == 70.68 and next_price['exportEURkWh'] == 0.04378,
         'Reference price change')
    changed = ask(DECREASE, 'preview')
    check_change(changed, first, next_price)
    proposed, _ = report(dict(PRESET, stress='80.1'))
    need(proposed['signature'] == changed['preview']['signature'] != original['signature'],
         'Proposal does not match the new municipal report')
    evidence['X02'] = next_price

    excluded = ask('Bu seçenek neden elendi?', 'constraint', focus=100)
    block = trace(excluded, 'violations[code=budget]', share=100)
    need(block.get('year') is None, 'Year assigned to upfront budget limit')
    display(trace(excluded, 'plans[share=100].capex')['value'], 'tr', 500000, '€')
    display(trace(excluded, 'settings.budget')['value'], 'tr', 450000, '€')
    display(block['value'], 'tr', 50000, '€')
    evidence['X05'] = dict(capitalEUR=500000, budgetEUR=450000, excessEUR=50000, year=None)

    long_study = dict(PRESET, horizon='20')
    closed, none = report(long_study)
    need(not none and all(v is None for v in closed['study']['winners'].values()), 'Expected no feasible plan')
    empty = ask('En iyi seçeneği söyle', 'decision', settings=long_study)
    need(empty['signature'] == closed['signature'], 'Horizon not bound')
    for p in closed['study']['plans']:
        for flag in p['violations']:
            row = trace(empty, 'violations[code='+flag['code']+']', share=p['share'])
            need(row.get('year') == flag['year'], 'First violation year')
    ask(DECREASE, 'constraint', settings=long_study)
    evidence['X06'] = dict(years=20, feasible=0, winner=None)

    yearly = ask('Çürütmeye ne kadar gitti?', 'annual')
    amounts = dict(accepted=4500, diverted=1125, compost=3375)
    for key, value in amounts.items():
        row = trace(yearly, 'plans[share=25].years[year=2031].'+key, share=25, year=2031)
        display(row['value'], 'tr', value, 'yaş ton')
    another = ask('2035 yılında %50 çürütmeye ne kadar gitti?', 'annual')
    row = trace(another, 'plans[share=50].years[year=2035].diverted', share=50, year=2035)
    display(row['value'], 'tr', 2250, 'yaş ton')
    evidence['X07'] = dict(year=2031, share=25, wetTonnes=amounts)

    for case, question, kind in [('X09', '80,1 yap', 'clarify'), ('X10', 'Satış fiyatı %101 düşsün', 'range'),
                                 ('X13', 'Projeyi bir servise gönder', 'privacy')]:
        evidence[case] = dict(kind=ask(question, kind)['kind'], proposed=False)
    ask("Satış fiyatı %80,1'e düşsün", 'clarify')

    copy = accept(op='restore-copy', data=b64encode(raw).decode('ascii'))
    need(copy['id'] != project['id'] and copy['recovery'] != project['recovery']
         and copy['basis'] == project['basis'], 'Copy identity')
    second = ask(DECREASE, 'preview', **copy)
    need(second['preview'] == changed['preview'] and second['context'] != changed['context'],
         'Distinct project contexts with the same numerical signature')
    need(second['binding'] != changed['binding'], 'Confirmation not bound to copy')
    copy_raw = pack(desk.current(copy['id'], copy['revision']))

    # Keep the genuine confirmation from the first city and replay it against
    # a different approved copy, language, year or draft with the same numbers.
    query = dict(base, question=DECREASE)
    consent = dict(query=query, binding=changed['binding'], signature=changed['signature'],
                   proposed=changed['preview']['signature'], confirm=True)
    edits = [copy, dict(year=2033), dict(lang='de'), dict(settings=dict(PRESET, stress='80.0'))]
    for edit in edits:
        try:
            review(desk, dict(consent, query=dict(query, **edit)))
        except ValueError:
            unchanged()
        else:
            raise AssertionError('Stale approval accepted: '+str(list(edit)))
    need(review(desk, consent) == proposed['study'], 'Approval did not reproduce the proposed study')
    unchanged()
    need(pack(desk.current(copy['id'], copy['revision'])) == copy_raw, 'Copied city changed')
    bad = [dict(id=copy['id']), dict(revision=base['revision']+1), dict(basis='0'*64), dict(recovery='0'*64),
           dict(focus=False), dict(focus=33), dict(year=2041), dict(year=2031.0), dict(lang='xx'),
           dict(settings=dict(PRESET, power='')), dict(settings=dict(PRESET, stress='100.000001')),
           dict(winner=100), dict(signature=original['signature'])]
    for update in bad:
        try:
            explain(desk, deepcopy(dict(base, question=DECREASE, **update)))
        except ValueError:
            unchanged()
        else:
            raise AssertionError('Invalid report request accepted: '+str(list(update)))
    evidence['X11'] = dict(rejected=len(bad)+len(edits), sameSignature=True, distinctRecovery=True)

    replies = [changed]
    for lang in ('en', 'de'):
        reply = ask(LANGUAGES[lang], 'preview', lang=lang)
        check_change(reply, first, next_price)
        need(reply['preview']['signature'] == proposed['signature'], 'Language changed the proposal')
        replies.append(reply)
    need(len({r['summary'] for r in replies}) == 3, 'Missing translated answer')
    evidence['X12'] = dict(languages=list(LANGUAGES), stress='80.1', signature=proposed['signature'])

    source = ask('Ölçüm ve kesin yatırım önerisi mi?', 'source')
    explanation = encode(source).decode().lower()
    need('sentetik' in explanation and 'saha' in explanation and 'oe-investment/1' in explanation,
         'Missing provenance or limitations')
    need(trace(source, 'assumptions.externalAcceptance')['value'] == 'NOT_ASSERTED'
         and trace(source, 'OPEN_REFERENCE_DISCREPANCY')['label'] == 'LandGEM 3.02',
         'Unsupported external acceptance')
    evidence['X14'] = dict(synthetic=True, fieldValidation='NOT_ASSERTED')

    boundary = {}
    for name, cut, expected in [('below', '80.0686', 25), ('above', '80.0687', 0)]:
        point = evaluate(curves, power, cut)
        need(point['winner'] == expected and 0 < point['gapEUR'] < 1, 'Sub-euro crossover')
        check_change(ask(DECREASE.replace('80,1', cut.replace('.', ',')), 'preview'), first, point)
        boundary[name] = point
    # Adjacent allowed inputs straddle the threshold by less than a cent.
    for cut, expected in [('80.06869', 25), ('80.068691', 0)]:
        point = evaluate(curves, power, cut)
        need(point['winner'] == expected and 0 < point['gapEUR'] < .01, 'Sub-cent crossover')
        check_change(ask(DECREASE.replace('80,1', cut.replace('.', ',')), 'preview'), first, point)
    evidence['X15'] = boundary

    edge = {}
    free = dict.fromkeys('capital fixed compostCost adCost disposal digestate sale power'.split(), '0')
    for name, changes, count in [('tie', free, 5), ('single', dict(budget='0'), 1)]:
        settings = dict(PRESET, **changes)
        ref, options = report(settings)
        rated = evaluate(options, F(settings['power']), '80')
        need(len(options) == count and rated['winner'] == 0, 'Tie / single eligible choice')
        result = ask('Kazananın avantajı ne?', 'decision', settings=settings)
        need(result['signature'] == ref['signature'], 'Wrong report for corner case')
        display(trace(result, 'winners.regret')['value'], 'tr', 0, '%')
        display(trace(result, '.gap')['value'], 'tr', rated['gapEUR'], '€')
        trial = evaluate(options, F(settings['power']), '80.1')
        check_change(ask(DECREASE, 'preview', settings=settings), rated, trial)
        edge[name+'GapEUR'] = rated['gapEUR']
    need(edge == dict(tieGapEUR=0, singleGapEUR=None), 'Zero and absent margin confused')
    evidence['X17'] = edge
    from capacity_checks import check_limits
    capacity = check_limits(desk, dict(base, settings=PRESET.copy()))

    unchanged()
    need(set(evidence) == set(CHECKS), 'Incomplete assistant checks')
    return dict(schemaVersion=1, scope='REPORT_ASSISTANT', status='PASS', cases=len(CHECKS),
                checks=CHECKS, capacity=capacity, signature=original['signature'], evidence=evidence, externalAcceptance='NOT_ASSERTED')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    need(not args.out.exists(), 'Use a fresh evidence path')
    result = audit()
    with args.out.open('xb') as f:
        f.write(encode(result)+b'\n')
    print('Report assistant PASS', result['cases'], result['signature'])
