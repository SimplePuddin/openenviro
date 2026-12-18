"""Synthetic annual site balances, integration with the core and Decimal replay."""
import json
import math
from pathlib import Path
import subprocess
import unittest

from tail_water_evidence import water_rows


ROOT = Path(__file__).resolve().parents[3]
WATER = dict(area='10000', rain='800', evap='300', runoff='25', external='0', initial='0',
             storage='500', drain='50', collection='90', capacity='6', days='300', recovery='80',
             cod='1000', removal='90', transfer='50', specific='2', tariff='0.15', fee='3')
SCRIPT = """
import {readFileSync} from 'node:fs'
import {waterStudy} from './tools/science/studio/tail_water.mjs'
const cases=JSON.parse(readFileSync(0,'utf8'))
const results=cases.map(([w,years])=>{
  try{return waterStudy(w,years.map(year=>({year})))}
  catch(e){return {error:e.message}}
})
process.stdout.write(JSON.stringify(results))
"""


def run_water(cases):
    raw = subprocess.check_output(
        ['node', '--import', './tools/connect/deny_net.mjs', '--input-type=module', '-e', SCRIPT],
        input=json.dumps(cases).encode(), cwd=ROOT, timeout=30)
    return json.loads(raw)


class TailWaterTests(unittest.TestCase):
    def compare(self, n=1, **changes):
        settings = dict(WATER, **changes)
        years = list(range(2031, 2031+n))
        actual, = run_water([(settings, years)])
        self.assertNotIn('error', actual)
        expected = water_rows(settings, years)
        self.assertEqual(actual['firstBypass'], next((r['year'] for r in expected if r['bypass']), None))
        for row, ref in zip(actual['years'], expected, strict=True):
            self.assertEqual(row.keys(), ref.keys())
            for k, v in row.items():
                self.assertEqual(v == 0, ref[k] == 0, (row['year'], k))
                self.assertTrue(math.isclose(v, float(ref[k]), rel_tol=1e-12, abs_tol=1e-10), (row['year'], k))
        return actual['years']

    def test_annual_fluxes_carry_and_treatment_price(self):
        first, second = self.compare(2)
        self.assertEqual(first, dict(year=2031, initial=0, rain=8000, runoff=2000, evap=3000,
                          external=0, stored=250, collected=2475, leakage=275, capacity=1800,
                          treated=1800, bypass=675, recovered=1440, concentrate=360, codIn=2475,
                          codBypass=675, codRecovered=180, codConcentrate=810, codResidual=810,
                          kwh=3600, power=540, total=5940))
        self.assertEqual((second['initial'], second['collected'], second['bypass']), (250, 2700, 900))

    def test_area_changes_depth_conversion_but_preserves_external_water(self):
        r, = self.compare(area='5000', external='250', collection='100')
        self.assertEqual((r['rain'], r['evap'], r['collected']), (4000, 1500, 1500))
        zero, = self.compare(area='0', external='250', storage='0', collection='100')
        self.assertEqual((zero['rain'], zero['evap'], zero['collected']), (0, 0, 250))

    def test_dry_period_depletes_storage_without_negative_drainage(self):
        a, b = self.compare(2, initial='2000', rain='0', evap='150')
        self.assertEqual((a['evap'], a['stored'], a['collected']), (1500, 250, 225))
        self.assertEqual((b['initial'], b['evap'], b['stored'], b['collected']), (250, 250, 0, 0))

    def test_initial_excess_drains_and_collection_is_applied_once(self):
        a, b = self.compare(2, rain='0', evap='0', initial='800', drain='0', collection='25')
        self.assertEqual((a['stored'], a['collected'], a['leakage']), (500, 75, 225))
        self.assertEqual((b['initial'], b['stored'], b['collected']), (500, 500, 0))

    def test_capacity_exact_and_shortfall(self):
        a, b = self.compare(2, capacity='8,25')
        self.assertEqual((a['bypass'], b['bypass']), (0, 225))
        small, = self.compare(capacity='8.249999')
        self.assertAlmostEqual(small['bypass'], 0.0003, places=12)
        off, = self.compare(capacity='0', recovery='0', removal='0')
        self.assertEqual((off['bypass'], off['codBypass'], off['total'], off['kwh']), (2475, 2475, 0, 0))

    def test_zero_net_recharge_has_no_false_bypass_or_cod(self):
        # 425.5 × (1 − 0.2) = 340.4 mm exactly, including decimal comma input.
        rows = self.compare(200, area='34251.5', rain='425.5', runoff='20', evap='340,4',
                            capacity='0', storage='0')
        self.assertTrue(all(r['collected'] == r['bypass'] == r['codIn'] == 0 for r in rows))

    def test_cod_transfer_at_recovery_endpoints(self):
        zero, = self.compare(recovery='0', removal='100', transfer='0')
        self.assertEqual((zero['recovered'], zero['codRecovered'], zero['codConcentrate']), (0, 0, 1800))
        full, = self.compare(recovery='100', transfer='100')
        self.assertEqual((full['concentrate'], full['codConcentrate'], full['codResidual']), (0, 0, 1620))
        pure, = self.compare(cod='0', recovery='100')
        self.assertEqual(pure['codIn'], 0)

    def test_near_endpoints_and_long_storage_sequence(self):
        x, = self.compare(rain='1000000', area='1000000', runoff='0', evap='999999.999999',
                          storage='0', collection='100', recovery='99.999999', removal='99.999999')
        self.assertAlmostEqual(x['collected'], 0.001, places=15)
        self.assertAlmostEqual(x['codRecovered'], 1e-11, places=18)
        rows = self.compare(200, storage='400000', drain='0.000001', initial='125.25')
        self.assertGreater(rows[-1]['collected'], rows[0]['collected'])
        dry = dict(WATER, rain='0', evap='0', collection='0.000001', initial='0.000001',
                   drain='99.999999', specific='0.000001', tariff='0.000001', fee='0', cod='0')
        years = list(range(2031, 2070))
        self.assertEqual(run_water([(dry, years)]), [{'error': 'waterPrecision:water-drain'}])
        with self.assertRaisesRegex(ValueError, 'resolution'):
            water_rows(dry, years)

    def test_invalid_shape_days_ranges_and_impossible_cod(self):
        cases = [(dict(WATER, **{key: x}), code+':water-'+key) for key, x, code in (
            ('days', '0', 'range'), ('days', '366', 'range'), ('days', '1.5', 'range'),
            ('recovery', '0', 'waterCOD'), ('recovery', '100', 'waterCOD'),
            ('cod', True, 'missing'), ('specific', '', 'missing'), ('area', '1000001', 'range'),
            ('initial', '-1', 'precision'), ('rain', '0.0000001', 'precision'),
            ('drain', '100.000001', 'range'), ('runoff', '5,0.2', 'precision'))]
        cases.append((dict(WATER, result=0), 'fields'))
        cases.append(({k: v for k, v in WATER.items() if k != 'evap'}, 'missing:water-evap'))
        results = run_water([(w, [2031]) for w, _ in cases])
        for (w, code), observed in zip(cases, results, strict=True):
            self.assertEqual(observed, {'error': code})
            with self.assertRaises(ValueError):
                water_rows(w, [2031])

    def test_nonconsecutive_or_outside_horizon_refused(self):
        cases = [[], [0], [10000], [2031, 2031], [2031, 2033], list(range(2031, 2232))]
        for years, result in zip(cases, run_water([(WATER, y) for y in cases]), strict=True):
            self.assertIn('error', result)
            with self.assertRaises(ValueError):
                water_rows(WATER, years)
