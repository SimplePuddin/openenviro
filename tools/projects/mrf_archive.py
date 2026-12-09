#!/usr/bin/env python3
"""Strict offline V7 MRF replay using independent real Python SDK engines.

The material base and optional complete WaterProject retain their own contracts.
The annual alternative replaces only an explicitly selected direct-landfill share.
No archive extraction, network access, implicit source or chemistry is provided.
"""
from pathlib import Path
import argparse
from dataclasses import asdict
import hashlib
import json
import math
import re
import sys
import project_archive as shared
import engineering_archive as engine
import material_archive as material
import water_archive as water
from openenviro.mrf import calculate_mrf, estimate_mrf_revenue

CONTRACT = shared.read_json(Path(__file__).with_name('mrf_contract.json').read_bytes())
MODEL = CONTRACT['model']
SCOPE = 'connected-city-mrf-v1'
ELEMENTS = ('C', 'H', 'O', 'N', 'S', 'P')
COMPONENT_NUMBERS = ('wetMass', 'waterMass', 'dryMass', 'uncharacterizedDryMass', 'biodegradableDryMass', 'remainingDryMass')
STAGE_NUMBERS = ('capacityTonnesPerHour', 'operatingHours', 'availabilityFraction')
SETTINGS = ('periodDays', 'source', 'stages', 'pricing', 'landfill', 'metadata')
PROVENANCE = ('mrf', 'revenue', 'landfill')
ANNUAL_ASSUMPTION = 'repeat-declared-composition-and-hours-per-day'
LIMITS = {'components': 30, 'stages': 8, 'productsPerStage': 8, 'periodDays': 366, 'identifierLength': 160}


def rows(value, maximum, label):
    shared.require(type(value) is list and len(value) <= maximum, 'Expected bounded array: ' + label)
    return value


def number(value):
    return None if value is None else engine.finite(value)


def identifier(value):
    value = shared.text(value, 'Material or process ID', 160, False)
    shared.require('\u0085' not in value, 'NEL is not portable in identifiers')
    return value


def numbers(value, keys):
    return {key: number(value[key]) for key in keys}


def ids(value):
    return [identifier(item) for item in rows(value, 30, 'component identifiers')]


def parse_component(value):
    shared.exact(value, ('id', *COMPONENT_NUMBERS, 'elementMasses'), 'MRF component')
    shared.exact(value['elementMasses'], ELEMENTS, 'six element masses')
    return {'id': identifier(value['id']), **numbers(value, COMPONENT_NUMBERS), 'elementMasses': numbers(value['elementMasses'], ELEMENTS)}


def parse_allocations(value):
    result = []
    for row in rows(value, 30, 'component allocations'):
        shared.exact(row, ('componentId', 'fraction'), 'component allocation')
        result.append({'componentId': identifier(row['componentId']), 'fraction': number(row['fraction'])})
    return result


def parse_stage(value):
    shared.exact(value, ('id', *STAGE_NUMBERS, 'products', 'otherOutflow'), 'MRF stage')
    products = []
    for product in rows(value['products'], 8, 'stage products'):
        shared.exact(product, ('id', 'targetComponentIds', 'allocations'), 'stage product')
        products.append({'id': identifier(product['id']), 'targetComponentIds': ids(product['targetComponentIds']), 'allocations': parse_allocations(product['allocations'])})
    other = shared.exact(value['otherOutflow'], ('id', 'allocations'), 'named other outflow')
    return {'id': identifier(value['id']), **numbers(value, STAGE_NUMBERS), 'products': products, 'otherOutflow': {'id': identifier(other['id']), 'allocations': parse_allocations(other['allocations'])}}


def parse_declaration(value):
    shared.exact(value, ('kind', 'citation', 'location', 'periodOfRecord', 'retrievedAt', 'note'), 'declared input source')
    shared.require(value['kind'] in ('MEASURED', 'PUBLISHED', 'ASSUMPTION', 'SYNTHETIC'), 'Unknown declared source kind')
    return {'kind': value['kind'], **{key: shared.text(value[key], 'Source ' + key, 2000 if key in ('citation', 'note') else 240) for key in ('citation', 'location', 'periodOfRecord', 'retrievedAt', 'note')}}


