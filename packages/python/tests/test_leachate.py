"""Independent dimensional, conservation, calendar and validation tests for E01."""

from copy import deepcopy
import json
import math
from pathlib import Path
import re
import unittest

from openenviro import LEACHATE_LIMITS, ValidationError, calculate_water_balance, calculate_leachate_loads, screen_leachate_treatment

ROOT = Path(__file__).resolve().parents[3]
FIXTURES = json.loads((ROOT / 'docs/models/leachate-reference-vectors.json').read_text(encoding='utf-8'))['vectors']
FUNCTIONS = {'water': calculate_water_balance, 'loads': calculate_leachate_loads, 'treatment': screen_leachate_treatment}


def snake(key):
    return re.sub(r'([A-Z])', lambda m: '_' + m[1].lower(), key)


def normalized(value):
    if isinstance(value, dict):
        return {snake(k): normalized(v) for k, v in value.items()}
    if isinstance(value, list):
        return [normalized(v) for v in value]
    return value


def water(**overrides):
    result = normalized(deepcopy(FIXTURES[0]['input']))
    result['periods'][0]['surfaces'][0].update(overrides)
    return result


def loads():
    return dict(time_step='monthly', periods=[dict(year=2024, month=2, volume_m3=100, pollutants=[dict(id='COD', concentration_mg_l=1000)])])


def treatment():
    return normalized(deepcopy(FIXTURES[6]['input']))


class ReferenceTests(unittest.TestCase):
    def assert_close(self, actual, expected):
        self.assertTrue(math.isfinite(actual))
        self.assertLessEqual(abs(actual - expected), 1e-11 * max(1, abs(expected)))


def reference_test(vector):
    def check(self):
        input = normalized(deepcopy(vector['input']))
        before = deepcopy(input)
        result = FUNCTIONS[vector['operation']](input)
        self.assertEqual(input, before, 'No mutation of supplied project inputs')
        for path, expected in vector['expected'].items():
            actual = result
            for part in path.split('.'):
                actual = actual[int(part)] if part.isdigit() else actual[snake(part)]
            with self.subTest(path=path):
                if isinstance(expected, (int, float)) and not isinstance(expected, bool):
                    self.assert_close(actual, expected)
                else:
                    self.assertEqual(actual, expected)
        json.dumps(result, allow_nan=False)
    return check


for vector in FIXTURES:
    setattr(ReferenceTests, 'test_' + vector['id'].replace('-', '_'), reference_test(vector))


