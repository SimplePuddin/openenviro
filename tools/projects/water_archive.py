#!/usr/bin/env python3
"""Offline V6 water archives using the genuine Python leachate solver.

The wrapper resolves only declared area/flow bindings. It never supplies a
climate, coefficient, pollutant concentration or treatment assumption.
"""
from pathlib import Path
import argparse
import hashlib
import math
import re
import sys
import json
import project_archive as shared
import engineering_archive as engine
import material_archive as material
from openenviro.leachate import calculate_water_balance, calculate_leachate_loads, screen_leachate_treatment

CONTRACT = shared.read_json(Path(__file__).with_name('water_contract.json').read_bytes())
MODEL = CONTRACT['model']
SCOPE = 'connected-city-water-v1'
STAGES = ('hydrology', 'quality', 'treatment')
SETTINGS = (*STAGES, 'metadata')
HYDROLOGY_NUMBERS = ('precipitationMm', 'runoffFraction', 'evapotranspirationDemandMm', 'externalWaterM3', 'storageCapacityM3', 'drainageFraction', 'collectionFraction')
QUALITY_SOURCES = ('hydrology.collected', 'hydrology.leakage', 'hydrology.drainage')
LIMITS = {'periods': 1200, 'surfaces': 32, 'pollutants': 32, 'cells': 12000}


def rows(value, maximum, label):
    shared.require(type(value) is list and len(value) <= maximum, 'Expected bounded array: ' + label)
    return value


def number(value):
    return None if value is None else engine.finite(value)


def identifier(value):
    value = shared.text(value, 'Surface or pollutant ID', 80, False)
    shared.require('\u0085' not in value, 'NEL is not portable in identifiers')
    return value


def period(value):
    return {'year': number(value['year']), 'month': number(value['month'])}


def numbers(value, keys):
    return {key: number(value[key]) for key in keys}


def parse_area(value):
    shared.require(type(value) is dict and 'kind' in value, 'Area source required')
    if value['kind'] == 'manual':
        shared.exact(value, ('kind', 'areaM2'), 'manual area')
        return {'kind': 'manual', 'areaM2': number(value['areaM2'])}
    shared.exact(value, ('kind', 'phase'), 'landfill phase area')
    shared.require(value['kind'] == 'landfill-phase', 'Unknown area source')
    return {'kind': 'landfill-phase', 'phase': number(value['phase'])}


def parse_hydrology(value):
    if value is None:
        return None
    shared.exact(value, ('timeStep', 'surfaces', 'periods'), 'hydrology')
    shared.require(value['timeStep'] in ('monthly', 'annual'), 'Explicit monthly or annual time step required')
    surfaces = []
    for surface in rows(value['surfaces'], LIMITS['surfaces'], 'initial surfaces'):
        shared.exact(surface, ('id', 'initialStorageM3'), 'initial surface')
        surfaces.append({'id': identifier(surface['id']), 'initialStorageM3': number(surface['initialStorageM3'])})
    periods, cells = [], 0
    for p in rows(value['periods'], LIMITS['periods'], 'hydrology periods'):
        shared.exact(p, ('year', 'month', 'surfaces'), 'hydrology period')
        values = rows(p['surfaces'], LIMITS['surfaces'], 'period surfaces')
        cells += len(values)
        shared.require(cells <= LIMITS['cells'], 'Hydrology cell limit exceeded')
        current = []
        for s in values:
            shared.exact(s, ('id', 'state', 'area', *HYDROLOGY_NUMBERS), 'water surface')
            shared.require(s['state'] in ('active', 'closed'), 'Explicit active or closed state required')
            current.append({'id': identifier(s['id']), 'state': s['state'], 'area': parse_area(s['area']), **numbers(s, HYDROLOGY_NUMBERS)})
        periods.append({**period(p), 'surfaces': current})
    return {'timeStep': value['timeStep'], 'surfaces': surfaces, 'periods': periods}


