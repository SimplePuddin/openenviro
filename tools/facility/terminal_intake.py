#!/usr/bin/env python3
"""Independent terminal intake alternative from an exact V5/routing/network triple."""
import argparse
import json
import math
from pathlib import Path
import re
import sys
# This is a source-tree CLI, not a new published SDK surface.
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'packages/python/src'))
from connected_material import preview_connected, identifier, rows
from material_routing import read_plan, digest, shared, need, FIELDS, ELEMENTS, zero

SCHEMA = 'openenviro-terminal-intake-plan-v1'
SCOPE = 'PROJECT_BOUND_TERMINAL_INTAKE_ALTERNATIVE'
LIMIT, MAX_MASS, PPM = 512*1024, 10**9, 10**6
KINDS = ('AD', 'COMPOST', 'THERMAL', 'LANDFILL', 'OTHER', 'UNRESOLVED')


def mass(n, maximum=MAX_MASS):
    need(type(n) in (int, float) and math.isfinite(n) and 0 <= n <= maximum, 'Invalid intake mass')
    return n if n else 0


def integer(n):
    return type(n) in (int, float) and math.isfinite(n) and n == int(n) and abs(n) <= 2**53-1


def declaration(text):
    need(type(text) is str and 0 < len(text) <= 512
         and re.search(r'[^\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]', text)
         and not re.search(r'[\x00-\x1f\x7f\ud800-\udfff]', text), 'Explicit declaration required')


def add(a, b, maximum=MAX_MASS):
    for key in FIELDS:
        a[key] = mass(a[key] + b[key], maximum)
    for key in ELEMENTS:
        a['elementMasses'][key] = mass(a['elementMasses'][key] + b['elementMasses'][key], maximum)
    return a


def total(values, maximum=MAX_MASS):
    v = zero()
    for row in values:
        add(v, row, maximum)
    return v


def product(x, factor, maximum):
    y = mass(mass(x)*factor, maximum)
    need(not x or not factor or y > 0, 'Positive intake mass lost to underflow')
    return y


def scale(v, factor, maximum=MAX_MASS):
    return {**{k: product(v[k], factor, maximum) for k in FIELDS},
            'elementMasses': {k: product(v['elementMasses'][k], factor, maximum) for k in ELEMENTS}}


def close(a, b):
    need(math.isfinite(a) and math.isfinite(b) and abs(a-b) <= max(1e-7, 1e-10*max(abs(a), abs(b))), 'Terminal intake conservation mismatch')


def same(a, b):
    for key in FIELDS:
        close(a[key], b[key])
    for key in ELEMENTS:
        close(a['elementMasses'][key], b['elementMasses'][key])


def balance(v):
    close(v['wetMass'], v['waterMass']+v['dryMass'])
    close(v['dryMass'], v['uncharacterizedDryMass']+sum(v['elementMasses'][k] for k in ELEMENTS))
    close(v['dryMass'], v['biodegradableDryMass']+v['remainingDryMass'])
    return v


def owned(data, maximum):
    need(type(data) is bytes and 0 < len(data) <= maximum, 'Invalid material file size')
    return data


def replay(archive, routing, connected):
    return preview_connected(owned(archive, 1048576), owned(routing, LIMIT), owned(connected, LIMIT))


def basis(r):
    return dict(r['projectBasis'], routingPlanSha256=r['basis']['routingPlanSha256'], connectedPlanSha256=r['connectedPlanSha256'], mrfProjectFingerprint=r['basis']['mrfProjectFingerprint'])


def terminals(r):
    return [dict(linkIndex=i, origin=l['origin'], previousTarget=l['target'], vector=l['vector'], components=l['components'])
            for i, l in enumerate(r['links']) if l['target']['kind'] != 'FACILITY']