class WaterTests(unittest.TestCase):
    def test_gregorian_centuries(self):
        for year, days in ((1900, 28), (2000, 29), (2024, 29), (2100, 28), (2400, 29)):
            with self.subTest(year=year):
                value = water(); value['periods'][0]['year'] = year
                self.assertEqual(calculate_water_balance(value)['totals']['days'], days)

    def test_year_boundary_and_partial_year(self):
        value = water(); first = value['periods'][0]; first.update(year=2023, month=12)
        value['periods'].append(dict(deepcopy(first), year=2024, month=1))
        result = calculate_water_balance(value)
        self.assertEqual(result['totals']['days'], 62)
        self.assertEqual([r['complete_year'] for r in result['annual']], [False, False])
        self.assertEqual(result['annual'][1]['initial_storage_m3'], result['annual'][0]['final_storage_m3'])

    def test_monthly_complete_year_sums_outputs(self):
        value = water(); value['periods'] = [dict(deepcopy(value['periods'][0]), month=m) for m in range(1, 13)]
        result = calculate_water_balance(value)
        self.assertTrue(result['annual'][0]['complete_year'])
        self.assertEqual(result['totals']['days'], 366)
        self.assertEqual(result['totals']['precipitation_m3'], 1200)
        self.assertAlmostEqual(result['totals']['collected_m3'], sum(p['collected_m3'] for p in result['rows']))

    def test_drainage_is_per_period(self):
        value = water(area_m2=0, external_water_m3=0, storage_capacity_m3=100, drainage_fraction=.5)
        value['surfaces'][0]['initial_storage_m3'] = 100
        value['periods'] = [dict(deepcopy(value['periods'][0]), month=m) for m in range(1, 4)]
        self.assertEqual([r['final_storage_m3'] for r in calculate_water_balance(value)['rows']], [50, 25, 12.5])
        value.update(time_step='annual', periods=[dict(deepcopy(value['periods'][0]), month=None)])
        self.assertEqual(calculate_water_balance(value)['totals']['final_storage_m3'], 50)

    def test_state_does_not_infer_coefficients(self):
        active = water(); closed = deepcopy(active); closed['periods'][0]['surfaces'][0]['state'] = 'closed'
        self.assertEqual(calculate_water_balance(active)['totals'], calculate_water_balance(closed)['totals'])

    def test_external_water_is_not_subject_to_rainfall_runoff(self):
        value = water(precipitation_mm=0, runoff_fraction=1, evapotranspiration_demand_mm=0, external_water_m3=100, storage_capacity_m3=0, collection_fraction=1)
        value['surfaces'][0]['initial_storage_m3'] = 0
        result = calculate_water_balance(value)['totals']
        self.assertEqual(result['runoff_m3'], 0); self.assertEqual(result['collected_m3'], 100)

    def test_initial_storage_above_capacity_is_not_lost(self):
        value = water(area_m2=0, external_water_m3=0, storage_capacity_m3=10, drainage_fraction=0)
        value['surfaces'][0]['initial_storage_m3'] = 100
        result = calculate_water_balance(value)['totals']
        self.assertEqual(result['capacity_overflow_m3'], 90); self.assertEqual(result['final_storage_m3'], 10)
        self.assertEqual(result['balance_error_m3'], 0)

    def test_surface_reordering_keeps_identity(self):
        value = water(area_m2=0, external_water_m3=0, storage_capacity_m3=100, drainage_fraction=.5)
        value['surfaces'] = [dict(id='cell-1', initial_storage_m3=100), dict(id='second', initial_storage_m3=20)]
        first = value['periods'][0]; first['month'] = 1
        first['surfaces'].append(dict(deepcopy(first['surfaces'][0]), id='second'))
        second = dict(deepcopy(first), month=2); second['surfaces'].reverse(); value['periods'].append(second)
        result = calculate_water_balance(value)
        self.assertEqual(result['final_storage'], [dict(id='cell-1', storage_m3=25), dict(id='second', storage_m3=5)])

    def test_independent_water_conservation_over_variable_area_and_cover(self):
        value = water(); seed = value['periods'][0]['surfaces'][0]
        value['surfaces'] = [dict(id='cell-1', initial_storage_m3=37), dict(id='other', initial_storage_m3=91)]
        value['periods'] = [dict(year=2023 + i // 12, month=i % 12 + 1,
            surfaces=[dict(seed, id=s['id'], state='closed' if i > 15 else 'active',
                           area_m2=0 if i == 18 else (i + 1) * (j + 7), precipitation_mm=i * 9,
                           runoff_fraction=(i % 9) / 10, evapotranspiration_demand_mm=(i % 7) * 13,
                           external_water_m3=j * 7, storage_capacity_m3=(i % 6) * 17,
                           drainage_fraction=(i % 5) / 4, collection_fraction=(i % 8) / 7)
                      for j, s in enumerate(value['surfaces'])]) for i in range(36)]
        result = calculate_water_balance(value)
        for p in [s for r in result['rows'] for s in r['surfaces']] + result['rows'] + result['annual'] + [result['totals']]:
            incoming = p['initial_storage_m3'] + p['precipitation_m3'] + p['external_water_m3']
            outgoing = p['runoff_m3'] + p['actual_evapotranspiration_m3'] + p['collected_m3'] + p['leakage_m3'] + p['final_storage_m3']
            self.assertTrue(math.isclose(incoming, outgoing, rel_tol=1e-11, abs_tol=1e-11))
            self.assertLessEqual(p['actual_evapotranspiration_m3'], p['evapotranspiration_demand_m3'])