def parse_pricing(value):
    if value is None:
        return None
    shared.exact(value, ('currency', 'priceDate', 'source', 'products'), 'potential product pricing')
    source = shared.exact(value['source'], ('kind', 'citation'), 'price source')
    shared.require(source['kind'] in ('MEASURED', 'PUBLISHED', 'ASSUMPTION', 'SYNTHETIC'), 'Unknown price source kind')
    products = []
    for row in rows(value['products'], 64, 'product prices'):
        shared.exact(row, ('productId', 'marketedFraction', 'pricePerTonne'), 'product price')
        products.append({'productId': identifier(row['productId']), 'marketedFraction': number(row['marketedFraction']), 'pricePerTonne': number(row['pricePerTonne'])})
    return {'currency': shared.text(value['currency'], 'Currency label', 3), 'priceDate': shared.text(value['priceDate'], 'Price date', 10),
            'source': {'kind': source['kind'], 'citation': shared.text(source['citation'], 'Price citation', 2000)}, 'products': products}


def parse_landfill_link(value):
    if value is None:
        return None
    shared.exact(value, ('startYear', 'endYear', 'assumption', 'routes', 'citation', 'note'), 'annual landfill link')
    shared.require(value['assumption'] is None or value['assumption'] == ANNUAL_ASSUMPTION, 'Unsupported annual assumption')
    routes = []
    for route in rows(value['routes'], 81, 'terminal destinations'):
        shared.exact(route, ('key', 'destination'), 'terminal destination')
        shared.require(route['destination'] is None or route['destination'] in ('landfill', 'external'), 'Explicit landfill or external destination required')
        routes.append({'key': shared.text(route['key'], 'Terminal stream key', 2048), 'destination': route['destination']})
    return {'startYear': number(value['startYear']), 'endYear': number(value['endYear']), 'assumption': value['assumption'], 'routes': routes,
            'citation': shared.text(value['citation'], 'Annual assumption citation', 2000), 'note': shared.text(value['note'], 'Annual assumption note', 2000)}


def parse_settings(value):
    shared.exact(value, SETTINGS, 'MRF settings')
    shared.require(type(value['source']) is dict and 'kind' in value['source'], 'Explicit feed source required')
    source = value['source']
    if source['kind'] == 'manual':
        shared.exact(source, ('kind', 'components'), 'manual feed')
        source = {'kind': 'manual', 'components': [parse_component(item) for item in rows(source['components'], 30, 'manual components')]}
    else:
        shared.exact(source, ('kind', 'componentIds'), 'material feed')
        shared.require(source['kind'] == 'material', 'Unsupported feed source')
        source = {'kind': 'material', 'componentIds': ids(source['componentIds'])}
    metadata = shared.exact(value['metadata'], ('feed', 'process'), 'source metadata')
    return {'periodDays': number(value['periodDays']), 'source': source, 'stages': [parse_stage(stage) for stage in rows(value['stages'], 8, 'serial MRF stages')],
            'pricing': parse_pricing(value['pricing']), 'landfill': parse_landfill_link(value['landfill']),
            'metadata': {key: parse_declaration(metadata[key]) for key in ('feed', 'process')}}


