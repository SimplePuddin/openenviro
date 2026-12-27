"""Run the Kütahya public baseline. The boundary ends at receiving gates."""
from argparse import ArgumentParser
from calendar import isleap
from decimal import Decimal
import json
from math import isclose, isfinite
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'packages/python/src'))
from openenviro.waste_stream import BASIS, MASS_KEYS, split_stream, stream_totals

CASE = ROOT / 'examples/kutahya-2024/inputs.json'


def check(ok, message):
    if not ok:
        raise ValueError(message)


def metadata(group):
    return {k: group[k] for k in ('source_type', 'reference')}


def annual_input(case, summer_days):
    """No assumed generated mass or collection efficiency."""
    calendar = 366 if isleap(case['year']) else 365
    check(type(summer_days) is int and 0 <= summer_days <= calendar, 'Invalid summer duration')
    values = case['collection']
    rates = [values[key] for key in ('summer_t_day', 'winter_t_day')]
    check(all(type(r) in (float, int) and isfinite(r) and r >= 0 for r in rates), 'Invalid rate')
    days = [summer_days, calendar - summer_days]
    total = sum(Decimal(str(r)) * d for r, d in zip(rates, days))
    return dict(summer_days=days[0], winter_days=days[1], estimated_collected_t=float(total),
                source_type='derived', measured=False)


def intake(case, profile, summer_days):
    """Fit two declared aggregate targets. Weights are assumptions, never plant outputs."""
    mass = annual_input(case, summer_days)
    props = case['properties']
    shares = case['composition']['percent']
    check(set(shares) == set(props['rows']) and all(type(x) in (float, int) and 0 <= x <= 100
          for x in shares.values()) and sum(Decimal(str(x)) for x in shares.values()) == 100,
          'Composition must account for exactly 100 percent')
    target = props['profiles'][profile]
    index = (target['moisture'] - .45) / .15
    wet = {}
    for key, row in props['rows'].items():
        lo, hi = row['moisture_weights']
        wet[key] = lo + (hi - lo) * index
    # Scale the water weights, then the heat weights, to the two specified blend targets.
    def mean(values):
        return sum(shares[k] * values[k] / 100 for k in shares)
    water_factor = target['moisture'] / mean(wet)
    moisture = {key: x * water_factor for key, x in wet.items()}
    heat = {key: (1 - moisture[key]) * props['rows'][key]['heat_weight'] for key in shares}
    heat_factor = target['LHV'] / mean(heat)
    rows = []
    for key, share in shares.items():
        r = props['rows'][key]
        rows.append(dict(id=key, mass_wet=mass['estimated_collected_t'] * share / 100,
                         moisture=moisture[key], VS=r['VS'], ash=1 - r['VS'], C_bio=r['C_bio'],
                         C_fos=r['C_fos'], N=r['N'], LHV=heat[key] * heat_factor,
                         fd=r['fd'], BMP=None, provenance=metadata(props) | {'reference':
                         f"inputs.json properties/{profile}/{key}. " + props['reference']}))
    origin = (case['report'] + " " + case['collection']['reference'] +
              f" {summer_days} summer + {mass['winter_days']} winter days (assumed)")
    stream = dict(schema='WasteStream/1', id='Kutahya_2024_' + profile, year=case['year'],
                  basis=BASIS, boundary='collected', fractions=rows,
                  provenance=dict(mass=dict(source_type='derived', reference=origin),
                                  composition=metadata(case['composition']),
                                  routing=dict(source_type='derived', reference='Collected intake, before routing')))
    incoming = stream_totals(stream)
    check(isclose(incoming['mass_wet'], mass['estimated_collected_t'], rel_tol=1e-12)
          and isclose(incoming['LHV'], target['LHV'], rel_tol=1e-12)
          and isclose(incoming['water'], incoming['mass_wet'] * target['moisture'], rel_tol=1e-12),
          'Blend targets differ')
    return stream


def expand_routes(rules, ids):
    """Expand sparse scenario settings. No undeclared sink for leftovers."""
    routes = {}
    remainder = []
    for gate, rule in rules.items():
        if rule == 'remainder':
            remainder.append(gate)
            continue
        check(isinstance(rule, dict) and (set(rule) == {'all'} or set(rule) <= set(ids)),
              'Unknown routing key')
        routes[gate] = {key: rule.get('all', rule.get(key, 0)) for key in ids}
    check(len(remainder) <= 1, 'Multiple residual sinks')
    if remainder:
        routes[remainder[0]] = {k: 1 - sum(r[k] for r in routes.values()) for k in ids}
    return routes


def route_node(stream, matrix, source):
    """P2 adapter. Pass any output to a next node as an unchanged WasteStream/1."""
    incoming = stream_totals(stream)
    feeds = split_stream(stream, matrix, source)
    gates = {k: stream_totals(v) for k, v in feeds.items()}
    residuals = {key: incoming[key] - sum(g[key] for g in gates.values()) for key in MASS_KEYS}
    for key, error in residuals.items():
        check(abs(error) <= 1e-10 * max(1, incoming[key]), 'Balance error for ' + key)
    return dict(gates=gates, residuals=residuals, feeds=feeds, matrix=matrix, source=source)


def run(case, summer_days=183):
    results = {}
    for profile in case['properties']['profiles']:
        stream = intake(case, profile, summer_days)
        scenarios = {}
        for name, rules in case['routing']['scenarios'].items():
            matrix = expand_routes(rules, [r['id'] for r in stream['fractions']])
            src = metadata(case['routing'])
            src['reference'] = 'inputs.json routing/scenarios/' + name + '. ' + src['reference']
            scenarios[name] = route_node(stream, matrix, src)
        results[profile] = dict(stream=stream, totals=stream_totals(stream), scenarios=scenarios)
    return dict(name=case['name'], annual=annual_input(case, summer_days), profiles=results,
                boundary='Collected municipal waste to receiving gates before conversion',
                city_generation_verified=False, field_calibrated=False)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--summer-days', type=int, default=183)
    parser.add_argument('--json', action='store_true', help='Include individual incoming and outgoing streams')
    args = parser.parse_args()
    result = run(json.loads(CASE.read_bytes()), args.summer_days)
    if args.json:
        print(json.dumps(result, allow_nan=False, indent=2))
    else:
        print('Kutahya 2024 | Toplanan atik tahmini (t/yil) | Tesis girisi (GJ/yil)')
        print('Kantar olcumu yok. Enerji, giristeki isil iceriktir.')
        for name, values in result['profiles'].items():
            t = values['totals']
            print(f"{name}  {t['mass_wet']:.2f} t  {t['energy_GJ']:.2f} GJ  {t['LHV']:.2f} MJ/kg")
            for key, item in values['scenarios'].items():
                print('  ' + key, ' | '.join(f"{k} {g['mass_wet']:.2f} t / {g['energy_GJ']:.2f} GJ"
                                           for k, g in item['gates'].items()))
