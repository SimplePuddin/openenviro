#!/usr/bin/env python3
"""Independent Python preview of archive-bound V5 material allocations; no project writes."""
import argparse
import hashlib
import math
from pathlib import Path
import re
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'projects'))
import material_archive as material
import project_archive as shared

SCHEMA = 'openenviro-material-routing-plan-v1'
SCOPE = 'PROJECT_BOUND_MATERIAL_ROUTING_PREVIEW'
ELEMENTS = ('C', 'H', 'O', 'N', 'S', 'P')
FIELDS = ('wetMass', 'waterMass', 'dryMass', 'uncharacterizedDryMass', 'biodegradableDryMass', 'remainingDryMass')
DISPOSITIONS = ('FACILITY_INLET', 'DISPOSAL', 'OTHER_BOUNDARY', 'UNRESOLVED')
MAX_MASS = 1e9
need = shared.require

def digest(data):
    return hashlib.sha256(data).hexdigest()

def finite(n, high=MAX_MASS):
    need(type(n) in (int, float) and math.isfinite(n) and 0 <= n <= high, 'Invalid mass or fraction')
    return n if n else 0

def close(a, b, rel=1e-10):
    need(abs(a-b) <= max(1e-7, rel*max(abs(a), abs(b))), f'Material balance mismatch: {a} vs {b}')

def zero():
    return {**dict.fromkeys(FIELDS, 0), 'elementMasses': dict.fromkeys(ELEMENTS, 0)}

def scale(v, fraction):
    return {**{k: finite(v[k])*fraction for k in FIELDS}, 'elementMasses': {k: finite(v['elementMasses'][k])*fraction for k in ELEMENTS}}

def add(a, b):
    for k in FIELDS:
        a[k] = finite(a[k]+b[k])
    for k in ELEMENTS:
        a['elementMasses'][k] = finite(a['elementMasses'][k]+b['elementMasses'][k])
    return a

def ordered_sum(values):
    n = 0
    for value in values:
        n += value
    return n

def balance(v):
    close(v['wetMass'], v['waterMass']+v['dryMass'])
    close(v['dryMass'], v['uncharacterizedDryMass']+ordered_sum(v['elementMasses'][k] for k in ELEMENTS))
    close(v['dryMass'], v['biodegradableDryMass']+v['remainingDryMass'])
    return v

def equal_vector(a, b):
    for k in FIELDS:
        close(a[k], b[k])
    for k in ELEMENTS:
        close(a['elementMasses'][k], b['elementMasses'][k])

def destination_id(value):
    need(type(value) is str and re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]{0,63}', value), 'Invalid destination ID')
    return value

def source(archive):
    checked = material.inspect_archive(archive)
    doc, replay = checked['document'], checked['replay']
    need(replay['status'] == 'READY' and replay['result'] is not None, 'V5 project replay must be READY')
    r, p = replay['result'], doc['transport']['operations']['engineering']['project']
    s = r['source']
    need(s['unit'] == 't/day' and s['stream'].startswith('municipal.'), 'Overlapping fleet/service load is not a municipal routing source')
    finite(s['availableWetMass']); finite(s['effectiveWetMass']); finite(s['share'], 1)
    need(s['effectiveWetMass'] <= s['availableWetMass'], 'Selected mass exceeds available mass')
    basis = dict(archiveSha256=digest(archive), projectId=p['id'], projectRevision=p['revision'], designYear=r['designYear'], representedDays=r['representedDays'], materialModelFingerprint=doc['model']['fingerprint'], sourceStream=s['stream'], selectedShare=s['share'], unit='t/day')
    components = [dict(componentIndex=i, componentName=v['name'], vector=balance(scale(v, 1))) for i,v in enumerate(r['streams'])]
    total = zero()
    for c in components:
        add(total, c['vector'])
    balance(total); close(total['wetMass'], s['effectiveWetMass'], 1e-9)
    return dict(basis=basis, source=dict(availableWetMass=s['availableWetMass'], selectedWetMass=s['effectiveWetMass'], outsideSelectionWetMass=s['availableWetMass']-s['effectiveWetMass'], vector=total, components=components, provenance=doc['provenance']))

def inspect_routing(archive):
    s = source(archive)
    return dict(status='PLAN_REQUIRED', scope=SCOPE, **s, planTemplate=dict(schema=SCHEMA, basis=s['basis'], destinations=[], allocations=[dict(componentIndex=c['componentIndex'], componentName=c['componentName'], shares=[]) for c in s['source']['components']]))