def parse_document(value):
    shared.exact(value, ('kind', 'schemaVersion', 'model', 'material', 'water', 'mrf', 'provenance'), 'MRF project')
    shared.require(value['kind'] == 'openenviro-mrf-project' and type(value['schemaVersion']) in (int, float) and value['schemaVersion'] == 1, 'Unsupported MRF document version')
    shared.exact(value['model'], ('id', 'fingerprint'), 'model')
    shared.require(value['model'] == MODEL, 'Unsupported MRF numerical identity')
    base = material.parse_document(value['material'])
    included_water = None if value['water'] is None else water.parse_document(value['water'])
    shared.require(included_water is None or included_water['material'] == base, 'Included water and MRF projects must share the same complete material base')
    shared.exact(value['provenance'], PROVENANCE, 'MRF provenance groups')
    return {'kind': 'openenviro-mrf-project', 'schemaVersion': 1, 'model': dict(MODEL), 'material': base, 'water': included_water,
            'mrf': parse_settings(value['mrf']), 'provenance': {key: engine.provenance(value['provenance'][key]) for key in PROVENANCE}}


def snake(key):
    return key if key in ELEMENTS else re.sub(r'([A-Z])', lambda match: '_' + match[1].lower(), key)


def camel(key):
    return key if key in ELEMENTS else re.sub(r'_([a-z])', lambda match: match[1].upper(), key)


def map_keys(value, mapper):
    if type(value) is dict:
        return {mapper(key): map_keys(item, mapper) for key, item in value.items()}
    if type(value) is list:
        return [map_keys(item, mapper) for item in value]
    return value


def calculate(function, value):
    return map_keys(function(map_keys(value, snake)), camel)


def contains_null(value):
    if value is None:
        return True
    if type(value) is list:
        return any(contains_null(item) for item in value)
    if type(value) is dict:
        return any(contains_null(item) for item in value.values())
    return False


def blocked(status, section, code, path):
    return {'status': status, 'issues': [{'section': section, 'code': code, 'path': path}], 'result': None}


def from_material(value, period_days):
    return [{'id': row['name'], **{key: row[key] * period_days for key in COMPONENT_NUMBERS},
             'elementMasses': {key: row['elementMasses'][key] * period_days for key in ELEMENTS}} for row in value['streams']]


def nonnegative(value, label):
    engine.finite(value)
    shared.require(value >= 0, label + ' must be nonnegative')
    return value


def close(first, second):
    return abs(first - second) <= 1e-7 + 1e-10 * max(abs(first), abs(second))


def landfill_design(settings, annual):
    shared.require(settings['sizingMode'] in ('manual', 'automatic'), 'Unknown landfill sizing mode')
    shared.require(math.isfinite(settings['liftHeight']) and settings['liftHeight'] > 0, 'A positive lift height is required')
    inputs = [engine.LandfillCapacityYear(year=row['year'], annual_landfill=row['annualLandfill'], compacted_density=settings['compactedDensity'], cover_fraction_of_waste_volume=settings['coverFraction']) for row in annual]
    demand = engine.calculate_landfill_capacity_schedule(inputs, settings['reserveFraction'])
    g = settings['geometry']
    automatic = engine.calculate_landfill_sizing(engine.LandfillSizingInput(occupied_volume=demand['occupied_volume'], height=g['height'], side_slope=g['sideSlope'],
        aspect_ratio=settings['aspectRatio'], reserve_fraction=settings['reserveFraction'], support_area_fraction=g['supportAreaFraction'],
        dimension_increment=settings['dimensionIncrement'], max_site_area=settings['maxSiteArea']))
    geometry = automatic['geometry'] if settings['sizingMode'] == 'automatic' else engine.calculate_landfill_geometry(engine.geometry_input(g))
    actual = None if geometry is None else engine.geometry_input(engine.native(geometry))
    capacity = engine.calculate_landfill_capacity_schedule(inputs, settings['reserveFraction'], 0 if geometry is None else geometry['gross_volume'])
    lifts = None if actual is None else engine.calculate_landfill_lifts(actual, settings['liftHeight'])
    ends = engine.landfill_phase_end_years(annual[0]['year'], annual[-1]['year'], int(settings['yearsPerPhase']))
    plan = None if actual is None else engine.calculate_landfill_phases(actual, capacity['rows'], ends, settings['reserveFraction'])
    area = 0 if geometry is None else geometry['total_site_area']
    return {'capacity': engine.native(capacity), 'automatic': engine.native(automatic), 'geometry': engine.native(geometry),
            'lifts': engine.native(lifts), 'plan': engine.native(plan), 'totalSiteArea': area, 'siteAreaAdequate': area <= settings['maxSiteArea']}


