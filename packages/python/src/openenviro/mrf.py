"""Explicit serial material-recovery routing and potential gross product value.

Every material amount is tonnes per declared period, not tonnes/day. All
capacities, hours, availability, component allocations and prices are required.
Capacity bypass is terminal; only processed reject feeds the following stage.
All material fields follow the same component split, without reaction or
inferred water separation. Element and biodegradability dry ledgers are parallel.

This conceptual balance is not equipment design, process validation or a market
eligibility assessment. Public dictionaries use snake_case field names; the six
element symbols C, H, O, N, S and P remain literal uppercase keys.
"""

from __future__ import annotations

import json
import re
from sys import float_info
from typing import Final

from ._validation import finite_number as _finite, nonnegative as _nn, fraction as _fraction
from .errors import ValidationError

MRF_LIMITS: Final = {'components': 30, 'stages': 8, 'products_per_stage': 8, 'period_days': 366, 'identifier_length': 160}
MRF_ELEMENTS: Final = ('C', 'H', 'O', 'N', 'S', 'P')
_AMOUNTS = ('wet_mass', 'water_mass', 'dry_mass', 'uncharacterized_dry_mass', 'biodegradable_dry_mass', 'remaining_dry_mass')
_COMPONENT_KEYS = ('id', *_AMOUNTS, 'element_masses')
_ROUNDING = 16 * float_info.epsilon
_LEDGER_TOLERANCE = 1e-9
_JS_WHITESPACE = '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff'
_PROCESS_WARNINGS = [
    'CONCEPTUAL_EXPLICIT_ROUTING_NOT_EQUIPMENT_PERFORMANCE',
    'CAPACITY_BYPASS_IS_TERMINAL_AND_PROPORTIONAL',
    'ALL_MATERIAL_FIELDS_ROUTE_PROPORTIONALLY_WITHOUT_REACTION',
    'ELEMENTAL_AND_BIODEGRADABILITY_DRY_LEDGERS_ARE_PARALLEL',
    'RECIRCULATION_IS_NOT_SUPPORTED',
]


def _object(value, keys, label):
    if type(value) is not dict or set(value) != set(keys):
        raise ValidationError(f"{label} requires exactly: {', '.join(keys)}")


def _array(value, maximum, label):
    if type(value) not in (list, tuple) or not 1 <= len(value) <= maximum:
        raise ValidationError(f'{label} must contain 1 through {maximum} entries')


def _identifier(value):
    if (not isinstance(value, str) or not value.strip(_JS_WHITESPACE)
            or len(value.encode('utf-16-le', errors='surrogatepass')) // 2 > MRF_LIMITS['identifier_length']
            or any(ord(c) < 32 or ord(c) == 127 for c in value)):
        raise ValidationError('Identifiers require 1 through 160 nonblank, non-control UTF-16 units')
    return value


def _sum(values, label):
    result = 0.0
    for value in values:
        result = _finite(result + value, label)
    return result


def _product(a, b, label):
    result = _finite(a * b, label)
    if a != 0 and b != 0 and result == 0:
        raise ValidationError(f'{label} is below numerical resolution')
    return result


def _ratio(numerator, denominator, label):
    if denominator == 0:
        return None
    result = _nn(numerator / denominator, label)
    if numerator > 0 and result == 0:
        raise ValidationError(f'{label} is below numerical resolution')
    if result > 1 + _ROUNDING:
        raise ValidationError(f'{label} exceeds its material denominator')
    return min(1.0, result)


def _zero():
    return {**{key: 0.0 for key in _AMOUNTS}, 'element_masses': {key: 0.0 for key in MRF_ELEMENTS}}


def _combine(values):
    result = _zero()
    for key in _AMOUNTS:
        result[key] = _sum((value[key] for value in values), key)
    for key in MRF_ELEMENTS:
        result['element_masses'][key] = _sum((value['element_masses'][key] for value in values), key)
    return result


def _difference(left, right):
    result = _zero()
    for key in _AMOUNTS:
        result[key] = _finite(left[key] - right[key], key)
    for key in MRF_ELEMENTS:
        result['element_masses'][key] = _finite(left['element_masses'][key] - right['element_masses'][key], key)
    return result


def _remainder(left, right):
    result = _difference(left, right)
    for key in _AMOUNTS:
        if result[key] < -_ROUNDING * max(left[key], right[key]):
            raise ValidationError(f'Negative routed remainder: {key}')
        result[key] = max(0.0, result[key])
    for key in MRF_ELEMENTS:
        if result['element_masses'][key] < -_ROUNDING * max(left['element_masses'][key], right['element_masses'][key]):
            raise ValidationError(f'Negative routed remainder: {key}')
        result['element_masses'][key] = max(0.0, result['element_masses'][key])
    return result