def read_plan(data):
    """Strict shared JSON plus reject nonzero tokens rounded to signed/unsigned zero."""
    value = shared.read_json(data)
    for match in re.finditer(rb'"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?', data):
        token = match.group()
        if not token.startswith(b'"'):
            significand = re.split(rb'[eE]', token, maxsplit=1)[0]
            need(float(token) != 0 or re.search(rb'[1-9]', significand) is None, 'Numeric plan token underflow')
    return value


def preview_routing(archive, plan_bytes):
    s = source(archive)
    p = shared.exact(read_plan(plan_bytes), ('schema','basis','destinations','allocations'), 'plan')
    need(p['schema'] == SCHEMA, 'Unsupported plan schema')
    shared.exact(p['basis'], s['basis'].keys(), 'basis')
    for k, v in s['basis'].items():
        actual = p['basis'][k]
        need((type(actual) in (int,float) if type(v) in (int,float) else type(actual) is type(v)) and actual == v, 'Stale or mismatched project/source basis')
    need(type(p['destinations']) is list and 1 <= len(p['destinations']) <= 16, 'One to sixteen explicit destinations required')
    dest = {}
    for d in p['destinations']:
        shared.exact(d, ('id','disposition'), 'destination')
        i = destination_id(d['id'])
        need(i not in dest and d['disposition'] in DISPOSITIONS, 'Duplicate destination or invalid disposition')
        dest[i] = dict(id=i, disposition=d['disposition'], vector=zero())
    need(type(p['allocations']) is list and len(p['allocations']) == len(s['source']['components']), 'Each component needs one allocation')
    routes = []
    for i,c in enumerate(s['source']['components']):
        row = shared.exact(p['allocations'][i], ('componentIndex','componentName','shares'), 'allocation')
        need(type(row['componentIndex']) in (int,float) and row['componentIndex'] == i and row['componentName'] == c['componentName'], 'Component identity or order differs')
        need(type(row['shares']) is list and 1 <= len(row['shares']) <= len(dest), 'Explicit component shares required')
        used, allocated, fraction = set(), zero(), 0
        for share in row['shares']:
            shared.exact(share, ('destinationId','fraction'), 'share')
            j = destination_id(share['destinationId'])
            need(j in dest and j not in used, 'Unknown or duplicate destination in allocation'); used.add(j)
            f = finite(share['fraction'], 1); fraction += f
            v = balance(scale(c['vector'], f)); add(allocated,v); add(dest[j]['vector'],v)
            routes.append(dict(componentIndex=i, componentName=c['componentName'], destinationId=j, fraction=f, vector=v))
        need(abs(fraction-1) <= 1e-12, 'Every component must allocate 100% explicitly; declare unresolved as needed')
        equal_vector(allocated,c['vector'])
    destinations = list(dest.values()); total = zero()
    for d in destinations:
        add(total,balance(d['vector']))
    balance(total); equal_vector(total,s['source']['vector'])
    unresolved = ordered_sum(d['vector']['wetMass'] for d in destinations if d['disposition']=='UNRESOLVED')
    return dict(status='PREVIEW', scope=SCOPE, **s, planSha256=digest(plan_bytes), routes=routes, destinations=destinations, closure=dict(status='BALANCED_WITHIN_TOLERANCE',allocated=total,unresolvedWetMass=unresolved), application='NOT_APPLIED',authenticity='NOT_ESTABLISHED', limitations=['ONE_SELECTED_MUNICIPAL_STREAM_ONLY','NO_PROCESS_TRANSFORMATION_OR_CAPACITY','ELEMENTAL_AND_BIODEGRADABLE_ARE_PARALLEL_DRY_MASS_VIEWS','OUTSIDE_SELECTION_COMPOSITION_UNKNOWN','DESTINATION_SUITABILITY_NOT_VERIFIED'])

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=('inspect','template','preview')); parser.add_argument('archive',type=Path); parser.add_argument('plan',type=Path,nargs='?'); parser.add_argument('--out',type=Path)
    args = parser.parse_args()
    try:
        need((args.command=='preview') == (args.plan is not None),'Preview requires exactly one plan; inspect takes none')
        archive = shared.bounded_file(args.archive,shared.MAX_BYTES)
        result = preview_routing(archive,shared.bounded_file(args.plan,shared.MAX_PART)) if args.command=='preview' else inspect_routing(archive)
        if args.command=='template':
            result = result['planTemplate']
        output = shared.json_bytes(result)
        if args.out is None:
            sys.stdout.buffer.write(output)
        else:
            with args.out.open('xb') as f:
                f.write(output)
    except (ValueError, OSError, OverflowError) as exc:
        print('MATERIAL ROUTING STOP:',exc,file=sys.stderr); return 1
    return 0

if __name__=='__main__':
    sys.exit(main())