class LoadTreatmentTests(unittest.TestCase):
    def test_one_mg_l_times_one_m3_is_one_gram(self):
        value = loads(); value['periods'][0].update(volume_m3=1, pollutants=[dict(id='COD', concentration_mg_l=1)])
        self.assertEqual(calculate_leachate_loads(value)['totals']['pollutants'][0]['load_kg'], .001)

    def test_metrics_are_not_summed_across_identifiers(self):
        value = loads(); value['periods'][0]['pollutants'].append(dict(id='TOC', concentration_mg_l=100))
        result = calculate_leachate_loads(value)['totals']
        self.assertEqual(len(result['pollutants']), 2); self.assertNotIn('load_kg', result)

    def test_small_concentration_large_volume_is_representable(self):
        value = loads(); value['periods'][0].update(volume_m3=1e308, pollutants=[dict(id='COD', concentration_mg_l=1e-320)])
        result = calculate_leachate_loads(value)['totals']['pollutants'][0]
        self.assertGreater(result['load_kg'], 0); self.assertEqual(result['flow_weighted_concentration_mg_l'], 1e-320)

    def test_zero_capacity_bypasses_all_mass(self):
        value = treatment(); value['periods'][0]['capacity_m3_per_day'] = 0
        result = screen_leachate_treatment(value)['totals']
        self.assertEqual(result['treated_volume_m3'], 0); self.assertEqual(result['bypass_volume_m3'], 1000)
        self.assertEqual(result['pollutants'][0]['bypass_load_kg'], 1000)
        self.assertIsNone(result['pollutants'][0]['recovered_concentration_mg_l'])

    def test_zero_influent_does_not_fabricate_flow_or_residual(self):
        value = treatment(); value['periods'][0]['influent_volume_m3'] = 0
        result = screen_leachate_treatment(value)['totals']
        for key in ('recovered_volume_m3', 'bypass_volume_m3', 'concentrate_volume_m3'):
            self.assertEqual(result[key], 0)
        self.assertEqual(result['pollutants'][0]['residual_load_kg'], 0)
        self.assertIsNone(result['pollutants'][0]['combined_effluent_concentration_mg_l'])

    def test_fractional_operating_days(self):
        value = treatment(); value['periods'][0]['operating_days'] = .5
        self.assertEqual(screen_leachate_treatment(value)['totals']['capacity_volume_m3'], 12.5)

    def test_removal_is_mass_not_concentration(self):
        value = treatment(); value['periods'][0].update(capacity_m3_per_day=100, water_recovery_fraction=.5)
        value['periods'][0]['pollutants'][0]['removal_fraction'] = .5
        result = screen_leachate_treatment(value)['totals']['pollutants'][0]
        self.assertEqual(result['recovered_load_kg'], 500); self.assertEqual(result['recovered_concentration_mg_l'], 1000)

    def test_explicit_carrier_water_required(self):
        for recovery in (0, 1):
            value = treatment(); value['periods'][0]['water_recovery_fraction'] = recovery
            with self.subTest(recovery=recovery), self.assertRaises(ValidationError):
                screen_leachate_treatment(value)

    def test_treatment_conservation_over_two_years(self):
        value = treatment(); seed = value['periods'][0]
        value['periods'] = [dict(seed, year=2023 + i // 12, month=i % 12 + 1,
            influent_volume_m3=37 * i, capacity_m3_per_day=i % 7, operating_days=i % 20,
            water_recovery_fraction=(i % 5 + 1) / 7,
            pollutants=[dict(id=f'p{j}', influent_concentration_mg_l=(i + 1) * (j + 1) * 17,
                             removal_fraction=(i % 4) / 3, residual_transfer_fraction=j / 2) for j in range(3)])
            for i in range(24)]
        result = screen_leachate_treatment(value)
        for p in result['rows'] + result['annual'] + [result['totals']]:
            self.assertTrue(math.isclose(p['influent_volume_m3'], p['recovered_volume_m3'] + p['concentrate_volume_m3'] + p['bypass_volume_m3'], rel_tol=1e-11, abs_tol=1e-11))
            for q in p['pollutants']:
                self.assertTrue(math.isclose(q['influent_load_kg'], q['recovered_load_kg'] + q['concentrate_load_kg'] + q['residual_load_kg'] + q['bypass_load_kg'], rel_tol=1e-11, abs_tol=1e-11))

    def test_calendar_day_capacity_bound(self):
        for year, days in ((1900, 28), (2000, 29), (2024, 29), (2100, 28)):
            value = treatment(); value['periods'][0].update(year=year, operating_days=days)
            self.assertEqual(screen_leachate_treatment(value)['totals']['capacity_volume_m3'], 25 * days)
            value['periods'][0]['operating_days'] += .01
            with self.assertRaises(ValidationError): screen_leachate_treatment(value)