def parse_quality(value):
    if value is None:
        return None
    shared.exact(value, ('source', 'periods'), 'quality')
    shared.require(value['source'] is None or value['source'] in QUALITY_SOURCES, 'Explicit quality flow source required')
    periods, cells = [], 0
    for p in rows(value['periods'], LIMITS['periods'], 'quality periods'):
        shared.exact(p, ('year', 'month', 'pollutants'), 'quality period')
        values = rows(p['pollutants'], LIMITS['pollutants'], 'concentrations')
        cells += len(values)
        shared.require(cells <= LIMITS['cells'], 'Quality cell limit exceeded')
        current = []
        for c in values:
            shared.exact(c, ('id', 'concentrationMgL'), 'concentration')
            current.append({'id': identifier(c['id']), 'concentrationMgL': number(c['concentrationMgL'])})
        periods.append({**period(p), 'pollutants': current})
    return {'source': value['source'], 'periods': periods}


def parse_treatment(value):
    if value is None:
        return None
    shared.exact(value, ('source', 'periods'), 'treatment')
    shared.require(value['source'] == 'quality', 'Treatment requires explicit quality source')
    periods, cells = [], 0
    for p in rows(value['periods'], LIMITS['periods'], 'treatment periods'):
        keys = ('capacityM3PerDay', 'operatingDays', 'waterRecoveryFraction')
        shared.exact(p, ('year', 'month', *keys, 'pollutants'), 'treatment period')
        values = rows(p['pollutants'], LIMITS['pollutants'], 'treatment pollutants')
        cells += len(values)
        shared.require(cells <= LIMITS['cells'], 'Treatment cell limit exceeded')
        current = []
        for c in values:
            shared.exact(c, ('id', 'removalFraction', 'residualTransferFraction'), 'treatment pollutant')
            current.append({'id': identifier(c['id']), **numbers(c, ('removalFraction', 'residualTransferFraction'))})
        periods.append({**period(p), **numbers(p, keys), 'pollutants': current})
    return {'source': 'quality', 'periods': periods}


def parse_settings(value):
    shared.exact(value, SETTINGS, 'water settings')
    metadata = shared.exact(value['metadata'], ('climate',), 'metadata')
    climate = shared.exact(metadata['climate'], ('kind', 'citation', 'location', 'periodOfRecord', 'retrievedAt', 'note'), 'declared climate')
    shared.require(climate['kind'] in ('MEASURED', 'PUBLISHED', 'ASSUMPTION', 'SYNTHETIC'), 'Unsupported climate source declaration')
    source = {'kind': climate['kind']}
    for key in ('citation', 'location', 'periodOfRecord', 'retrievedAt', 'note'):
        source[key] = shared.text(climate[key], 'Climate ' + key, 2000 if key in ('citation', 'note') else 240)
    return {'hydrology': parse_hydrology(value['hydrology']), 'quality': parse_quality(value['quality']), 'treatment': parse_treatment(value['treatment']), 'metadata': {'climate': source}}


def parse_document(value):
    shared.exact(value, ('kind', 'schemaVersion', 'model', 'material', *SETTINGS, 'provenance'), 'water project')
    shared.require(value['kind'] == 'openenviro-water-project' and type(value['schemaVersion']) in (int, float) and value['schemaVersion'] == 1, 'Unsupported water version')
    shared.exact(value['model'], ('id', 'fingerprint'), 'model')
    shared.require(value['model'] == MODEL, 'Unsupported water model identity')
    shared.exact(value['provenance'], STAGES, 'provenance')
    return {'kind': 'openenviro-water-project', 'schemaVersion': 1, 'model': dict(MODEL), 'material': material.parse_document(value['material']), **parse_settings({key: value[key] for key in SETTINGS}), 'provenance': {key: engine.provenance(value['provenance'][key]) for key in STAGES}}


def snake(key):
    return re.sub(r'([A-Z])', lambda m: '_' + m[1].lower(), key)


def camel(key):
    return re.sub(r'_([a-z])', lambda m: m[1].upper(), key)


def map_keys(value, mapper):
    if type(value) is dict:
        return {mapper(key): map_keys(item, mapper) for key, item in value.items()}
    if type(value) is list:
        return [map_keys(item, mapper) for item in value]
    return value


def calculate(function, value):
    # Numerical work is delegated to the source Python SDK, never reimplemented.
    return map_keys(function(map_keys(value, snake)), camel)


def blocked(status, section, code, path):
    return {'status': status, 'issues': [{'section': section, 'code': code, 'path': path}], 'result': None}


