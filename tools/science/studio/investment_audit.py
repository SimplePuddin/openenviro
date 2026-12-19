"""Replay the teaching city with rational balances and dated cash flows, outside the solver."""
import argparse
from base64 import b64encode
from copy import deepcopy
from fractions import Fraction as F
from math import isclose
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent/'profile'), str(HERE.parent/'study')]
from bounds import encode, need, sha
from city_desk import CityDesk, adapter, pack, snapshot


PRESET = dict(horizon='10', rate='5', budget='450000', capital='250', fixed='4000', compostCost='24',
              adCost='18', disposal='22', digestate='5', sale='20', power='0.22', stress='80',
              methaneCap='40000', sideLimit='3', capacity='15', reactor='2000', cakeLimit='2000',
              liquidLimit='3000', conversion='60', capture='90', chp='80', water='0.1', aux='25')
SHARES = (0, 25, 50, 75, 100)


def check(row, **values):
    for k, expected in values.items():
        received = row[k]
        need(type(received) in (float, int) and isclose(received, expected, rel_tol=2e-11, abs_tol=1e-8),
             f'{k} expected {float(expected)}, received {received}')


def outputs(ad, compost, aux):
    # Fixed example chemistry. Solve C and H after NH3 and H2S, using the
    # oxygen balance to eliminate reaction water. Converted mass is 12% wet.
    c, h, o, n, s = map(F, ('12.01', '1.008', '16', '14.01', '32.06'))
    mass = ad*F('.12')
    carbon, hydrogen, oxygen = mass*F('.49')/c, mass*F('.07')/h, mass*F('.40')/o
    ammonia, sulfide = mass*F('.035')/n, mass*F('.005')/s
    methane = (4*carbon + hydrogen - 2*oxygen - 3*ammonia - 2*sulfide)/8
    reaction = (2*(carbon-methane) - oxygen)*(2*h+o)
    side = ammonia*(n+3*h)/10 + sulfide*(s+2*h)/5
    free = ad*F('.60') - reaction
    solid = ad/2 - mass
    gas = methane*(c+4*h) + (carbon-methane)*(c+2*o)
    digestate = ad*F('1.1') - gas - side
    cake = (digestate+3*solid)/5
    need(digestate >= free+solid, 'Negative retained solutes')
    captured = methane*22414*F('.9')
    fuel = captured*F('.8')*F('.98')
    emitted = methane*22414 - fuel - captured*F('.2')*F('.99')
    # CHON oxidation of 15% of the incoming wet compost mass.
    demand = compost*F('.15')*(4*F('.45')/c+F('.06')/h-3*F('.03')/n-2*F('.38')/o)*8
    blower = demand*2/F('.2315')/F('1.2')*F('.4')
    electric = fuel*F('9.97')*F('.35') - aux*ad - blower
    return dict(cake=cake, liquid=digestate-cake, emitted=emitted, netElectric=electric, side=side)


