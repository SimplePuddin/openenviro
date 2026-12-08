#!/usr/bin/env python3
"""Inspect, validate, replay or pack a local .openenviro shared-city project.

No network or archive extraction. This repository tool uses the existing Python
annual-waste solver; it does not change or publish the installed public SDK.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import struct
import sys
import zlib
from dataclasses import asdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'packages/python/src'))
from openenviro.annual_waste import project_landfill_schedule  # noqa: E402

MAX_BYTES = 1024 * 1024
MAX_PART = 512 * 1024
NAMES = ('manifest.json', 'project.json', 'results.json')
MODEL = {'id': 'city-planning-v1', 'fingerprint': 'sha256:09ab9839ad11d16f81cefae467927c399461885d502ea4b9492d459dc5e9b5ac'}
PARAMETERS = (
    'baseYear', 'basePopulation', 'annualPopulationGrowth', 'startYear', 'endYear', 'designYear',
    'baseWasteRate', 'annualWasteRateGrowth', 'recyclingFraction', 'compostFractionOfResidual',
    'compostRejectFraction', 'daysInYear',
)
KINDS = ('user', 'synthetic', 'legacy', 'published')
NOTE = 'Shared project record: parameter sources are declarations, not independent verification. Engineering settings remain in their labs.'
# ECMAScript String.trim: deliberately includes FEFF and excludes Unicode NEL.
JS_WHITESPACE = '\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff'


def js_trim(value):
    return value.strip(JS_WHITESPACE)


class ArchiveError(ValueError):
    """A bounded local archive, schema or replay check failed."""


def require(condition, message):
    if not condition:
        raise ArchiveError(message)


def exact(value, keys, label='record'):
    require(type(value) is dict and set(value) == set(keys), 'Unexpected fields: ' + label)
    return value


def text(value, label, maximum=2000, empty=True):
    require(type(value) is str and (empty or bool(js_trim(value))), 'Invalid text: ' + label)
    require(not any(0xD800 <= ord(c) <= 0xDFFF for c in value), 'Unpaired Unicode surrogate')
    require(len(value.encode('utf-16-le')) // 2 <= maximum, 'Text length exceeds UTF-16 unit limit: ' + label)
    require(not re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', value), 'Unsupported control character')
    return value


def identifier(value, label):
    text(value, label, 80, False)
    require(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]*', value), 'Invalid identifier: ' + label)
    return value


def number(value, low, high, integer=False):
    require(type(value) in (int, float) and math.isfinite(value) and low <= value <= high and
            (not integer or value == int(value)), 'Invalid numeric project parameter')
    return 0 if value == 0 else value


def source_url(url):
    """Same lexical metadata grammar as TypeScript; no URL/DNS normalization."""
    if not url:
        return
    require(not re.search(r'[\u0000-\u0020\u007f-\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff\\]', url),
            'Source URL contains whitespace, controls or a backslash')
    match = re.fullmatch(r'https?://([^/?#]+)(?:[/?#].*)?', url, re.I)
    require(match is not None, 'Source URL must use explicit HTTP(S)')
    authority = match[1].split(':')
    require(len(authority) <= 2 and '@' not in authority[0], 'Source URL credentials and IPv6 are unsupported')
    host, port = authority[0], authority[1] if len(authority) == 2 else None
    require(bool(host) and len(host) <= 253 and (port is None or bool(re.fullmatch(r'[0-9]{1,5}', port)) and int(port) <= 65535),
            'Invalid source URL host or port')
    labels = host.split('.')
    require(all(len(label) <= 63 and re.fullmatch(r'[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?', label) for label in labels),
            'Source URL requires ASCII hostname labels')
    if len(labels) == 4 and all(re.fullmatch(r'[0-9]+', label) for label in labels):
        require(all(re.fullmatch(r'(?:0|[1-9][0-9]{0,2})', label) and int(label) <= 255 for label in labels),
                'Source URL requires canonical dotted IPv4')
    else:
        require(not re.fullmatch(r'(?:[0-9]+|0x[0-9a-f]*)', labels[-1], re.I),
                'Source URL numeric host must be canonical dotted IPv4')


def parse_document(value):
    """Strict counterpart of the versioned TypeScript project boundary."""
    exact(value, ('kind', 'schemaVersion', 'id', 'title', 'location', 'revision', 'model', 'parameters', 'sources'), 'project')
    require(value['kind'] == 'openenviro-project' and type(value['schemaVersion']) in (int, float) and value['schemaVersion'] == 1, 'Unsupported project version')
    identifier(value['id'], 'project id')
    text(value['title'], 'title', 120)
    exact(value['location'], ('city', 'country'), 'location')
    for key in ('city', 'country'):
        text(value['location'][key], key, 120)
    number(value['revision'], 1, 10**9, True)
    exact(value['model'], ('id', 'fingerprint'), 'model')
    require(value['model'] == MODEL, 'Unavailable model version or fingerprint')
    exact(value['parameters'], PARAMETERS, 'parameters')
    require(type(value['sources']) is list and len(value['sources']) <= 32, 'Source limit')
    sources = {}
    for source in value['sources']:
        exact(source, ('id', 'kind', 'title', 'publisher', 'url', 'licence', 'period', 'geography', 'note'), 'source')
        identifier(source['id'], 'source id')
        require(source['id'] not in sources and source['kind'] in KINDS, 'Duplicate source or unknown source kind')
        for key, maximum in (('title', 240), ('publisher', 240), ('url', 2048), ('licence', 240), ('period', 120), ('geography', 240), ('note', 2000)):
            text(source[key], 'source ' + key, maximum, key != 'title')
        source_url(source['url'])
        if source['kind'] == 'published':
            require(all(js_trim(source[k]) for k in ('title', 'publisher', 'url', 'licence', 'period', 'geography')), 'Published source metadata missing')
        sources[source['id']] = source
    for key in PARAMETERS:
        item = exact(value['parameters'][key], ('value', 'source', 'sourceId'), 'parameter')
        if item['source'] == 'missing':
            require(item['value'] is None and item['sourceId'] is None, 'Missing is not zero')
            continue
        require(item['source'] in KINDS and type(item['sourceId']) is str and item['sourceId'] in sources and
                sources[item['sourceId']]['kind'] == item['source'], 'Missing or mismatched parameter source')
        if key in ('baseYear', 'startYear', 'endYear', 'designYear'):
            number(item['value'], 1, 9999, True)
        elif key == 'daysInYear':
            number(item['value'], 1, 366, True)
        elif key == 'basePopulation':
            number(item['value'], 0, sys.float_info.max)
        elif key in ('annualPopulationGrowth', 'annualWasteRateGrowth'):
            number(item['value'], -1, sys.float_info.max)
        elif key in ('recyclingFraction', 'compostFractionOfResidual', 'compostRejectFraction'):
            number(item['value'], 0, 1)
        else:
            number(item['value'], 0, sys.float_info.max)
    # A deep data copy prevents mutation of an already validated caller record.
    return json.loads(json.dumps(value, ensure_ascii=False, allow_nan=False))


def _pairs(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result and key not in ('__proto__', 'prototype', 'constructor'), 'Unsafe or duplicate JSON key')
        result[key] = value
    return result


def _bounded(value):
    count = 0

    def visit(item, depth):
        nonlocal count
        count += 1
        require(depth <= 24 and count <= 50000, 'JSON complexity')
        if type(item) is str:
            text(item, 'JSON string', 16384)
        elif type(item) is dict:
            for key, child in item.items():
                text(key, 'JSON key', 16384)
                require(key not in ('__proto__', 'prototype', 'constructor'), 'Unsafe JSON key')
                visit(child, depth + 1)
        elif type(item) is list:
            for child in item:
                visit(child, depth + 1)
        elif type(item) in (int, float):
            require(math.isfinite(item), 'Nonfinite JSON number')
        else:
            require(item is None or type(item) is bool, 'Non-JSON value')

    visit(value, 0)
    return value


def read_json(data):
    require(type(data) is bytes and 0 < len(data) <= MAX_PART, 'JSON size')
    try:
        value = json.loads(data.decode('utf-8'), object_pairs_hook=_pairs,
                           parse_constant=lambda _: (_ for _ in ()).throw(ArchiveError('Nonfinite JSON number')))
        return _bounded(value)
    except (UnicodeError, ValueError, RecursionError, OverflowError) as exc:
        raise ArchiveError('Invalid bounded UTF-8 JSON') from exc


def json_bytes(value):
    data = (json.dumps(_bounded(value), sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(',', ':')) + '\n').encode('utf-8')
    require(len(data) <= MAX_PART, 'JSON size')
    return data


def decode_zip(data):
    require(type(data) is bytes and 22 <= len(data) <= MAX_BYTES, 'Archive size')
    u16 = lambda at: struct.unpack_from('<H', data, at)[0]
    u32 = lambda at: struct.unpack_from('<I', data, at)[0]
    end = len(data) - 22
    require(u32(end) == 0x06054B50 and u16(end+4) == u16(end+6) == u16(end+20) == 0 and u16(end+8) == u16(end+10) == 3, 'End record or entry count')
    start = u32(end+16)
    require(start + u32(end+12) == end, 'Central directory')
    position, expected_local, parts = start, 0, {}
    for name in NAMES:
        p = position
        require(p+46 <= end and u32(p) == 0x02014B50, 'Central entry')
        length, size, crc, local = u16(p+28), u32(p+24), u32(p+16), u32(p+42)
        require(u16(p+4) == u16(p+6) == 20 and u16(p+8) == 0x800 and u16(p+10) == u16(p+12) == 0 and u16(p+14) == 33, 'Unsupported ZIP format')
        require(0 < size <= MAX_PART and u32(p+20) == size and length == len(name) and p+46+length <= end, 'Part bounds')
        require(all(u16(p+offset) == 0 for offset in (30, 32, 34, 36)) and u32(p+38) == 0, 'ZIP metadata not allowed')
        require(data[p+46:p+46+length] == name.encode() and local == expected_local and local+30+length+size <= start, 'Entry name or offset')
        require(u32(local) == 0x04034B50 and u16(local+4) == 20 and u16(local+6) == 0x800 and u16(local+8) == u16(local+10) == 0 and u16(local+12) == 33 and u32(local+14) == crc and u32(local+18) == u32(local+22) == size and u16(local+26) == length and u16(local+28) == 0, 'Local header mismatch')
        require(data[local+30:local+30+length] == name.encode(), 'Local name mismatch')
        part = data[local+30+length:local+30+length+size]
        require(zlib.crc32(part) == crc, 'CRC mismatch')
        parts[name] = part
        expected_local, position = local+30+length+size, p+46+length
    require(position == end and expected_local == start, 'Unlisted ZIP data')
    return parts


def encode_zip(parts):
    exact(parts, NAMES, 'ZIP parts')
    chunks, directory, offset = [], [], 0
    for name in NAMES:
        body, filename = parts[name], name.encode()
        require(type(body) is bytes and 0 < len(body) <= MAX_PART, 'Part size')
        crc, size = zlib.crc32(body), len(body)
        local = struct.pack('<IHHHHHIIIHH', 0x04034B50, 20, 0x800, 0, 0, 33, crc, size, size, len(filename), 0)
        central = struct.pack('<IHHHHHHIIIHHHHHII', 0x02014B50, 20, 20, 0x800, 0, 0, 33, crc, size, size, len(filename), 0, 0, 0, 0, 0, offset)
        chunks.extend((local, filename, body))
        directory.extend((central, filename))
        offset += len(local) + len(filename) + size
    central = b''.join(directory)
    end = struct.pack('<IHHHHIIH', 0x06054B50, 0, 0, 3, 3, len(central), offset, 0)
    output = b''.join(chunks) + central + end
    require(len(output) <= MAX_BYTES, 'Archive size')
    return output


def _snake(value):
    return re.sub(r'(?<!^)(?=[A-Z])', '_', value).lower()


def _camel(value):
    return re.sub(r'_([a-z])', lambda match: match[1].upper(), value)


def replay_document(value):
    document = parse_document(value)
    issues = []
    for key, field in (('title', 'title'), ('city', 'city'), ('country', 'country')):
        item = document[key] if key == 'title' else document['location'][key]
        if not js_trim(item):
            issues.append({'field': field, 'code': 'MISSING'})
    for key in PARAMETERS:
        if document['parameters'][key]['source'] == 'missing':
            issues.append({'field': key, 'code': 'MISSING'})
    failed = lambda status, errors: {'status': status, 'issues': errors, 'scenario': None, 'summary': None, 'annual': None, 'labInputs': None}
    if issues:
        return failed('MISSING_INPUT', issues)
    values = {key: document['parameters'][key]['value'] for key in PARAMETERS}
    design_year = values.pop('designYear')
    if not values['baseYear'] <= values['startYear'] <= values['endYear'] or not values['startYear'] <= design_year <= values['endYear']:
        return failed('INVALID', [{'field': 'schedule', 'code': 'ORDER'}])
    if values['endYear'] - values['startYear'] + 1 > 200:
        return failed('INVALID', [{'field': 'endYear', 'code': 'HORIZON'}])
    try:
        schedule = project_landfill_schedule(**{_snake(k): v for k, v in values.items()})
    except (ValueError, OverflowError):
        return failed('INVALID', [{'field': 'projection', 'code': 'CALCULATION'}])
    annual = [{_camel(k): v for k, v in asdict(row).items()} for row in schedule.rows]
    d = annual[int(design_year - values['startYear'])]
    scenario = {'schemaVersion': 1, 'id': document['id'], 'name': document['title'],
                'city': {'name': document['location']['city'], 'country': document['location']['country']},
                'designYear': design_year, 'projection': values,
                'provenance': {'origin': 'user-defined', 'note': NOTE}}
    lab_inputs = {
        'population': {'referenceYear': values['baseYear'], 'referencePopulation': values['basePopulation'], 'annualGrowthFraction': values['annualPopulationGrowth'], 'designYear': design_year, 'projectedPopulation': d['population']},
        'waste': {'population': d['population'], 'wasteRate': d['wasteRate'], 'recyclingFraction': d['recyclingFraction'], 'compostFractionOfResidual': d['compostFractionOfResidual'], 'referenceYear': design_year},
        'fleet': {'generatedWetTonnesPerDay': d['dailyGenerated'], 'referenceYear': design_year},
        'compost': {'incomingWetTonnesPerDay': d['dailyCompostFeed'], 'referenceYear': design_year},
        'landfill': dict(values), 'gas': {'waste': [{'year': row['year'], 'annualLandfill': row['annualLandfill']} for row in annual]},
    }
    return {'status': 'READY', 'issues': [], 'scenario': scenario,
            'summary': {'population': d['population'], 'dailyGenerated': d['dailyGenerated'], 'annualGenerated': d['annualGenerated'],
                        'annualLandfill': d['annualLandfill'], 'lifetimeLandfill': schedule.total_landfill_mass, 'operatingYears': schedule.design_years},
            'annual': annual, 'labInputs': lab_inputs}


def results_agree(actual, recorded):
    if type(actual) in (int, float) and type(recorded) in (int, float):
        return math.isfinite(actual) and math.isfinite(recorded) and abs(actual-recorded) <= 1e-7 + 1e-10 * max(abs(actual), abs(recorded))
    if type(actual) is dict and type(recorded) is dict:
        return set(actual) == set(recorded) and all(results_agree(actual[k], recorded[k]) for k in actual)
    if type(actual) is list and type(recorded) is list:
        return len(actual) == len(recorded) and all(results_agree(a, b) for a, b in zip(actual, recorded))
    return type(actual) is type(recorded) and actual == recorded


def pack_project(value):
    document = parse_document(value)
    parts = {'project.json': json_bytes(document), 'results.json': json_bytes(replay_document(document))}
    manifest = {'format': 'openenviro-project-archive', 'version': 1, 'scope': 'shared-city-parameters-v1', 'encoding': 'UTF-8', 'compression': 'STORE',
                'resultPolicy': {'absoluteTolerance': 1e-7, 'relativeTolerance': 1e-10},
                'entries': [{'name': name, 'bytes': len(parts[name]), 'sha256': hashlib.sha256(parts[name]).hexdigest()} for name in ('project.json', 'results.json')]}
    return encode_zip({'manifest.json': json_bytes(manifest), **parts})


def inspect_archive(data):
    parts = decode_zip(data)
    manifest = exact(read_json(parts['manifest.json']), ('format', 'version', 'scope', 'encoding', 'compression', 'resultPolicy', 'entries'), 'manifest')
    require(manifest['format'] == 'openenviro-project-archive' and type(manifest['version']) in (int, float) and manifest['version'] == 1 and
            manifest['scope'] == 'shared-city-parameters-v1' and manifest['encoding'] == 'UTF-8' and manifest['compression'] == 'STORE', 'Unsupported format, version or scope')
    require(manifest['resultPolicy'] == {'absoluteTolerance': 1e-7, 'relativeTolerance': 1e-10}, 'Unsupported replay tolerance')
    require(type(manifest['entries']) is list and len(manifest['entries']) == 2, 'Manifest entry list')
    for entry, name in zip(manifest['entries'], ('project.json', 'results.json')):
        exact(entry, ('name', 'bytes', 'sha256'), 'manifest entry')
        require(entry['name'] == name and type(entry['bytes']) in (int, float) and entry['bytes'] == len(parts[name]) and
                type(entry['sha256']) is str and re.fullmatch('[0-9a-f]{64}', entry['sha256']) and
                entry['sha256'] == hashlib.sha256(parts[name]).hexdigest(), 'SHA-256 or size mismatch: ' + name)
    document = parse_document(read_json(parts['project.json']))
    recorded, replay = read_json(parts['results.json']), replay_document(document)
    require(results_agree(replay, recorded), 'Stored results do not reproduce with this model')
    return {'document': document, 'replay': replay, 'integrity': 'CHECKED', 'resultStatus': 'REPRODUCED'}


def bounded_file(path, limit):
    require(path.is_file() and not path.is_symlink() and path.stat().st_size <= limit, 'Invalid local input file or size')
    with path.open('rb') as handle:
        data = handle.read(limit + 1)
    require(len(data) <= limit, 'Input grew beyond size limit')
    return data


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('inspect', 'validate', 'replay', 'pack'))
    parser.add_argument('input', type=Path)
    parser.add_argument('--out', type=Path, help='New output only; existing files are never overwritten.')
    args = parser.parse_args(argv)
    try:
        if args.command == 'pack':
            require(args.out is not None and args.out.suffix == '.openenviro', 'Pack requires --out ending in .openenviro')
            data = pack_project(read_json(bounded_file(args.input, MAX_PART)))
            with args.out.open('xb') as output:
                output.write(data)
            result = {'status': 'PACKED', 'path': str(args.out), 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}
        else:
            data = bounded_file(args.input, MAX_BYTES)
            inspection = inspect_archive(data)
            result = inspection['replay'] if args.command == 'replay' else {
                'status': 'VALID', 'integrity': 'CHECKED', 'resultStatus': 'REPRODUCED', 'calculationStatus': inspection['replay']['status'],
                'scope': 'shared-city-parameters-v1', 'id': inspection['document']['id'], 'title': inspection['document']['title'],
                'revision': inspection['document']['revision'], 'model': inspection['document']['model'],
                'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
                'independentScientificVerification': False, 'networkAccess': False, 'extraction': False,
            }
            if args.out is not None:
                with args.out.open('xb') as output:
                    output.write(json_bytes(result))
        print(json.dumps(result, ensure_ascii=False, allow_nan=False, sort_keys=True))
        return 0
    except (ArchiveError, OSError, struct.error, TypeError) as exc:
        print(json.dumps({'status': 'REJECTED', 'error': str(exc)}, ensure_ascii=True), file=sys.stderr)
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
