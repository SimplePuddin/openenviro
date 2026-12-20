"""Independent teaching-case bounds for the operator's single-change assistant."""
from fractions import Fraction as F
from bounds import need
from investment_service import BOUNDS
from report_capacity import MAXIMUM, LIMITS_UI, first_limits
from report_intent import parse_question
from report_review import explain, review
from split_service import LIMITS


def check_limits(desk, base):
    for key, (_, _, labels, units) in LIMITS_UI.items():
        need(MAXIMUM[key] == (LIMITS | BOUNDS)[key], 'Capacity control bounds differ')
        for label, unit in zip(labels, units):
            text = f'{label} = 0,125 {unit}?'
            need(parse_question(text, 'de') == dict(kind='capacityTrial', field=key, value='0.125'), text)
    for text in ['Digester intake = 3', 'Digester intake = -3 t/day', 'Working volume limit = 3 t/year',
                 'Digester intake = 1.0000001 t/day', 'Digester intake = 1 t/day + 2 t/day',
                 'Digester intake = 1e4 t/day', 'Digester intake = 1 t/day apply', 'Gärzulauf = 1 t/year']:
        need(parse_question(text, 'tr')['kind'] == 'clarify', 'Ambiguous request')
    need(parse_question('Digester intake = 1000000.000001 t/day', 'en')['kind'] == 'capacityRange', 'Over maximum')
    need(parse_question('Send Digester intake = 3 t/day', 'tr')['kind'] == 'privacy', 'Privacy first')

    def ask(question, **settings):
        q = dict(base, question=question, settings={**base['settings'], **settings})
        a = explain(desk, q)
        if 'preview' not in a:
            need('binding' not in a, 'Unexpected approval')
            return a
        return dict(query=q, signature=a['signature'], proposed=a['preview']['signature'],
                    binding=a['binding'], confirm=True)

    current = ask('Which capacity binds first?')
    need(current['limits'] == dict(breaches=[], touches=[], budget=False), 'Unexpected teaching limit')
    need(ask('Digester intake = 15.0 t/day')['kind'] == 'capacity', 'Unchanged limit proposed')
    consent = ask('Çürütücü girişi = 3 t/gün?')
    for tweak in [dict(confirm=False), dict(proposed=current['signature']), dict(query=dict(consent['query'], focus=50)),
                  dict(query=dict(consent['query'], question='Çürütücü girişi = 4 t/gün?'))]:
        try:
            review(desk, dict(consent, **tweak))
        except ValueError:
            continue
        raise AssertionError('Stale or modified consent')
    result = review(desk, consent)
    need(result['settings'] == dict(base['settings'], capacity='3') and result['recovery'] == base['recovery']
         and not result['projectWritten'] and result['days'] == 300, 'Draft scope')
    for plan in result['plans']:
        target = F(4500)*plan['share']/100
        actual = min(target, 300*3)
        need(all(y['accepted'] == 4500 and y['diverted'] == actual and y['compost'] == 4500-actual
                 for y in plan['years']), 'Duplicate or lost intake')
        if actual < target:
            need(plan['regret'] is plan['base'] is plan['stress'] is None and not plan['feasible']
                 and any(v == dict(code='adCapacity', year=2031, excess=target-actual) for v in plan['violations']),
                 'Missing shortfall or inadmissible rank')
    need(result['winners'] == dict(base=0, stress=0, regret=0), 'Capacity-limited winner')
    exact = review(desk, ask('Gärzulauf = 3,75 t/Tag?'))
    p = exact['plans'][1]
    need(p['feasible'] and p['diverted'] == 11250 and first_limits(p, exact)['touches'] ==
         [dict(code='adCapacity', year=2031)], 'Equality is admissible')
    same = ask('İlk hangi kapasite sınırına ulaşılır?', capacity='3', reactor='0', budget='0')['limits']
    need(same['budget'] and [(v['year'],v['code']) for v in same['breaches']] ==
         [(2031,'adCapacity'),(2031,'reactor')], 'Tied operating constraints hidden by budget')
    constrained = review(desk, ask('Working volume limit = 0 m³?'))
    need(constrained['plans'][1]['violations'][0] == dict(code='reactor',year=2031,excess=500),
         'Expected 25 percent of 2000 cubic metres')
    long = review(desk, ask('Digester intake = 3 t/day?', horizon='20'))
    need(all(k is None for k in long['winners'].values()), 'No feasible plan must not be ranked')
    return dict(grammar=18, invalid=10, refusedConsent=4, year=2031, daily=3, operatingDays=300,
                requested=1125, supplied=900, shortfall=225, exactDaily=3.75, tied=['adCapacity','reactor'],
                reactorShortfall=500, longHorizonWinner=None)