def _component(value):
    _object(value, _COMPONENT_KEYS, 'MRF component')
    _identifier(value['id'])
    _object(value['element_masses'], MRF_ELEMENTS, 'Element masses')
    result = {'id': value['id'], **{key: _nn(value[key], key) for key in _AMOUNTS},
              'element_masses': {key: _nn(value['element_masses'][key], key) for key in MRF_ELEMENTS}}
    partitions = (
        (result['wet_mass'], _sum((result['water_mass'], result['dry_mass']), 'Wet partition'), 'Water/dry partition'),
        (result['dry_mass'], _sum([*result['element_masses'].values(), result['uncharacterized_dry_mass']], 'Element partition'), 'Element/unknown dry partition'),
        (result['dry_mass'], _sum((result['biodegradable_dry_mass'], result['remaining_dry_mass']), 'Biodegradable partition'), 'Biodegradable/remaining dry partition'),
    )
    for total, partition, label in partitions:
        if abs(total - partition) > _LEDGER_TOLERANCE * max(total, partition):
            raise ValidationError(f'{label} does not conserve component mass')
    return result


def _scale(value, fraction):
    return {'id': value['id'], **{key: _product(value[key], fraction, key) for key in _AMOUNTS},
            'element_masses': {key: _product(value['element_masses'][key], fraction, key) for key in MRF_ELEMENTS}}


def _allocations(values, ids):
    _array(values, MRF_LIMITS['components'], 'Allocations')
    if len(values) != len(ids):
        raise ValidationError('Every component requires an explicit allocation')
    result = []
    for expected, value in zip(ids, values):
        _object(value, ('component_id', 'fraction'), 'Allocation')
        if value['component_id'] != expected:
            raise ValidationError('Allocation component IDs must exactly match feed order')
        result.append(_fraction(value['fraction'], 'Routing fraction'))
    return result


def _stream(kind, stage_id, output_id, components):
    # Match JSON.stringify, including well-formed escaping of lone UTF-16 units.
    key = json.dumps([kind, stage_id, output_id], ensure_ascii=False, separators=(',', ':'))
    key = re.sub('[\ud800-\udfff]', lambda match: '\\u' + format(ord(match[0]), '04x'), key)
    return {'key': key, 'kind': kind, 'stage_id': stage_id, 'id': output_id,
            'components': components, 'totals': _combine(components)}


def _component_errors(feed, outflows):
    return [{'id': value['id'], **_difference(value, _combine([rows[index] for rows in outflows]))}
            for index, value in enumerate(feed)]