def missing_period(p, step):
    return p['year'] is None or (step == 'monthly' and p['month'] is None)


def same_calendar(first, second):
    return [(p['year'], p['month']) for p in first] == [(p['year'], p['month']) for p in second]


def resolve_area(binding, p, surface_id, state, phase_rows):
    if binding['kind'] == 'manual':
        shared.require(binding['areaM2'] is not None, 'Missing manual area')
        return {'surfaceId': surface_id, **period(p), 'state': state, 'kind': 'manual', 'areaM2': binding['areaM2'], 'phase': None, 'phaseStartYear': None, 'phaseEndYear': None}
    phase = binding['phase']
    shared.require(type(phase) in (int, float) and math.isfinite(phase) and phase == int(phase) and 1 <= phase <= 9007199254740991, 'Invalid phase identifier')
    row = next((r for r in phase_rows or [] if r['phase'] == phase), None)
    shared.require(row is not None, 'Selected landfill phase is unavailable')
    start, end, area = row['startYear'], row['endYear'], row['baseArea']
    shared.require(type(start) in (int, float) and type(end) in (int, float) and type(area) in (int, float) and math.isfinite(area), 'Phase footprint unavailable')
    shared.require(start <= p['year'] <= end if state == 'active' else p['year'] > end, 'Phase/year does not match explicit state')
    return {'surfaceId': surface_id, **period(p), 'state': state, 'kind': 'landfill-phase', 'areaM2': area, 'phase': phase, 'phaseStartYear': start, 'phaseEndYear': end}