def calculate_landfill_alternative(value, context, run_annual_period):
    settings = parse_landfill_link(value)
    load = context['material']['physical']['load']
    shared.require(load['stream'] == 'municipal.directLandfill', 'Only explicit direct-landfill source can replace this municipal branch')
    shared.require(settings['assumption'] == ANNUAL_ASSUMPTION and settings['startYear'] is not None and settings['endYear'] is not None, 'Explicit annual range and repeat assumption required')
    start, end = settings['startYear'], settings['endYear']
    shared.require(float(start).is_integer() and float(end).is_integer() and abs(start) <= 2**53-1 and abs(end) <= 2**53-1 and start <= end, 'Invalid annual application range')
    for key in ('baseYear', 'basePopulation', 'annualPopulationGrowth', 'startYear', 'endYear', 'baseWasteRate', 'annualWasteRateGrowth', 'recyclingFraction', 'compostFractionOfResidual', 'compostRejectFraction', 'daysInYear'):
        engine.finite(context['projection'][key])
    schedule = engine.project_landfill_schedule(**engine.kwargs(context['projection']))
    shared.require(len(schedule.rows) <= 200 and start >= schedule.start_year and end <= schedule.end_year, 'Annual application must lie within city schedule')
    nonnegative(load['share'], 'Source share')
    shared.require(load['share'] <= 1, 'Source share exceeds one')
    destinations = {}
    for route in settings['routes']:
        shared.require(route['destination'] is not None, 'Missing terminal destination')
        shared.require(route['key'] not in destinations, 'Duplicate terminal destination')
        destinations[route['key']] = route['destination']
    terminal_keys = None
    result_rows = []
    for source in schedule.rows:
        row = engine.native(asdict(source))
        applied = start <= row['year'] <= end
        result = {'year': row['year'], 'representedDays': row['daysInYear'], 'applied': applied,
            'annualGenerated': row['annualGenerated'], 'baselineRecycled': row['annualRecycled'], 'baselineCompostRetained': row['annualCompostRetained'],
            'baselineLandfill': row['annualLandfill'], 'selectedInput': 0, 'productOutput': 0, 'rejectOutput': 0, 'bypassOutput': 0, 'otherOutput': 0,
            'landfillOutput': 0, 'externalOutput': 0, 'alternativeLandfill': row['annualLandfill'], 'municipalBalanceError': row['annualMassBalanceError'], 'mrfBalanceError': 0, 'terminalMasses': []}
        result_rows.append(result)
        if not applied:
            continue
        process = run_annual_period(row['year'], row['daysInYear'], row['dailyDirectLandfill'])
        expected = row['annualDirectLandfill'] * load['share']
        nonnegative(process['inputWetMass'], 'Annual MRF input')
        shared.require(close(process['inputWetMass'], expected) and process['inputWetMass'] <= row['annualDirectLandfill'] + 1e-7, 'MRF input does not equal selected available share')
        keys = [stream['key'] for stream in process['terminalStreams']]
        shared.require(0 < len(keys) <= 81 and len(set(keys)) == len(keys) and len(keys) == len(destinations) and all(key in destinations for key in keys), 'Every terminal stream requires one explicit destination')
        shared.require(terminal_keys is None or terminal_keys == keys, 'Terminal identities changed between annual replays')
        terminal_keys = keys
        result['selectedInput'] = expected
        for stream in process['terminalStreams']:
            mass = nonnegative(stream['wetMass'], 'Annual terminal wet mass')
            field = {'product': 'productOutput', 'reject': 'rejectOutput', 'bypass': 'bypassOutput', 'other': 'otherOutput'}.get(stream['category'])
            shared.require(field is not None, 'Unknown terminal category')
            result[field] += mass
            result['landfillOutput' if destinations[stream['key']] == 'landfill' else 'externalOutput'] += mass
            result['terminalMasses'].append(mass)
        result['mrfBalanceError'] = process['inputWetMass'] - result['landfillOutput'] - result['externalOutput']
        engine.finite(process['massBalanceError'])
        shared.require(close(process['inputWetMass'], result['landfillOutput'] + result['externalOutput']) and abs(process['massBalanceError']) <= 1e-7 + 1e-10 * process['inputWetMass'], 'Annual MRF mass balance failed')
        result['alternativeLandfill'] = row['annualLandfill'] - expected + result['landfillOutput']
        nonnegative(result['alternativeLandfill'], 'Alternative landfill intake')
        result['municipalBalanceError'] = ((row['annualGenerated'] - row['annualRecycled']) - row['annualCompostRetained']) - result['alternativeLandfill'] - result['externalOutput']
        shared.require(close(row['annualGenerated'], row['annualRecycled'] + row['annualCompostRetained'] + result['alternativeLandfill'] + result['externalOutput']), 'Alternative municipal mass balance failed')
    shared.require(terminal_keys is not None, 'No annual period selected')
    for row in result_rows:
        if not row['applied']:
            row['terminalMasses'] = [0] * len(terminal_keys)
    total = lambda key: sum(row[key] for row in result_rows)
    totals = {out: total(key) for out, key in [('generated', 'annualGenerated'), ('baselineLandfill', 'baselineLandfill'), ('selectedInput', 'selectedInput'),
        ('productOutput', 'productOutput'), ('rejectOutput', 'rejectOutput'), ('bypassOutput', 'bypassOutput'), ('otherOutput', 'otherOutput'),
        ('landfillOutput', 'landfillOutput'), ('externalOutput', 'externalOutput'), ('alternativeLandfill', 'alternativeLandfill')]}
    baseline = landfill_design(context['landfill'], [{'year': row['year'], 'annualLandfill': row['baselineLandfill']} for row in result_rows])
    alternative = landfill_design(context['landfill'], [{'year': row['year'], 'annualLandfill': row['alternativeLandfill']} for row in result_rows])
    result = {'assumption': ANNUAL_ASSUMPTION, 'source': {'stream': 'municipal.directLandfill', 'share': load['share'], 'startYear': start, 'endYear': end},
        'terminalKeys': terminal_keys, 'destinations': [destinations[key] for key in terminal_keys], 'rows': result_rows, 'totals': totals,
        'baseline': baseline, 'alternative': alternative,
        'delta': {'landfillMass': alternative['capacity']['totalLandfillMass'] - baseline['capacity']['totalLandfillMass'],
                  'occupiedVolume': alternative['capacity']['occupiedVolume'] - baseline['capacity']['occupiedVolume'],
                  'targetAirspace': alternative['capacity']['targetAirspace'] - baseline['capacity']['targetAirspace'],
                  'siteArea': alternative['totalSiteArea'] - baseline['totalSiteArea']},
        'warnings': ['EXPLICIT_REPEATED_MRF_COMPOSITION_AND_HOURS_PER_DAY', 'ALTERNATIVE_DOES_NOT_MUTATE_BASELINE', 'EXTERNAL_MRF_OUTFLOWS_ARE_NOT_VERIFIED_RECYCLING',
                     'NO_AUTOMATIC_GAS_WATER_OR_CHEMISTRY_REBINDING', 'LANDFILL_STRESS_NOT_RECALCULATED', 'NO_AD_WTE_OR_RECIRCULATION_MODEL']}
    json.dumps(result, ensure_ascii=False, allow_nan=False)
    return result