def calculate_mrf(input: dict) -> dict:
    """Route tonnes/period through explicit serial stages with separate bypass.

    All component rows and all declared terminal streams remain present even at
    zero load. Product purity uses product wet mass as denominator; target
    recovery uses fresh-feed target mass, and processed recovery uses the target
    mass actually processed in that stage. Undefined ratios are None.
    """
    _object(input, ('period_days', 'components', 'stages'), 'MRF input')
    period_days = _nn(input['period_days'], 'Period days')
    if not 0 < period_days <= MRF_LIMITS['period_days']:
        raise ValidationError('Period days must be greater than 0 and at most 366')
    _array(input['components'], MRF_LIMITS['components'], 'Components')
    _array(input['stages'], MRF_LIMITS['stages'], 'Stages')
    original = [_component(value) for value in input['components']]
    ids = [value['id'] for value in original]
    if len(set(ids)) != len(ids):
        raise ValidationError('Component identifiers must be unique')
    stage_ids, product_ids, declarations = set(), set(), []
    for stage in input['stages']:
        _object(stage, ('id', 'capacity_tonnes_per_hour', 'operating_hours', 'availability_fraction', 'products', 'other_outflow'), 'Stage')
        _identifier(stage['id'])
        if stage['id'] in stage_ids:
            raise ValidationError('Stage identifiers must be unique')
        stage_ids.add(stage['id'])
        capacity = _nn(stage['capacity_tonnes_per_hour'], 'Capacity tonnes/hour')
        hours = _nn(stage['operating_hours'], 'Operating hours')
        if hours > 24 * period_days:
            raise ValidationError('Operating hours cannot exceed the period calendar hours')
        availability = _fraction(stage['availability_fraction'], 'Availability')
        _array(stage['products'], MRF_LIMITS['products_per_stage'], 'Products')
        products = []
        for value in stage['products']:
            _object(value, ('id', 'target_component_ids', 'allocations'), 'Product')
            _identifier(value['id'])
            if value['id'] in product_ids:
                raise ValidationError('Product identifiers must be unique across the facility')
            product_ids.add(value['id'])
            _array(value['target_component_ids'], MRF_LIMITS['components'], 'Product targets')
            targets = [_identifier(key) for key in value['target_component_ids']]
            if len(set(targets)) != len(targets) or any(key not in ids for key in targets):
                raise ValidationError('Product targets must be unique known components')
            products.append({'id': value['id'], 'target_component_ids': targets, 'fractions': _allocations(value['allocations'], ids)})
        other = stage['other_outflow']
        _object(other, ('id', 'allocations'), 'Other outflow')
        _identifier(other['id'])
        other = {'id': other['id'], 'fractions': _allocations(other['allocations'], ids)}
        for index in range(len(ids)):
            if _sum([*[value['fractions'][index] for value in products], other['fractions'][index]], 'Routing total') > 1 + _ROUNDING:
                raise ValidationError('Product and other routing fractions cannot exceed one')
        declarations.append({'id': stage['id'], 'capacity_tonnes_per_hour': capacity, 'operating_hours': hours,
                             'availability_fraction': availability, 'products': products, 'other': other})

    input_totals = _combine(original)
    current, stages, terminal = original, [], []
    for stage in declarations:
        feed = current
        feed_totals = _combine(feed)
        available_hours = _product(stage['operating_hours'], stage['availability_fraction'], 'Available hours')
        capacity = _product(stage['capacity_tonnes_per_hour'], available_hours, 'Period capacity')
        processed_fraction = _ratio(min(feed_totals['wet_mass'], capacity), feed_totals['wet_mass'], 'Processed fraction')
        processed = [_scale(value, processed_fraction if processed_fraction is not None else 0) for value in feed]
        processed_totals = _combine(processed)
        bypass = _stream('capacity-bypass', stage['id'], 'capacity-bypass', [
            {'id': value['id'], **_remainder(value, processed[index])} for index, value in enumerate(feed)])
        products = []
        for declaration in stage['products']:
            output = _stream('product', stage['id'], declaration['id'], [
                _scale(value, declaration['fractions'][index]) for index, value in enumerate(processed)])
            targets = set(declaration['target_component_ids'])
            target_mass = _sum([row['wet_mass'] for row in output['components'] if row['id'] in targets], 'Target product mass')
            original_target = _sum([row['wet_mass'] for row in original if row['id'] in targets], 'Original target mass')
            processed_target = _sum([row['wet_mass'] for row in processed if row['id'] in targets], 'Processed target mass')
            output.update({'target_component_ids': list(declaration['target_component_ids']), 'target_wet_mass': target_mass,
                           'non_target_wet_mass': _nn(output['totals']['wet_mass'] - target_mass, 'Non-target product mass'),
                           'original_target_wet_mass': original_target, 'processed_target_wet_mass': processed_target,
                           'purity_fraction': _ratio(target_mass, output['totals']['wet_mass'], 'Purity'),
                           'target_recovery_fraction': _ratio(target_mass, original_target, 'Fresh-feed target recovery'),
                           'processed_recovery_fraction': _ratio(target_mass, processed_target, 'Processed target recovery')})
            products.append(output)
        other = _stream('other', stage['id'], stage['other']['id'], [
            _scale(value, stage['other']['fractions'][index]) for index, value in enumerate(processed)])
        reject = [{'id': value['id'], **_remainder(value, _combine([*[p['components'][index] for p in products], other['components'][index]]))}
                  for index, value in enumerate(processed)]
        reject_totals = _combine(reject)
        outflows = [*[p['components'] for p in products], other['components'], bypass['components'], reject]
        stages.append({'id': stage['id'], 'capacity_tonnes_per_hour': stage['capacity_tonnes_per_hour'],
                       'operating_hours': stage['operating_hours'], 'availability_fraction': stage['availability_fraction'],
                       'available_hours': available_hours, 'capacity_wet_mass': capacity,
                       'unused_capacity_wet_mass': max(0.0, _finite(capacity - processed_totals['wet_mass'], 'Unused capacity')),
                       'processed_fraction': processed_fraction,
                       'capacity_utilization_fraction': _ratio(processed_totals['wet_mass'], capacity, 'Capacity utilization'),
                       'feed_components': feed, 'feed_totals': feed_totals,
                       'processed_components': processed, 'processed_totals': processed_totals,
                       'products': products, 'other_outflow': other, 'capacity_bypass': bypass,
                       'reject_components': reject, 'reject_totals': reject_totals,
                       'balance_errors': _difference(feed_totals, _combine([_combine(values) for values in outflows])),
                       'component_balance_errors': _component_errors(feed, outflows)})
        terminal.extend([*products, other, bypass])
        current = reject
    final_reject = _stream('final-reject', stages[-1]['id'], 'final-reject', current)
    terminal.append(final_reject)
    output = _combine([row['totals'] for row in terminal])
    products = _combine([row['totals'] for row in terminal if row['kind'] == 'product'])
    return {'unit': 'tonnes/period', 'period_days': period_days, 'stages': stages, 'terminal_streams': terminal,
            'totals': {'input': input_totals, 'products': products,
                       'other_outflows': _combine([row['other_outflow']['totals'] for row in stages]),
                       'capacity_bypass': _combine([row['capacity_bypass']['totals'] for row in stages]),
                       'final_reject': final_reject['totals'], 'output': output,
                       'balance_errors': _difference(input_totals, output)},
            'component_balance_errors': _component_errors(original, [row['components'] for row in terminal]),
            'product_yield_fraction': _ratio(products['wet_mass'], input_totals['wet_mass'], 'Product yield'),
            'warnings': list(_PROCESS_WARNINGS)}