def replay(plan, cfg, growth):
    share = plan['share']
    years = plan['years']
    need(len(years) == cfg['horizon'], 'Wrong horizon')
    peaks, cash, constraints = [], [], {}
    stored = occupied = 0
    totals = dict.fromkeys(('common', 'sold', 'diverted', 'netElectric', 'emitted'), 0)
    for t, row in enumerate(years, 1):
        year = 2030 + t
        need(row['year'] == year, 'Calendar')
        generated = 18250*F('1.02')**t if growth else F(36500)
        primary = min(6570, generated*F('.26'))
        admitted = F(0) if growth and t > 6 else min(F(4500), generated*F('.18'))
        desired = admitted*share/100
        ad = min(desired, 300*cfg['capacity'])
        compost = admitted - ad
        volume = ad*4/9  # 40% VS, limit 3 kg/(m³ d), 300 days, more than hydraulic minimum.
        peaks.append(volume)
        available = stored + compost*F('.525')
        sold = min(2200, available)
        stored = min(100, available-sold)
        common = generated*F('.94') - primary - admitted + compost*F(7, 120) + available - sold - stored
        occupied += common*F(11, 8)
        physical = dict(accepted=admitted, diverted=ad, compost=compost, volume=volume,
                        common=common, sold=sold, **outputs(ad, compost, cfg['aux']))
        check(row, **physical)
        for k in totals:
            totals[k] += physical[k]
        excess = dict(full=occupied-500000, reserve=occupied*F('1.1')-500000,
                      adCapacity=desired-ad, reactor=volume-cfg['reactor'],
                      methane=physical['emitted']-cfg['methaneCap'], side=physical['side']-cfg['sideLimit'],
                      cake=physical['cake']-cfg['cakeLimit'], liquid=physical['liquid']-cfg['liquidLimit'])
        flags = {k for k, v in excess.items() if v > 0}
        need(sorted(row['flags']) == sorted(flags), 'First violation in '+str(year))
        for k in flags:
            constraints.setdefault(k, (year, excess[k]))
        processing = compost*cfg['compostCost'] + ad*cfg['adCost']
        electric = physical['netElectric']*cfg['power']
        cash.append(dict(processing=processing, disposal=common*cfg['disposal'],
                         digestate=(physical['cake']+physical['liquid'])*cfg['digestate'],
                         sales=sold*cfg['sale'], electric=electric,
                         stressElectric=electric-max(0, electric)*cfg['stress']/100))
    volume = max(peaks)
    capex = volume*cfg['capital']
    check(plan, volume=volume, capex=capex, **totals)
    if capex > cfg['budget']:
        constraints['budget'] = (None, capex-cfg['budget'])
    need(plan['feasible'] is (not constraints) and sorted(e['code'] for e in plan['violations']) ==
         sorted(constraints), 'Plan eligibility')
    for entry in plan['violations']:
        year, excess = constraints[entry['code']]
        need(entry['year'] == year, 'First violation calendar')
        check(entry, excess=excess)
    if constraints:
        need(all(y['costs'] is None for y in years) and
             all(plan[k] is None for k in ('base', 'stress', 'regret')), 'Infeasible plan priced')
        return None
    fixed = cfg['fixed'] if volume else 0
    discount = 1 + cfg['rate']/100
    for t, (row, ledger) in enumerate(zip(years, cash, strict=True), 1):
        gross = fixed + ledger['processing'] + ledger['disposal'] + ledger['digestate'] - ledger['sales']
        base, stress = gross-ledger['electric'], gross-ledger['stressElectric']
        check(row['costs'], **ledger, fixed=fixed, factor=1/discount**t, base=base, stress=stress,
              pvBase=base/discount**t, pvStress=stress/discount**t)
        ledger.update(base=base, stress=stress)
    # Backward accumulation gives a second check on year-0 capital and timing.
    totals = dict(base=0, stress=0)
    for key in totals:
        for period in reversed(cash):
            totals[key] = (totals[key]+period[key])/discount
        totals[key] += capex
    check(plan, **totals)
    return totals


def verify(report, settings, growth):
    cfg = {k: F(v) for k, v in settings.items()}
    need(report['schema'] == 'oe-investment/1' and report['projectWritten'] is False and
         report['scenario'] == 'SYNTHETIC_SCREENING' and report['settings'] == settings and
         (report['firstYear'], report['endYear'], report['lastYear'], report['days']) ==
         (2031, 2030+cfg['horizon'], 2050, 300), 'Screening scope')
    assumptions = report['assumptions']
    need(assumptions['priceYear'] == 2031 and assumptions['currency'] == 'REAL_EUR'
         and assumptions['externalAcceptance'] == 'NOT_ASSERTED'
         and assumptions['physicalModel'] == 'oe-feed-split/1', 'Investment basis')
    need(all(type(p['share']) is int for p in report['plans']) and
         sorted(p['share'] for p in report['plans']) == list(SHARES), 'Missing or repeated alternative')
    priced = {}
    for p in report['plans']:
        costs = replay(p, cfg, growth)
        if costs is not None:
            priced[p['share']] = costs
    # Max loss over both markets against every allowed competitor.
    for p in report['plans']:
        if p['feasible']:
            costs = priced[p['share']]
            regret = max(costs[k]-other[k] for other in priced.values() for k in ('base', 'stress'))
            check(p, regret=regret)
            costs['regret'] = regret
    winners = {key: min(priced, key=lambda i: (priced[i][key], i), default=None)
               for key in ('base', 'stress', 'regret')}
    need(report['winners'] == winners and all(v is None or type(v) is int for v in report['winners'].values()),
         'Incorrect ranking')
    return winners