def replay_settings(value, phase_rows=None):
    d = parse_settings(value)
    h = d['hydrology']
    if h is None or not h['surfaces'] or not h['periods']:
        return blocked('MISSING_INPUT', 'hydrology', 'MISSING_INPUT', 'hydrology')
    if any(s['initialStorageM3'] is None for s in h['surfaces']) or any(missing_period(p, h['timeStep']) or not p['surfaces'] or any(any(s[key] is None for key in HYDROLOGY_NUMBERS) or (s['area']['areaM2'] is None if s['area']['kind'] == 'manual' else s['area']['phase'] is None) for s in p['surfaces']) for p in h['periods']):
        return blocked('MISSING_INPUT', 'hydrology', 'MISSING_INPUT', 'hydrology')
    if phase_rows is None and any(s['area']['kind'] == 'landfill-phase' for p in h['periods'] for s in p['surfaces']):
        return blocked('MISSING_INPUT', 'hydrology', 'SOURCE_UNAVAILABLE', 'hydrology.periods[].surfaces[].area')
    area_bindings, selected, periods = [], {}, []
    try:
        for p in h['periods']:
            used, surfaces = set(), []
            for s in p['surfaces']:
                source = resolve_area(s['area'], p, s['id'], s['state'], phase_rows)
                if source['phase'] is not None:
                    shared.require(source['phase'] not in used, 'Full phase footprint cannot be counted twice in a period')
                    used.add(source['phase'])
                    shared.require(s['id'] not in selected or selected[s['id']] == source['phase'], 'Persistent storage cannot move between phases')
                    selected[s['id']] = source['phase']
                area_bindings.append(source)
                surfaces.append({key: v for key, v in s.items() if key != 'area'} | {'areaM2': source['areaM2']})
            periods.append({**period(p), 'surfaces': surfaces})
    except (ValueError, OverflowError, ZeroDivisionError):
        return blocked('INVALID', 'hydrology', 'SOURCE_UNAVAILABLE', 'hydrology.periods[].surfaces[].area')
    try:
        hydrology = calculate(calculate_water_balance, {'timeStep': h['timeStep'], 'surfaces': h['surfaces'], 'periods': periods})
    except (ValueError, OverflowError, ZeroDivisionError):
        return blocked('INVALID', 'hydrology', 'CALCULATION', 'hydrology')
    quality, treatment = None, None
    if d['treatment'] is not None and d['quality'] is None:
        return blocked('MISSING_INPUT', 'treatment', 'MISSING_INPUT', 'quality')
    if d['quality'] is not None:
        q = d['quality']
        if q['source'] is None or not q['periods'] or any(missing_period(p, h['timeStep']) or not p['pollutants'] or any(c['concentrationMgL'] is None for c in p['pollutants']) for p in q['periods']):
            return blocked('MISSING_INPUT', 'quality', 'MISSING_INPUT', 'quality')
        if not same_calendar(h['periods'], q['periods']):
            return blocked('INVALID', 'quality', 'CALENDAR_MISMATCH', 'quality.periods')
        field = {'hydrology.collected': 'collectedM3', 'hydrology.leakage': 'leakageM3', 'hydrology.drainage': 'drainageM3'}[q['source']]
        try:
            quality = calculate(calculate_leachate_loads, {'timeStep': h['timeStep'], 'periods': [{**period(p), 'volumeM3': hydrology['rows'][i][field], 'pollutants': p['pollutants']} for i, p in enumerate(q['periods'])]})
        except (ValueError, OverflowError, ZeroDivisionError):
            return blocked('INVALID', 'quality', 'CALCULATION', 'quality')
    if d['treatment'] is not None:
        t = d['treatment']
        if not t['periods'] or any(missing_period(p, h['timeStep']) or any(p[key] is None for key in ('capacityM3PerDay', 'operatingDays', 'waterRecoveryFraction')) or not p['pollutants'] or any(c['removalFraction'] is None or c['residualTransferFraction'] is None for c in p['pollutants']) for p in t['periods']):
            return blocked('MISSING_INPUT', 'treatment', 'MISSING_INPUT', 'treatment')
        if not same_calendar(d['quality']['periods'], t['periods']):
            return blocked('INVALID', 'treatment', 'CALENDAR_MISMATCH', 'treatment.periods')
        if any([c['id'] for c in p['pollutants']] != [c['id'] for c in quality['rows'][i]['pollutants']] for i, p in enumerate(t['periods'])):
            return blocked('INVALID', 'treatment', 'INVALID_INPUT', 'treatment.periods[].pollutants')
        try:
            treatment = calculate(screen_leachate_treatment, {'timeStep': h['timeStep'], 'periods': [{**p, 'influentVolumeM3': quality['rows'][i]['volumeM3'], 'pollutants': [{**c, 'influentConcentrationMgL': quality['rows'][i]['pollutants'][j]['concentrationMgL']} for j, c in enumerate(p['pollutants'])]} for i, p in enumerate(t['periods'])]})
        except (ValueError, OverflowError, ZeroDivisionError):
            return blocked('INVALID', 'treatment', 'CALCULATION', 'treatment')
    warnings = ['CONCEPTUAL_WATER_BALANCE_NOT_HELP', 'DECLARED_CLIMATE_SOURCE_NOT_INDEPENDENTLY_VERIFIED', 'NO_DISCHARGE_OR_TREATMENT_APPROVAL', 'WATER_STAGES_DO_NOT_CHANGE_MUNICIPAL_MASS_OR_METHANE']
    if any(s['kind'] == 'manual' for s in area_bindings):
        warnings.append('MANUAL_CATCHMENT_AREAS_NOT_SPATIALLY_VERIFIED')
    if d['metadata']['climate']['kind'] == 'PUBLISHED' and not shared.js_trim(d['metadata']['climate']['citation']):
        warnings.append('PUBLISHED_CLIMATE_CITATION_MISSING')
    result = {'hydrology': hydrology, 'quality': quality, 'treatment': treatment, 'source': {'areaBindings': area_bindings, 'qualityFlowSource': d['quality']['source'] if d['quality'] else None, 'treatmentSource': 'quality' if d['treatment'] else None}, 'warnings': warnings}
    shared.json_bytes(result)
    return {'status': 'READY', 'issues': [], 'result': result}


def replay_document(value):
    d = parse_document(value)
    base = material.replay_document(d['material'])
    if base['status'] != 'READY':
        return {'status': base['status'], 'issues': [dict(i) for i in base['issues']], 'result': None}
    table = base['result']['transport']['operations']['engineering']['tables']['phases']
    keys = table['columns']
    phases = [{key: row[keys.index(key)] for key in ('phase', 'startYear', 'endYear', 'baseArea')} for row in table['rows']]
    replay = replay_settings({key: d[key] for key in SETTINGS}, phases)
    if replay['status'] != 'READY':
        return replay
    result = {'material': base['result'], 'designYear': base['result']['designYear'], 'representedDays': base['result']['representedDays'], **replay['result'], 'warnings': [*base['result']['warnings'], *replay['result']['warnings']]}
    shared.json_bytes(result)
    return {'status': 'READY', 'issues': [], 'result': result}