class ValidationTests(unittest.TestCase):
    def test_every_input_key_is_required(self):
        def paths(value, prefix=()):
            if isinstance(value, list):
                for i, item in enumerate(value): yield from paths(item, prefix + (i,))
            elif isinstance(value, dict):
                for key, item in value.items():
                    yield prefix + (key,)
                    yield from paths(item, prefix + (key,))
        for factory, function in ((water, calculate_water_balance), (loads, calculate_leachate_loads), (treatment, screen_leachate_treatment)):
            value = factory()
            for parts in paths(value):
                copy = deepcopy(value); item = copy
                for part in parts[:-1]: item = item[part]
                del item[parts[-1]]
                with self.subTest(function=function.__name__, path=parts), self.assertRaises(ValidationError): function(copy)

    def test_numeric_types_and_nonfinite_values(self):
        for invalid in (math.nan, math.inf, -math.inf, -1, None, True, '10', 10**1000):
            for factory, function, field in ((water, calculate_water_balance, 'precipitation_mm'), (loads, calculate_leachate_loads, 'volume_m3'), (treatment, screen_leachate_treatment, 'influent_volume_m3')):
                value = factory(); target = value['periods'][0]
                if factory is water: target = target['surfaces'][0]
                target[field] = invalid
                with self.subTest(function=function.__name__, value=str(invalid)[:25]), self.assertRaises(ValidationError): function(value)

    def test_calendar_gaps_duplicates_order_and_bounds(self):
        for factory, function in ((water, calculate_water_balance), (loads, calculate_leachate_loads), (treatment, screen_leachate_treatment)):
            for year, month in ((0, 1), (10000, 1), (2024.5, 1), (2024, 0), (2024, 13), (2024, None), (2024, 1.5), (True, 1)):
                value = factory(); value['periods'][0].update(year=year, month=month)
                with self.assertRaises(ValidationError): function(value)
            for month in (1, 2, 4):
                value = factory(); value['periods'].append(dict(deepcopy(value['periods'][0]), month=month))
                with self.assertRaises(ValidationError): function(value)
            value = factory(); value['time_step'] = 'annual'
            with self.assertRaises(ValidationError): function(value)

    def test_empty_arrays_unknown_fields_and_shapes(self):
        for factory, function in ((water, calculate_water_balance), (loads, calculate_leachate_loads), (treatment, screen_leachate_treatment)):
            for value in (None, [], {}, dict(factory(), guessed_default=0), dict(factory(), periods=[])):
                with self.assertRaises(ValidationError): function(value)

    def test_fraction_bounds(self):
        for bad in (-.01, 1.01, math.nan, True):
            for key in ('runoff_fraction', 'drainage_fraction', 'collection_fraction'):
                with self.assertRaises(ValidationError): calculate_water_balance(water(**{key: bad}))
            for key in ('removal_fraction', 'residual_transfer_fraction'):
                value = treatment(); value['periods'][0]['pollutants'][0][key] = bad
                with self.assertRaises(ValidationError): screen_leachate_treatment(value)

    def test_entity_ids_cannot_duplicate_or_disappear(self):
        value = water(); value['periods'][0]['surfaces'][0]['id'] = 'unknown'
        with self.assertRaises(ValidationError): calculate_water_balance(value)
        value = water(); value['surfaces'].append(deepcopy(value['surfaces'][0]))
        with self.assertRaises(ValidationError): calculate_water_balance(value)
        for factory, function in ((loads, calculate_leachate_loads), (treatment, screen_leachate_treatment)):
            value = factory(); value['periods'].append(dict(deepcopy(value['periods'][0]), month=3)); value['periods'][1]['pollutants'][0]['id'] = 'changed'
            with self.assertRaises(ValidationError): function(value)
            value = factory(); value['periods'][0]['pollutants'].append(deepcopy(value['periods'][0]['pollutants'][0]))
            with self.assertRaises(ValidationError): function(value)

    def test_identifier_js_length_and_whitespace_match(self):
        for bad in ('', ' a', 'a ', 'a\nb', 'a' * 81, '\U0001f30d' * 41, '\ufeffa'):
            value = loads(); value['periods'][0]['pollutants'][0]['id'] = bad
            with self.assertRaises(ValidationError): calculate_leachate_loads(value)
        for valid in ('__proto__', '\u0085a', '\U0001f30d' * 40):
            value = loads(); value['periods'][0]['pollutants'][0]['id'] = valid
            self.assertEqual(calculate_leachate_loads(value)['totals']['pollutants'][0]['id'], valid)

    def test_bounds_period_product(self):
        self.assertEqual(LEACHATE_LIMITS, dict(periods=1200, surfaces=32, pollutants=32, cells=12000))
        value = water(); value['surfaces'] = [dict(id=f's{i}', initial_storage_m3=0) for i in range(30)]
        value['periods'] = [dict(year=2000 + i // 12, month=i % 12 + 1, surfaces=[]) for i in range(401)]
        with self.assertRaisesRegex(ValidationError, 'product'): calculate_water_balance(value)
        value = loads(); seed = value['periods'][0]
        value['periods'] = [dict(seed, year=2000 + i // 12, month=i % 12 + 1, pollutants=[dict(id=f'p{j}', concentration_mg_l=0) for j in range(30)]) for i in range(401)]
        with self.assertRaisesRegex(ValidationError, 'product'): calculate_leachate_loads(value)

    def test_maximum_period_count_and_calendar_year(self):
        value = water(precipitation_mm=0, external_water_m3=0); value['surfaces'][0]['initial_storage_m3'] = 0
        value['time_step'] = 'annual'; seed = value['periods'][0]
        value['periods'] = [dict(seed, year=8800 + i, month=None) for i in range(1200)]
        self.assertEqual(len(calculate_water_balance(value)['rows']), 1200)
        value['periods'].append(deepcopy(value['periods'][-1]))
        with self.assertRaises(ValidationError): calculate_water_balance(value)

    def test_numerical_overflow_and_positive_underflow(self):
        with self.assertRaises(ValidationError): calculate_water_balance(water(area_m2=1e308, precipitation_mm=1e308))
        for scale in (1e308, 1e-300):
            value = loads(); value['periods'][0].update(volume_m3=scale, pollutants=[dict(id='COD', concentration_mg_l=scale)])
            with self.assertRaises(ValidationError): calculate_leachate_loads(value)
        value = treatment(); value['periods'][0]['capacity_m3_per_day'] = 1e308
        with self.assertRaises(ValidationError): screen_leachate_treatment(value)


if __name__ == '__main__':
    unittest.main()
