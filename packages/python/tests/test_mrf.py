"""Independent synthetic MRF references and strict Python public boundaries."""
from copy import deepcopy
import json
import math
from pathlib import Path
import re
import unittest

from openenviro import calculate_mrf, estimate_mrf_revenue, MRF_LIMITS, MRF_ELEMENTS, ValidationError

ROOT = Path(__file__).resolve().parents[3]
VECTORS = json.loads((ROOT / 'docs/models/mrf-reference-vectors.json').read_text(encoding='utf-8'))['vectors']


def snake(value):
    if isinstance(value, dict):
        return {(key if key in MRF_ELEMENTS else re.sub('[A-Z]', lambda m: '_' + m[0].lower(), key)): snake(item) for key, item in value.items()}
    if isinstance(value, list):
        return [snake(item) for item in value]
    return value


def base():
    return snake(deepcopy(VECTORS[0]['input']))


def revenue():
    return snake(deepcopy(next(v['input'] for v in VECTORS if v['operation'] == 'revenue')))


def amounts(value):
    return [value[k] for k in ('wet_mass', 'water_mass', 'dry_mass')] + list(value['element_masses'].values()) + [value[k] for k in ('uncharacterized_dry_mass', 'biodegradable_dry_mass', 'remaining_dry_mass')]


class MrfTests(unittest.TestCase):
    def assertClose(self, actual, expected):
        self.assertTrue(math.isfinite(actual))
        self.assertTrue(math.isclose(actual, expected, rel_tol=1e-11, abs_tol=1e-11), (actual, expected))

    def test_every_parallel_component_ledger_closes(self):
        input = snake(VECTORS[1]['input'])
        result = calculate_mrf(input)
        for index, row in enumerate(input['components']):
            outputs = [amounts(s['components'][index]) for s in result['terminal_streams']]
            for field, expected in enumerate(amounts(row)):
                self.assertClose(sum(values[field] for values in outputs), expected)
        for stage in result['stages']:
            for value in amounts(stage['balance_errors']):
                self.assertClose(value, 0)
        self.assertEqual(result['totals']['input']['dry_mass'], 84)
        self.assertEqual(result['totals']['input']['uncharacterized_dry_mass'], 8)
        self.assertNotIn('ash', result['totals']['input'])

    def test_capacity_bypass_never_enters_next_stage(self):
        input = snake(VECTORS[1]['input'])
        input['stages'][0]['capacity_tonnes_per_hour'] = 0
        result = calculate_mrf(input)
        self.assertEqual(result['stages'][1]['feed_totals']['wet_mass'], 0)
        self.assertEqual(result['totals']['capacity_bypass']['wet_mass'], 100)
        self.assertEqual(result['totals']['products']['wet_mass'], 0)

    def test_opaque_custom_names_are_literal(self):
        input = base()
        names = ['\ufeff Kağıt özel ', '__proto__']
        for row, name in zip(input['components'], names):
            row['id'] = name
        stage = input['stages'][0]
        stage['id'] = 'constructor'
        stage['products'][0]['target_component_ids'] = [names[0]]
        for values in (stage['products'][0]['allocations'], stage['other_outflow']['allocations']):
            for row, name in zip(values, names):
                row['component_id'] = name
        result = calculate_mrf(input)
        self.assertEqual(result['terminal_streams'][0]['components'][0]['id'], names[0])
        self.assertEqual(result['totals'], calculate_mrf(base())['totals'])

    def test_zero_streams_keep_all_declared_rows(self):
        result = calculate_mrf(snake(VECTORS[2]['input']))
        self.assertEqual([s['kind'] for s in result['terminal_streams']], ['product', 'other', 'capacity-bypass', 'final-reject'])
        self.assertTrue(all(len(s['components']) == 2 for s in result['terminal_streams']))
        self.assertIsNone(result['product_yield_fraction'])

    def test_pricing_never_changes_physical_routes(self):
        input = revenue()
        before = deepcopy(input)
        physical = calculate_mrf(input['process'])
        estimate = estimate_mrf_revenue(input)
        self.assertEqual(input, before)
        self.assertEqual(calculate_mrf(input['process']), physical)
        self.assertClose(estimate['totals']['unmarketed_wet_mass'], 13)
        self.assertClose(physical['totals']['final_reject']['wet_mass'], 6)

    def test_finite_python_int_overflow_rejected_before_arithmetic(self):
        input = base()
        input['components'][0]['wet_mass'] = 10 ** 500
        with self.assertRaises(ValidationError):
            calculate_mrf(input)

    def test_dictionary_subclass_not_treated_as_scientific_record(self):
        class Custom(dict):
            pass
        with self.assertRaises(ValidationError):
            calculate_mrf(Custom(base()))

    def test_negative_zero_normalized(self):
        input = base()
        input['components'][0]['element_masses']['P'] = -0.0
        output = calculate_mrf(input)
        self.assertEqual(math.copysign(1, output['totals']['input']['element_masses']['P']), 1)

    def test_utf16_boundary_preserves_eighty_supplementary_symbols(self):
        input = base()
        name = '😀' * 80
        input['components'][0]['id'] = name
        input['stages'][0]['products'][0]['target_component_ids'] = [name]
        input['stages'][0]['products'][0]['allocations'][0]['component_id'] = name
        input['stages'][0]['other_outflow']['allocations'][0]['component_id'] = name
        self.assertEqual(calculate_mrf(input)['terminal_streams'][0]['components'][0]['id'], name)

    def test_tiny_nonzero_is_not_absolute_zero(self):
        input = base()
        for row in input['components']:
            for key in row:
                if key not in ('id', 'element_masses'):
                    row[key] *= 1e-200
            row['element_masses'] = {key: value * 1e-200 for key, value in row['element_masses'].items()}
        input['stages'][0]['capacity_tonnes_per_hour'] *= 1e-200
        actual = calculate_mrf(input)['totals']['products']['wet_mass']
        self.assertGreater(actual, 0)
        self.assertClose(actual / 1e-200, 40)

    def test_tolerated_legacy_element_fraction_rounding_is_not_ash(self):
        input = base()
        input['components'][0]['element_masses']['C'] += 1e-11
        self.assertEqual(calculate_mrf(input)['totals']['input']['uncharacterized_dry_mass'], 8)