def _price_date(value):
    if not isinstance(value, str) or re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', value) is None:
        raise ValidationError('Price date must be Gregorian YYYY-MM-DD')
    year, month, day = (int(part) for part in value.split('-'))
    leap = year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)
    if year < 1 or not 1 <= month <= 12 or not 1 <= day <= (31, 29 if leap else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)[month - 1]:
        raise ValidationError('Price date must be a real Gregorian date')
    return value


def estimate_mrf_revenue(input: dict) -> dict:
    """Estimate gross value from explicit signed prices per wet product tonne.

    Marketed fraction changes this value only, never physical terminal flows.
    Negative prices represent an explicitly declared negative material value.
    No costs, taxes, currency conversions, automatic prices or sale guarantee
    are inferred. Zero production still requires explicit pricing assumptions.
    """
    _object(input, ('process', 'pricing'), 'MRF revenue input')
    process = calculate_mrf(input['process'])
    pricing = input['pricing']
    _object(pricing, ('currency', 'price_date', 'source', 'products'), 'Pricing')
    if not isinstance(pricing['currency'], str) or re.fullmatch('[A-Z]{3}', pricing['currency']) is None:
        raise ValidationError('Currency requires an explicit three-uppercase-letter label')
    _price_date(pricing['price_date'])
    _object(pricing['source'], ('kind', 'citation'), 'Price source')
    if pricing['source']['kind'] not in ('SYNTHETIC', 'ASSUMPTION', 'PUBLISHED', 'MEASURED'):
        raise ValidationError('Price source kind is unsupported')
    citation = pricing['source']['citation']
    if (not isinstance(citation, str) or not citation.strip(_JS_WHITESPACE)
            or len(citation.encode('utf-16-le', errors='surrogatepass')) // 2 > 2000
            or re.search('[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]', citation)):
        raise ValidationError('Price source citation requires 1 through 2000 text units')
    outputs = [row for row in process['terminal_streams'] if row['kind'] == 'product']
    _array(pricing['products'], MRF_LIMITS['stages'] * MRF_LIMITS['products_per_stage'], 'Product prices')
    if len(pricing['products']) != len(outputs):
        raise ValidationError('Every declared product requires an explicit price and marketed fraction')
    products = []
    for value, output in zip(pricing['products'], outputs):
        _object(value, ('product_id', 'marketed_fraction', 'price_per_tonne'), 'Product price')
        if value['product_id'] != output['id']:
            raise ValidationError('Price product IDs must exactly match global product order')
        marketed_fraction = _fraction(value['marketed_fraction'], 'Marketed fraction')
        price = _finite(value['price_per_tonne'], 'Price per wet tonne')
        produced = output['totals']['wet_mass']
        marketed = _product(produced, marketed_fraction, 'Marketed wet mass')
        products.append({'product_id': value['product_id'], 'produced_wet_mass': produced,
                         'marketed_fraction': marketed_fraction, 'marketed_wet_mass': marketed,
                         'unmarketed_wet_mass': _nn(produced - marketed, 'Unmarketed mass'),
                         'price_per_tonne': price, 'potential_revenue': _product(marketed, price, 'Potential product revenue')})
    return {'unit': 'currency/period', 'mass_unit': 'tonnes/period', 'period_days': process['period_days'],
            'currency': pricing['currency'], 'price_date': pricing['price_date'], 'source': dict(pricing['source']),
            'products': products,
            'totals': {'produced_wet_mass': _sum([p['produced_wet_mass'] for p in products], 'Produced wet mass'),
                       'marketed_wet_mass': _sum([p['marketed_wet_mass'] for p in products], 'Marketed wet mass'),
                       'unmarketed_wet_mass': _sum([p['unmarketed_wet_mass'] for p in products], 'Unmarketed wet mass'),
                       'potential_revenue': _sum([p['potential_revenue'] for p in products], 'Potential revenue')},
            'warnings': [*_PROCESS_WARNINGS, 'DECLARED_SIGNED_PRICES_PER_WET_PRODUCT_TONNE',
                         'MARKETED_FRACTION_DOES_NOT_REROUTE_UNMARKETED_MATERIAL',
                         'GROSS_POTENTIAL_VALUE_EXCLUDES_COSTS_TAXES_AND_MARKET_ELIGIBILITY']}