def replay_settings(value, context=None):
    context = {} if context is None else context
    settings = parse_settings(value)
    source = settings['source']
    if settings['periodDays'] is None or not settings['stages'] or contains_null(settings['stages']) or (source['kind'] == 'manual' and (not source['components'] or contains_null(source['components']))) or (source['kind'] == 'material' and not source['componentIds']):
        return blocked('MISSING_INPUT', 'mrf', 'MISSING_INPUT', 'process')
    linked = context.get('material') if source['kind'] == 'material' else None
    if source['kind'] == 'material' and linked is None:
        return blocked('MISSING_INPUT', 'mrf', 'SOURCE_UNAVAILABLE', 'source')
    if source['kind'] == 'material' and source['componentIds'] != [row['name'] for row in linked['streams']]:
        return blocked('INVALID', 'mrf', 'SOURCE_MISMATCH', 'source.componentIds')
    try:
        process_input = {'periodDays': settings['periodDays'], 'components': from_material(linked, settings['periodDays']) if linked is not None else source['components'], 'stages': settings['stages']}
        process = calculate(calculate_mrf, process_input)
        json.dumps(process, ensure_ascii=False, allow_nan=False)
    except (ValueError, OverflowError, ZeroDivisionError):
        return blocked('INVALID', 'mrf', 'CALCULATION', 'process')
    revenue = None
    if settings['pricing'] is not None:
        pricing = settings['pricing']
        if not shared.js_trim(pricing['currency']) or not shared.js_trim(pricing['priceDate']) or not shared.js_trim(pricing['source']['citation']) or contains_null(pricing['products']):
            return blocked('MISSING_INPUT', 'revenue', 'MISSING_INPUT', 'pricing')
        try:
            revenue = calculate(estimate_mrf_revenue, {'process': process_input, 'pricing': pricing})
            json.dumps(revenue, ensure_ascii=False, allow_nan=False)
        except (ValueError, OverflowError, ZeroDivisionError):
            return blocked('INVALID', 'revenue', 'CALCULATION', 'pricing')
    landfill = None
    if settings['landfill'] is not None:
        link = settings['landfill']
        if link['startYear'] is None or link['endYear'] is None or link['assumption'] is None or not link['routes'] or any(route['destination'] is None for route in link['routes']):
            return blocked('MISSING_INPUT', 'landfill-link', 'MISSING_INPUT', 'landfill')
        if source['kind'] != 'material':
            return blocked('INVALID', 'landfill-link', 'SOURCE_MISMATCH', 'source')
        annual = context.get('annual')
        if annual is None:
            return blocked('MISSING_INPUT', 'landfill-link', 'SOURCE_UNAVAILABLE', 'landfill')
        load = annual['material']['physical']['load']
        if load['stream'] != 'municipal.directLandfill' or linked['source']['stream'] != 'municipal.directLandfill' or load['share'] != linked['source']['share'] or [row['name'] for row in annual['material']['physical']['components']] != source['componentIds']:
            return blocked('INVALID', 'landfill-link', 'SOURCE_MISMATCH', 'landfill.source')
        try:
            def run_period(_year, days, daily_direct):
                character = material.replay_characterization({key: annual['material'][key] for key in ('physical', 'elemental', 'biodegradability')}, {'municipal.directLandfill': daily_direct})
                shared.require(character['status'] == 'READY', 'Annual characterization failed')
                current = calculate(calculate_mrf, {'periodDays': days, 'components': from_material(character['result'], days),
                    'stages': [{**stage, 'operatingHours': (stage['operatingHours'] / process_input['periodDays']) * days} for stage in process_input['stages']]})
                categories = {'product': 'product', 'other': 'other', 'capacity-bypass': 'bypass', 'final-reject': 'reject'}
                return {'inputWetMass': current['totals']['input']['wetMass'], 'massBalanceError': current['totals']['balanceErrors']['wetMass'],
                    'terminalStreams': [{'key': stream['key'], 'category': categories[stream['kind']], 'wetMass': stream['totals']['wetMass']} for stream in current['terminalStreams']]}
            landfill = calculate_landfill_alternative(link, annual, run_period)
        except (ValueError, OverflowError, ZeroDivisionError):
            return blocked('INVALID', 'landfill-link', 'CALCULATION', 'landfill')
    resolved = {'kind': source['kind'], 'componentIds': [row['id'] for row in process_input['components']], 'periodDays': process_input['periodDays'],
        'sourceUnit': 't/day' if linked is not None else 't/period', 'processUnit': 'tonnes/period', 'stream': None if linked is None else linked['source']['stream'],
        'share': None if linked is None else linked['source']['share'], 'availableDailyWetMass': None if linked is None else linked['source']['availableWetMass'],
        'selectedDailyWetMass': None if linked is None else linked['source']['effectiveWetMass'],
        'designYear': context.get('designYear') if linked is not None else None, 'representedDays': context.get('representedDays') if linked is not None else None}
    warnings = ['DECLARED_MRF_INPUTS_NOT_INDEPENDENTLY_VERIFIED', 'MECHANICAL_ROUTING_NOT_REACTION_OR_MARKET_CERTIFICATION', 'NO_AD_WTE_OR_RECIRCULATION_MODEL',
        *process['warnings'], *(revenue['warnings'] if revenue is not None else []), *(landfill['warnings'] if landfill is not None else [])]
    for key, declared in settings['metadata'].items():
        if declared['kind'] == 'PUBLISHED' and not shared.js_trim(declared['citation']):
            warnings.append('PUBLISHED_' + key.upper() + '_CITATION_MISSING')
    result = {'source': resolved, 'process': process, 'revenue': revenue, 'landfill': landfill, 'warnings': list(dict.fromkeys(warnings))}
    try:
        json.dumps(result, ensure_ascii=False, allow_nan=False)
    except (ValueError, OverflowError):
        return blocked('INVALID', 'mrf', 'CALCULATION', 'result')
    return {'status': 'READY', 'issues': [], 'result': result}