def inspect_intake(archive, routing, connected):
    r = replay(archive, routing, connected)
    b, ts = basis(r), terminals(r)
    return dict(status='PLAN_REQUIRED', scope=SCOPE, basis=b, source=r['source'], components=r['components'], terminals=ts,
                planTemplate=dict(schema=SCHEMA, basis=b, annualization='DESIGN_DAY_ONLY', repeatAssumption=None, destinations=[], allocations=[dict(linkIndex=t['linkIndex'], shares=[]) for t in ts]))


def preview_intake(archive, routing, connected, plan_bytes):
    p = shared.exact(read_plan(owned(plan_bytes, LIMIT)), ('schema', 'basis', 'annualization', 'repeatAssumption', 'destinations', 'allocations'), 'intake plan')
    r = replay(archive, routing, connected)
    b, ts = basis(r), terminals(r)
    need(p['schema'] == SCHEMA, 'Unsupported terminal intake schema')
    shared.exact(p['basis'], b.keys(), 'basis')
    for k, expected in b.items():
        actual = p['basis'][k]
        need((type(actual) in (int,float) if type(expected) in (int,float) else type(actual) is type(expected)) and actual == expected, 'Stale or mismatched terminal intake basis')
    days = b['representedDays']
    need(integer(days) and 1 <= days <= 366 and b['unit'] == 't/day', 'Unsupported design-year basis')
    repeat = p['annualization'] == 'REPEAT_DESIGN_DAY'
    need(repeat or p['annualization'] == 'DESIGN_DAY_ONLY', 'Explicit annualization required')
    if repeat:
        declaration(p['repeatAssumption'])
    else:
        need(p['repeatAssumption'] is None, 'Daily-only plan cannot declare a repeat assumption')

    def empty():
        return [dict(id=c['id'], **zero()) for c in r['components']]

    destinations, used = {}, set()
    for d in rows(p['destinations'], 1, 16, 'destinations'):
        shared.exact(d, ('id', 'kind', 'capacityWetTonnesPerDay', 'provenance'), 'destination')
        name = identifier(d['id'])
        need(name not in destinations and d['kind'] in KINDS, 'Duplicate or invalid intake destination')
        cap = d['capacityWetTonnesPerDay']
        if cap is not None:
            mass(cap)
        need(d['kind'] not in ('OTHER','UNRESOLVED') or cap is None, 'Unresolved/other boundary cannot assert facility capacity')
        src = shared.exact(d['provenance'], ('kind', 'citation'), 'provenance')
        need(src['kind'] in ('SYNTHETIC', 'ASSUMPTION', 'MEASURED', 'PUBLISHED'), 'Invalid declared provenance')
        declaration(src['citation'])
        destinations[name] = dict(d, components=empty())

    source_by_index, seen, allocations = {t['linkIndex']: t for t in ts}, set(), []
    for row in rows(p['allocations'], len(ts), len(ts), 'terminal allocations'):
        shared.exact(row, ('linkIndex', 'shares'), 'allocation')
        index = row['linkIndex']
        need(integer(index) and index in source_by_index and index not in seen, 'Unknown, internal or duplicate terminal link')
        seen.add(index)
        t = source_by_index[index]
        ids, allocated, ppm, shares = set(), zero(), 0, []
        for share in rows(row['shares'], 1, len(destinations), 'shares'):
            shared.exact(share, ('destinationId', 'partsPerMillion'), 'share')
            name, parts = identifier(share['destinationId']), share['partsPerMillion']
            need(name in destinations and name not in ids and integer(parts) and 0 < parts <= PPM, 'Invalid or duplicate terminal share')
            d = destinations[name]
            ids.add(name); used.add(name); ppm += parts
            vector = zero()
            for c, dest in zip(t['components'], d['components']):
                need(c['id'] == dest['id'], 'Component order changed')
                v = balance(scale(c, parts/PPM))
                add(dest, v); add(vector, v)
            balance(vector); add(allocated, vector)
            shares.append(dict(destinationId=name, partsPerMillion=parts, vector=vector))
        need(ppm == PPM, 'Every terminal must allocate exactly 1000000 parts per million')
        same(allocated, t['vector'])
        allocations.append(dict(linkIndex=t['linkIndex'], origin=t['origin'], previousTarget=t['previousTarget'], shares=shares))
    need(len(seen) == len(ts) and len(used) == len(destinations), 'Each terminal and destination must participate')

    def year(v):
        return balance(scale(v, days, MAX_MASS*366))

    by_component, destination_rows = empty(), []
    for d in destinations.values():
        daily = balance(total(d['components']))
        cap = d['capacityWetTonnesPerDay']
        need(cap is None or daily['wetMass'] <= cap, 'Declared wet intake capacity exceeded: '+d['id'])
        for c, dest in zip(d['components'], by_component):
            balance(c); add(dest, c)
        destination_rows.append(dict(d, daily=daily, capacityStatus='NOT_DECLARED' if cap is None else 'WITHIN_DECLARED_DAILY_LIMIT', annual=year(daily) if repeat else None))
    for c, expected in zip(by_component, r['closure']['terminalComponents']):
        same(c, expected)
    daily = balance(total(d['daily'] for d in destination_rows))
    same(daily, r['closure']['terminal']); same(daily, r['source']['vector'])
    outside = mass(r['source']['outsideSelectionWetMass'])
    annual = dict(unit='t/represented-design-year', year=b['designYear'], days=days, assumption=p['repeatAssumption'], selected=year(daily), outsideSelectionWetMass=product(outside, days, MAX_MASS*366)) if repeat else None
    if annual:
        same(annual['selected'], balance(total((d['annual'] for d in destination_rows), MAX_MASS*366)))
    return dict(status='PREVIEW', scope=SCOPE, schema='openenviro-terminal-intake-report-v1', basis=b, intakePlanSha256=digest(plan_bytes), components=r['components'], source=r['source'], allocations=allocations, destinations=destination_rows,
                closure=dict(status='BALANCED_WITHIN_TOLERANCE', unit='t/day', selected=daily, byComponent=by_component, outsideSelectionWetMass=outside, availableSourceWetMass=mass(daily['wetMass']+outside)), annual=annual, application='NOT_APPLIED', authenticity='NOT_ESTABLISHED',
                limitations=['ALTERNATIVE_TERMINAL_INTAKE_ONLY','NO_AD_COMPOST_THERMAL_OR_LANDFILL_PROCESS_CALCULATION','NO_PRODUCT_RECOVERY_OR_AVOIDED_DISPOSAL_CREDIT','NO_CAPACITY_OR_SOURCE_AUTHENTICATION','OUTSIDE_SELECTION_NOT_ALLOCATED','NO_CROSS_YEAR_PROJECTION','SEPARATE_REPORTS_ARE_ALTERNATIVES_NOT_ADDITIVE'])


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('command', choices=('inspect', 'preview'))
    for field in ('archive', 'routing', 'connected'):
        p.add_argument(field, type=Path)
    p.add_argument('plan', type=Path, nargs='?')
    p.add_argument('--out', type=Path)
    a = p.parse_args()
    try:
        need((a.command == 'preview') == (a.plan is not None), 'Preview requires exactly one intake plan')
        inputs = [shared.bounded_file(a.archive, 1048576), shared.bounded_file(a.routing, LIMIT), shared.bounded_file(a.connected, LIMIT)]
        result = preview_intake(*inputs, shared.bounded_file(a.plan, LIMIT)) if a.plan else inspect_intake(*inputs)
        data = (json.dumps(result, ensure_ascii=False, allow_nan=False, separators=(',', ':'))+'\n').encode('utf-8')
        need(len(data) <= 4*1024*1024, 'Report size limit')
        if a.out is None:
            sys.stdout.buffer.write(data)
        else:
            with a.out.open('xb') as f:
                f.write(data)
    except (ValueError, OSError, OverflowError, TypeError, KeyError) as error:
        print('TERMINAL INTAKE STOP:', error, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