def reference_test(vector):
    def check(self):
        input = snake(deepcopy(vector['input']))
        before = deepcopy(input)
        result = (calculate_mrf if vector['operation'] == 'process' else estimate_mrf_revenue)(input)
        for path, expected in vector['expected'].items():
            actual = result
            for part in path.split('.'):
                if part.isdigit():
                    actual = actual[int(part)]
                else:
                    actual = actual[part if part in MRF_ELEMENTS else re.sub('[A-Z]', lambda m: '_' + m[0].lower(), part)]
            if isinstance(expected, (int, float)):
                self.assertClose(actual, expected)
            else:
                self.assertEqual(actual, expected)
        self.assertEqual(input, before)
        json.dumps(result, allow_nan=False)
    return check


for vector in VECTORS:
    setattr(MrfTests, 'test_reference_' + vector['id'].replace('-', '_'), reference_test(vector))


def put(value, path, replacement):
    parts = path.split('.')
    for part in parts[:-1]:
        value = value[int(part)] if part.isdigit() else value[part]
    last = int(parts[-1]) if parts[-1].isdigit() else parts[-1]
    value[last] = replacement


INVALID = [
    ('null_mass', 'components.0.water_mass', None), ('boolean_mass', 'components.0.water_mass', True),
    ('string_mass', 'components.0.water_mass', '12'), ('negative_mass', 'components.0.wet_mass', -1),
    ('nan_mass', 'components.0.wet_mass', float('nan')), ('infinite_mass', 'components.0.wet_mass', float('inf')),
    ('wrong_water_partition', 'components.0.water_mass', 13), ('wrong_element_partition', 'components.0.element_masses.P', 1),
    ('wrong_parallel_partition', 'components.0.remaining_dry_mass', 13), ('zero_period', 'period_days', 0),
    ('too_long_period', 'period_days', 367), ('calendar_hours', 'stages.0.operating_hours', 24.01),
    ('negative_capacity', 'stages.0.capacity_tonnes_per_hour', -1), ('availability', 'stages.0.availability_fraction', 1.01),
    ('negative_routing', 'stages.0.products.0.allocations.0.fraction', -.1),
    ('excess_routing', 'stages.0.other_outflow.allocations.0.fraction', .5),
    ('unknown_target', 'stages.0.products.0.target_component_ids', ['missing']),
    ('duplicate_target', 'stages.0.products.0.target_component_ids', ['Kağıt', 'Kağıt']),
    ('empty_components', 'components', []), ('empty_stages', 'stages', []), ('empty_products', 'stages.0.products', []),
    ('blank_id', 'components.0.id', ' \ufeff '), ('control_id', 'components.0.id', 'a\nb'),
    ('oversized_id', 'components.0.id', '😀' * 81), ('unknown_element', 'components.0.element_masses.ash', 0),
    ('capacity_overflow', 'stages.0.capacity_tonnes_per_hour', 1e308),
    ('cycle_is_unsupported', 'recirculation', {'from': 'a', 'to': 'a'}),
]


def invalid_test(path, replacement, operation='process'):
    def check(self):
        input = base() if operation == 'process' else revenue()
        put(input, path, replacement)
        with self.assertRaises(ValidationError):
            (calculate_mrf if operation == 'process' else estimate_mrf_revenue)(input)
    return check


for name, path, replacement in INVALID:
    setattr(MrfTests, 'test_reject_' + name, invalid_test(path, replacement))
for name, path, replacement in [
    ('currency', 'pricing.currency', 'try'), ('date', 'pricing.price_date', '2100-02-29'),
    ('year_zero', 'pricing.price_date', '0000-01-01'), ('blank_source', 'pricing.source.citation', ' '),
    ('source_kind', 'pricing.source.kind', 'AUTOMATIC'), ('market_fraction', 'pricing.products.0.marketed_fraction', 1.1),
    ('price_nan', 'pricing.products.0.price_per_tonne', float('nan')), ('revenue_overflow', 'pricing.products.0.price_per_tonne', 1e308),
    ('missing_prices', 'pricing.products', []), ('unknown_product', 'pricing.products.0.product_id', 'unknown'),
]:
    setattr(MrfTests, 'test_revenue_reject_' + name, invalid_test(path, replacement, 'revenue'))


if __name__ == '__main__':
    unittest.main()
