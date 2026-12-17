"""Compare explicit, mutually exclusive facility sizes using the unchanged V1 planner."""
from copy import deepcopy
from hashlib import sha256
from itertools import combinations
from pathlib import Path

from bounds import fields, need, encode, parse, sha
from process_review import MAX_PROCESS_RECORD
import portfolio_accounting as accounting
import portfolio_planner as planner

SCHEMA = 'oe-science-portfolio-sizes/1'
COST = ('capitalEUR', 'capitalKgCO2e', 'fixedEURYear', 'variableEURt', 'otherKgCO2eT')
RENEWAL = ('lifeYears', 'replacementEUR', 'replacementKgCO2e')
OPTION = ' '.join(('source', 'capacityTDay', *COST, *RENEWAL))
LIMITATIONS = [
    'Finite comparison of stated sizes only. Each technology may be commissioned once or left unbuilt.',
    'All options share the material, process settings, fates, location, commissioning window and price year. The size-specific figures replace the corresponding base figures.',
    'Declared inputs are not verified quotes. No interpolation, revenue, avoided credit, full LCA or uncertainty guarantee.',
    *planner.LIMITATIONS[1:5],
]


def variants(q):
    """Validate the entire bounded cross product before starting any solve."""
    fields(q, 'technology planner options acknowledged')
    need(q['technology'] == 'portfolio-sizes' and q['acknowledged'] is True,
         'Explicit sizing acknowledgement required')
    base = planner.validate(q['planner'], ack=False)
    need(base['acknowledged'] is False, 'Use settings without stored planner consent')
    options = q['options']
    need(type(options) is dict and 1 <= len(options) <= 2 and set(options) <= set(base['routes']),
         'Choose one or two existing facilities for sizing')
    capacity = {r['technology']: r['capacityTDay'] for r in base['template']['routes']}
    for k, option in options.items():
        fields(option, OPTION)
        accounting.note(option['source'], 'Size assumption source')
        need(option['capacityTDay'] != capacity[k], 'Alternative capacity must differ from base')
    cases = []
    for count in range(len(options)+1):
        for selected in combinations(sorted(options), count):
            fixed = deepcopy(base)
            fixed['acknowledged'] = True
            for route in fixed['template']['routes']:
                k = route['technology']
                if k in selected:
                    option = options[k]
                    route['capacityTDay'] = option['capacityTDay']
                    fixed['routes'][k].update({f: option[f] for f in COST})
                    fixed['investment'][k].update({f: option[f] for f in RENEWAL})
            cases.append((list(selected), planner.validate(fixed)))
    return cases


def source(parent, binding, q):
    return dict(studyBinding=parent['binding'], algorithm='oe-portfolio-sizes/1',
                codeSha256=sha256(Path(__file__).read_bytes()).hexdigest(),
                planner=planner.source(parent, binding, q['planner']))


def evaluate(parent, binding, q):
    cases = variants(q)
    src = source(parent, binding, q)
    objective = q['planner']['objective']
    rows = []
    best = None
    plan = None
    for index, (selected, fixed) in enumerate(cases):
        result = planner.evaluate(parent, binding, fixed)['result']
        status = result['status']
        p = result['plan']
        need(status in ('OPTIMAL_DECLARED_MODEL', 'INFEASIBLE', 'NONOPTIMAL') and
             (p is not None) == (status == 'OPTIMAL_DECLARED_MODEL'), 'Invalid size subproblem')
        row = dict(index=index, alternatives=selected, status=status,
                   capacityTDay={r['technology']: r['capacityTDay'] for r in fixed['template']['routes']},
                   solverStatus=result['solverStatus'], relativeGap=result['relativeGap'],
                   metrics=None, commissioned=None)
        if p is not None:
            row.update(metrics=p['metrics'], commissioned=p['commissioned'])
            # Exact objective ties keep the first case (base, fewer substitutions, name).
            if best is None or p['metrics'][objective] < plan['metrics'][objective]:
                best, plan = index, p
        rows.append(row)
    if any(r['status'] == 'NONOPTIMAL' for r in rows):
        status, best, plan = 'INCOMPLETE', None, None
    else:
        status = 'INFEASIBLE' if plan is None else 'OPTIMAL_DECLARED_SIZES'
    delta = None
    if plan is not None and rows[0]['metrics'] is not None:
        delta = {k: v - rows[0]['metrics'][k] for k, v in plan['metrics'].items()}
    result = dict(scope='DECLARED_DISCRETE_SIZES', status=status, objective=objective,
                  priceYear=binding['priceYear'], cases=rows, selectedIndex=best, plan=plan,
                  differenceFromBase=delta, limitations=LIMITATIONS, projectWritten=False,
                  baselineChanged=False, scientificAcceptance='NOT_ASSERTED')
    record = dict(schema=SCHEMA, source=src, query=deepcopy(q), result=result)
    record['sha256'] = sha(record)
    need(len(encode(record)) <= MAX_PROCESS_RECORD, 'Size record limit')
    return record


def restore(raw, parent, binding):
    record = parse(raw, MAX_PROCESS_RECORD)
    fields(record, 'schema source query result sha256')
    need(record['schema'] == SCHEMA and
         record['sha256'] == sha({k: v for k, v in record.items() if k != 'sha256'}),
         'Size comparison checksum mismatch')
    q = record['query']
    variants(q)
    src = record['source']
    template = q['planner']['template']
    mismatch = 'Size record belongs to a different study, plan or algorithm'
    need(type(src) is dict and src.get('studyBinding') == parent['binding'], mismatch)
    need(template['plan'] in {p['id'] for p in parent['plans']} and all(
        r['material'] in {m['id'] for m in parent['files']['site.json']['materials']}
        for r in template['routes']), mismatch)
    need(src == source(parent, binding, q) and q['planner']['priceYear'] == binding['priceYear'], mismatch)
    years = parent['years']
    need(all(years[0]['year'] <= v['earliestYear'] <= v['latestYear'] <= years[-1]['year']
             for v in q['planner']['investment'].values()), mismatch)
    return {**q, 'acknowledged': False}