def pack_project(value):
    document = parse_document(value)
    project, results = shared.json_bytes(document), shared.json_bytes(replay_document(document))
    manifest = {'format': 'openenviro-project-archive', 'version': 6, 'scope': SCOPE, 'encoding': 'UTF-8', 'compression': 'STORE', 'resultPolicy': {'absoluteTolerance': 1e-7, 'relativeTolerance': 1e-10}, 'entries': [{'name': name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()} for name, data in (('project.json', project), ('results.json', results))]}
    return shared.encode_zip({'manifest.json': shared.json_bytes(manifest), 'project.json': project, 'results.json': results})


def inspect_archive(data):
    parts = shared.decode_zip(data)
    m = shared.read_json(parts['manifest.json'])
    shared.exact(m, ('format', 'version', 'scope', 'encoding', 'compression', 'resultPolicy', 'entries'), 'manifest')
    shared.require(m['format'] == 'openenviro-project-archive' and type(m['version']) in (int, float) and m['version'] == 6 and m['scope'] == SCOPE and m['encoding'] == 'UTF-8' and m['compression'] == 'STORE', 'Unsupported water archive')
    shared.exact(m['resultPolicy'], ('absoluteTolerance', 'relativeTolerance'), 'policy')
    shared.require(m['resultPolicy'] == {'absoluteTolerance': 1e-7, 'relativeTolerance': 1e-10}, 'Unsupported replay tolerances')
    shared.require(type(m['entries']) is list and len(m['entries']) == 2, 'Invalid entry list')
    for entry, name in zip(m['entries'], ('project.json', 'results.json')):
        shared.exact(entry, ('name', 'bytes', 'sha256'), 'entry')
        shared.require(entry['name'] == name and type(entry['bytes']) in (int, float) and entry['bytes'] == len(parts[name]) and type(entry['sha256']) is str and entry['sha256'] == hashlib.sha256(parts[name]).hexdigest(), 'Water SHA-256/size mismatch')
    document = parse_document(shared.read_json(parts['project.json']))
    replay = replay_document(document)
    shared.require(shared.results_agree(replay, shared.read_json(parts['results.json'])), 'Stored water results do not reproduce')
    return {'document': document, 'replay': replay, 'integrity': 'CHECKED', 'resultStatus': 'REPRODUCED'}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('inspect', 'validate', 'replay', 'pack'))
    parser.add_argument('input', type=Path)
    parser.add_argument('--out', type=Path, help='New local output; never overwrites an existing path.')
    args = parser.parse_args(argv)
    try:
        if args.command == 'pack':
            shared.require(args.out is not None and args.out.suffix == '.openenviro', 'Pack requires --out ending in .openenviro')
            output = pack_project(shared.read_json(shared.bounded_file(args.input, shared.MAX_PART)))
            with args.out.open('xb') as f:
                f.write(output)
            print(json.dumps({'status': 'PACKED', 'bytes': len(output), 'sha256': hashlib.sha256(output).hexdigest(), 'scope': SCOPE}))
        else:
            checked = inspect_archive(shared.bounded_file(args.input, shared.MAX_BYTES))
            project = checked['document']['material']['transport']['operations']['engineering']['project']
            result = checked['replay'] if args.command == 'replay' else {'status': 'VALID', 'integrity': checked['integrity'], 'resultStatus': checked['resultStatus'], 'calculationStatus': checked['replay']['status'], 'scope': SCOPE, 'id': project['id'], 'title': project['title'], 'model': checked['document']['model']}
            output = shared.json_bytes(result)
            if args.out is None:
                sys.stdout.buffer.write(output)
            else:
                with args.out.open('xb') as f:
                    f.write(output)
        return 0
    except (OSError, ValueError, OverflowError) as error:
        print(json.dumps({'status': 'ERROR', 'error': str(error)}, ensure_ascii=True), file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