def replay_document(value):
    document = parse_document(value)
    base = material.replay_document(document['material'])
    included_water = None if document['water'] is None else water.replay_document(document['water'])
    engineering = document['material']['transport']['operations']['engineering']
    city = shared.replay_document(engineering['project'])
    current = replay_settings(document['mrf'], {'material': base['result'],
        'designYear': None if base['result'] is None else base['result']['designYear'],
        'representedDays': None if base['result'] is None else base['result']['representedDays'],
        'annual': {'material': {key: document['material'][key] for key in ('physical', 'elemental', 'biodegradability')}, 'projection': city['scenario']['projection'], 'landfill': engineering['landfill']} if city['status'] == 'READY' else None})
    scopes = {'material': base['status'], 'water': 'EXCLUDED' if included_water is None else included_water['status'], 'mrf': current['status']}
    issues = [{**issue, 'path': 'material'} for issue in base['issues']]
    issues += [{**issue, 'path': 'water' + ('.' + issue['path'] if issue.get('path') else '')} for issue in ([] if included_water is None else included_water['issues'])]
    issues += [{**issue, 'path': 'mrf.' + issue['path']} for issue in current['issues']]
    for status in ('INVALID', 'MISSING_INPUT'):
        if status in scopes.values():
            return {'status': status, 'scopes': scopes, 'issues': issues, 'result': None}
    result = {'material': base['result'], 'water': None if included_water is None else included_water['result'],
        'designYear': base['result']['designYear'], 'representedDays': base['result']['representedDays'],
        'includedScopes': {'material': True, 'water': document['water'] is not None}, **current['result']}
    result['warnings'] = list(dict.fromkeys([*base['result']['warnings'], *([] if included_water is None else included_water['result']['warnings']), *current['result']['warnings']]))
    try:
        json.dumps(result, ensure_ascii=False, allow_nan=False)
    except (ValueError, OverflowError):
        return {'status': 'INVALID', 'scopes': {**scopes, 'mrf': 'INVALID'}, 'issues': [{'section': 'mrf', 'code': 'CALCULATION', 'path': 'result'}], 'result': None}
    return {'status': 'READY', 'scopes': scopes, 'issues': issues, 'result': result}