def audit():
    desk = CityDesk()
    checks = []

    def accept(staged):
        view = desk.commit(dict(op='commit', ticket=staged['ticket'], confirm=True))['view']
        ref = dict(id=view['doc']['id'], revision=view['doc']['revision'])
        context = desk.request(dict(op='split-context', **ref), None)
        return dict(ref, basis=context['basis'])

    ref = accept(desk.request(dict(op='plant-example'), None))
    original = desk.current(ref['id'], ref['revision'])
    raw = pack(original)

    def test(name, project=ref, **changes):
        settings = dict(PRESET, **changes)
        study = desk.request(dict(op='investment', **project, settings=settings.copy()), None)
        need(all(study[k] == v for k, v in project.items()), 'Stale report')
        verify(study, settings, name == 'growth')
        checks.append(name)
        need(pack(original) == raw and not desk.pending, 'Screen changed city')
        return study

    preset = test('teaching')
    winners = preset['winners']
    need(winners == dict(base=75, stress=0, regret=25), 'Example ranking')
    plans = {p['share']:p for p in preset['plans']}
    check(plans[75], base=4390668.410039721)
    check(plans[0], stress=4516369.887562654)
    check(plans[25], regret=125546.41547385)
    lower = test('price-cut', power='0.044')
    need(lower['winners']['base'] == winners['stress'] != winners['base'], 'Price reversal')
    test('zero-discount', rate='0', budget='500000')
    full_horizon = test('full-horizon', horizon='20')
    need(all(v is None for v in full_horizon['winners'].values()), 'Closed landfill was priced')
    test('tight-outlets', cakeLimit='100', liquidLimit='100', sideLimit='0')
    test('methane-limit', methaneCap='10000')
    test('throughput', capacity='6', reactor='500')
    test('budget-edge', budget='125000', horizon='1')
    test('tie', capital='0', fixed='0', compostCost='0', adCost='0', disposal='0', digestate='0',
         sale='0', power='0')
    test('net-import', aux='300', stress='100')
    growing = deepcopy(snapshot(original['current']))
    growing['doc']['id'] = 'growth'
    growing['doc']['parameters']['basePopulation']['value'] = 50000
    growing['doc']['parameters']['annualPopulationGrowth']['value'] = .02
    growing['tail']['end'] = '2036'
    growth = accept(desk.stage(adapter(op='review', **growing)))
    test('growth', growth)
    restored = accept(desk.request(dict(op='restore-copy', data=b64encode(raw).decode('ascii')), None))
    replayed = test('reopened', restored)
    need(restored['id'] != ref['id'] and restored['basis'] == ref['basis'] and
         replayed['plans'] == preset['plans'], 'Restored comparison')

    def refuse(**change):
        q = dict(op='investment', **ref, settings=PRESET.copy())
        q.update(change)
        try:
            desk.request(q, None)
        except ValueError:
            return
        raise ValueError('Accepted invalid investment request')

    for k in PRESET:
        refuse(settings={name:v for name,v in PRESET.items() if name != k})
        for bad in (None, False, '', '-1', '1e2', 'NaN', '0.0000001', '1000000000001'):
            refuse(settings=dict(PRESET, **{k:bad}))
    for k, bad in (('horizon','0'), ('horizon','1.5'), ('horizon','21'), ('rate','100.000001'),
                   ('stress','101'), ('power','100.01'), ('share','15')):
        refuse(settings=dict(PRESET, **{k:bad}))
    refuse(basis=growth['basis'])
    refuse(revision=ref['revision']+1)
    refuse(plans=preset['plans'])
    need(pack(original) == raw and not desk.pending, 'Rejected input mutated project')
    return dict(schemaVersion=1, scope='INVESTMENT_SCREENING', status='PASS', cases=len(checks),
                checks=checks, winners=winners, pricesReversed=True, allRejected=True,
                reportSha256=sha(dict(basis=ref['basis'], settings=PRESET, plans=preset['plans'])),
                externalAcceptance='NOT_ASSERTED')


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--out', type=Path, required=True)
    args = cli.parse_args()
    result = audit()
    with args.out.open('xb') as output:
        output.write(encode(result)+b'\n')
    print('INVESTMENT SCREENING PASS', result['cases'], result['reportSha256'])
