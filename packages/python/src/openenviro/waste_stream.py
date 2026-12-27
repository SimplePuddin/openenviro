"""WasteStream/1. Annual feeds at a routing boundary, before conversion.

Mass is wet t/y. Moisture is water/wet mass. VS, ash, C_bio, C_fos and
N are on a dry basis. LHV is MJ/kg wet. BMP is net Nm³ CH4/t VS, fd is
degradable VS/VS. They are alternatives, never multiplied together.
"""
from copy import deepcopy
from math import isfinite
import re
from .errors import ValidationError

BASIS = 't_wet/y;water/wet;solids/dry;MJ/kg_wet;Nm3_CH4/t_VS'
SOURCE_TYPES = ('official_public', 'regional_proxy', 'measurement', 'scenario_assumption',
                'literature_range', 'derived')
MASS_KEYS = ('mass_wet', 'water', 'dry', 'VS', 'ash', 'C_bio', 'C_fos', 'N', 'energy_GJ')
_FIELDS = 'id mass_wet moisture VS ash C_bio C_fos N LHV BMP fd provenance'


def _check(valid, message):
    if not valid:
        raise ValidationError(message)


def _fields(value, keys):
    _check(isinstance(value, dict) and set(value) == set(keys.split()), 'Expected fields: ' + keys)


def _id(value):
    _check(isinstance(value, str) and re.fullmatch(r'[A-Za-z][A-Za-z0-9_.-]{0,79}', value),
           'Invalid identifier')


def _number(x, maximum=1):
    _check(type(x) in (float, int) and 0 <= x <= maximum and isfinite(x), 'Out-of-range number')
    return x


def _source(value):
    _fields(value, 'source_type reference')
    _check(value['source_type'] in SOURCE_TYPES and isinstance(value['reference'], str)
           and value['reference'].strip(), 'Missing or invalid provenance')


def stream_totals(stream):
    """Validate a stream and return conservative extensive quantities plus wet LHV."""
    _fields(stream, 'schema id year basis boundary fractions provenance')
    _id(stream['id'])
    _check(stream['schema'] == 'WasteStream/1' and stream['basis'] == BASIS, 'Schema or basis')
    _check(stream['boundary'] in ('collected', 'facility_gate', 'generated'), 'Invalid boundary')
    _check(_number(stream['year'], 9999) >= 1 and stream['year'] == int(stream['year']), 'Year')
    _fields(stream['provenance'], 'mass composition routing')
    for item in stream['provenance'].values():
        _source(item)
    rows = stream['fractions']
    _check(isinstance(rows, list) and 1 <= len(rows) <= 256, 'Invalid fractions')
    seen = set()
    total = dict.fromkeys(MASS_KEYS, 0.)
    for row in rows:
        _fields(row, _FIELDS)
        _id(row['id'])
        _check(row['id'] not in seen, 'Duplicate fraction')
        seen.add(row['id'])
        _source(row['provenance'])
        for key in ('moisture', 'VS', 'ash', 'C_bio', 'C_fos', 'N'):
            _number(row[key])
        _check(abs(row['VS'] + row['ash'] - 1) <= 1e-12, 'Dry solids do not close')
        _check(row['C_bio'] + row['C_fos'] + row['N'] <= row['VS'] + 1e-12, 'Element budget')
        _check((row['BMP'] is None) != (row['fd'] is None), 'Supply exactly one of net BMP or fd')
        if row['BMP'] is None:
            _number(row['fd'])
        else:
            _number(row['BMP'], 2000)
        wet = _number(row['mass_wet'], 1e12)
        water = wet * row['moisture']
        dry = wet - water
        energy = wet * _number(row['LHV'], 100)
        _check(not energy or dry * row['VS'] > 0, 'Energy without combustible solids')
        total['mass_wet'] += wet
        total['water'] += water
        total['dry'] += dry
        for key in ('VS', 'ash', 'C_bio', 'C_fos', 'N'):
            total[key] += dry * row[key]
        total['energy_GJ'] += energy
    total['LHV'] = total['energy_GJ'] / total['mass_wet'] if total['mass_wet'] else None
    return total


def split_stream(stream, routes, source):
    """Allocate every input fraction exactly once across named outgoing edges."""
    stream_totals(stream)
    _source(source)
    _check(isinstance(routes, dict) and 1 <= len(routes) <= 256, 'Invalid routes')
    ids = {row['id'] for row in stream['fractions']}
    for name, shares in routes.items():
        _id(name)
        _check(isinstance(shares, dict) and set(shares) == ids, 'Incomplete routing matrix')
    for key in ids:
        _check(abs(sum(_number(s[key]) for s in routes.values()) - 1) <= 1e-12,
               'Fraction missing or allocated twice: ' + key)
    result = {}
    for name, shares in routes.items():
        feed = deepcopy(stream)
        feed.update(id=name, boundary='facility_gate')
        feed['provenance']['routing'] = deepcopy(source)
        for row in feed['fractions']:
            row['mass_wet'] *= shares[row['id']]
        stream_totals(feed)
        result[name] = feed
    return result