def pack_project(value):
    document = parse_document(value)
    project, results = shared.json_bytes(document), shared.json_bytes(replay_document(document))
    manifest = {'format': 'openenviro-project-archive', 'version': 7, 'scope': SCOPE, 'encoding': 'UTF-8', 'compression': 'STORE',
        'resultPolicy': {'absoluteTolerance': 1e-7, 'relativeTolerance': 1e-10},
        'entries': [{'name': name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()} for name, data in (('project.json', project), ('results.json', results))]}
    return shared.encode_zip({'manifest.json': shared.json_bytes(manifest), 'project.json': project, 'results.json': results})


def inspect_archive(data):
    parts = shared.decode_zip(data)
    manifest = shared.read_json(parts['manifest.json'])
    shared.exact(manifest, ('format', 'version', 'scope', 'encoding', 'compression', 'resultPolicy', 'entries'), 'manifest')
    shared.require(manifest['format'] == 'openenviro-project-archive' and type(manifest['version']) in (int, float) and manifest['version'] == 7 and manifest['scope'] == SCOPE and manifest['encoding'] == 'UTF-8' and manifest['compression'] == 'STORE', 'Unsupported MRF archive')
    shared.exact(manifest['resultPolicy'], ('absoluteTolerance', 'relativeTolerance'), 'policy')
    shared.require(manifest['resultPolicy'] == {'absoluteTolerance': 1e-7, 'relativeTolerance': 1e-10}, 'Unsupported replay tolerances')
    shared.require(type(manifest['entries']) is list and len(manifest['entries']) == 2, 'Invalid entry list')
    for entry, name in zip(manifest['entries'], ('project.json', 'results.json')):
        shared.exact(entry, ('name', 'bytes', 'sha256'), 'entry')
        shared.require(entry['name'] == name and type(entry['bytes']) in (int, float) and entry['bytes'] == len(parts[name]) and type(entry['sha256']) is str and entry['sha256'] == hashlib.sha256(parts[name]).hexdigest(), 'MRF SHA-256/size mismatch')
    document = parse_document(shared.read_json(parts['project.json']))
    replay = replay_document(document)
    shared.require(shared.results_agree(replay, shared.read_json(parts['results.json'])), 'Stored MRF results do not reproduce')
    return {'document': document, 'replay': replay, 'integrity': 'CHECKED', 'resultStatus': 'REPRODUCED'}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('inspect', 'validate', 'replay', 'pack'))
    parser.add_argument('input', type=Path)
    parser.add_argument('--out', type=Path, help='New local output; existing paths are never replaced.')
    args = parser.parse_args(argv)
    try:
        if args.command == 'pack':
            shared.require(args.out is not None and args.out.suffix == '.openenviro', 'Pack requires --out ending in .openenviro')
            output = pack_project(shared.read_json(shared.bounded_file(args.input, shared.MAX_PART)))
            with args.out.open('xb') as target:
                target.write(output)
            print(json.dumps({'status': 'PACKED', 'bytes': len(output), 'sha256': hashlib.sha256(output).hexdigest(), 'scope': SCOPE}))
        else:
            checked = inspect_archive(shared.bounded_file(args.input, shared.MAX_BYTES))
            city = checked['document']['material']['transport']['operations']['engineering']['project']
            result = checked['replay'] if args.command == 'replay' else {'status': 'VALID', 'integrity': checked['integrity'], 'resultStatus': checked['resultStatus'],
                'calculationStatus': checked['replay']['status'], 'scope': SCOPE, 'id': city['id'], 'title': city['title'], 'model': checked['document']['model']}
            output = shared.json_bytes(result)
            if args.out is None:
                sys.stdout.buffer.write(output)
            else:
                with args.out.open('xb') as target:
                    target.write(output)
        return 0
    except (OSError, ValueError, OverflowError) as error:
        print(json.dumps({'status': 'ERROR', 'error': str(error)}, ensure_ascii=True), file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
