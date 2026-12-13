"""One explicit cross-language comparison of the checked waste v2 boundary."""
import json
import math
from pathlib import Path
import subprocess
import sys
import unittest
from openenviro.checked_waste import checked_daily_waste, project_checked_landfill_schedule
from openenviro.errors import ValidationError

ROOT = Path(__file__).resolve().parents[2]
NODE = r"""
import {readFileSync} from 'node:fs';
import {checkedDailyWaste,projectCheckedLandfillSchedule} from './packages/core/src/checkedWaste.ts';
const cases=JSON.parse(readFileSync(0,'utf8'));
const annualKeys=['baseYear','startYear','endYear','basePopulation','annualPopulationGrowth','baseWasteRate','annualWasteRateGrowth','recyclingFraction','compostFractionOfResidual','compostRejectFraction','daysInYear'];
const values=cases.map(c=>{try{
 const result=c.kind==='daily'?checkedDailyWaste(...c.args):projectCheckedLandfillSchedule(Object.fromEntries(annualKeys.map((k,i)=>[k,c.args[i]]))).rows.map(r=>[r.population,r.wasteRate,r.dailyGenerated,r.dailyRecycled,r.dailyCompostFeed,r.dailyCompostReject,r.dailyCompostRetained,r.dailyLandfill,r.annualLandfill,r.cumulativeLandfill]);
 return {id:c.id,ready:true,result};
}catch(e){if(!(e instanceof RangeError))throw e;return {id:c.id,ready:false};}});
console.log(JSON.stringify(values));
"""
MIN = math.ulp(0.0)
ALMOST_ONE = math.nextafter(1.0, 0.0)
KEYS = ['base_year','start_year','end_year','base_population','annual_population_growth','base_waste_rate','annual_waste_rate_growth','recycling_fraction','compost_fraction_of_residual','compost_reject_fraction','days_in_year']
BASE = [2020, 2020, 2020, 500000, 0, 1.2, 0, .2, .5, .25, 365]


def annual(name, ready, **changes):
    return dict(id=name, kind='annual', ready=ready, args=[changes.get(key, value) for key, value in zip(KEYS, BASE)])


class CheckedWasteParity(unittest.TestCase):
    def test_checked_boundary_acceptance_and_values(self):
        cases = [dict(id=name, kind='daily', ready=ready, args=args) for name, ready, args in [
            ('mass', True, [500000, 1.2]), ('fractional', True, [123.45, 1.3]),
            ('zero', True, [0, sys.float_info.max]), ('smallest-positive', True, [1000, MIN]),
            ('underflow', False, [MIN, 1]), ('overflow', False, [1e308, 1e308]),
            ('intermediate-overflow', False, [sys.float_info.max, 2]), ('negative', False, [-1, 1]),
        ]] + [
            annual('annual-mass', True), annual('growing', True, end_year=2024, annual_population_growth=.01, annual_waste_rate_growth=.02),
            annual('explicit-zero', True, base_waste_rate=0, end_year=2022, annual_waste_rate_growth=sys.float_info.max),
            annual('extinction', True, annual_population_growth=-1, end_year=2022),
            annual('recycling-all', True, recycling_fraction=1),
            annual('population-underflow', False, base_population=MIN, base_waste_rate=1000, annual_population_growth=-.5, start_year=2021, end_year=2021),
            annual('rate-underflow', False, base_waste_rate=MIN, annual_waste_rate_growth=-.5, start_year=2021, end_year=2021),
            annual('unit-underflow', False, base_waste_rate=MIN),
            annual('recycling-underflow', False, base_population=1, base_waste_rate=1, recycling_fraction=MIN),
            annual('compost-underflow', False, base_population=1, base_waste_rate=1, recycling_fraction=0, compost_fraction_of_residual=MIN),
            annual('reject-underflow', False, base_population=1, base_waste_rate=1, recycling_fraction=0, compost_fraction_of_residual=1, compost_reject_fraction=MIN),
            annual('residual-zero', False, base_population=1, base_waste_rate=MIN*1000, recycling_fraction=ALMOST_ONE),
            annual('landfill-zero', False, base_population=1, base_waste_rate=MIN*1000, recycling_fraction=0, compost_fraction_of_residual=ALMOST_ONE),
            annual('retained-zero', False, base_population=1, base_waste_rate=MIN*1000, recycling_fraction=0, compost_fraction_of_residual=1, compost_reject_fraction=ALMOST_ONE),
            annual('effective-zero', False, base_population=1e307, base_waste_rate=1000, recycling_fraction=ALMOST_ONE, compost_fraction_of_residual=1, compost_reject_fraction=MIN, days_in_year=1),
            annual('annual-overflow', False, base_population=sys.float_info.max, base_waste_rate=1000),
        ]
        run = subprocess.run(['node','--experimental-strip-types','--input-type=module','-e',NODE], cwd=ROOT, input=json.dumps(cases,allow_nan=False), capture_output=True, encoding='utf-8', check=True, timeout=60)
        observed = json.loads(run.stdout)
        self.assertEqual([r['id'] for r in observed], [c['id'] for c in cases])
        self.assertEqual(len(cases),24)
        for case, ts in zip(cases, observed):
            with self.subTest(case=case['id']):
                self.assertEqual(ts['ready'], case['ready'])
                def invoke():
                    if case['kind']=='daily':
                        return checked_daily_waste(*case['args'])
                    r=project_checked_landfill_schedule(**dict(zip(KEYS,case['args'])))
                    return [[x.population,x.waste_rate,x.daily_generated,x.daily_recycled,x.daily_compost_feed,x.daily_compost_reject,x.daily_compost_retained,x.daily_landfill,x.annual_landfill,x.cumulative_landfill] for x in r.rows]
                if not case['ready']:
                    with self.assertRaises(ValidationError):
                        invoke()
                elif case['kind']=='daily':
                    self.assertEqual(ts['result'],invoke())
                else:
                    py=invoke()
                    self.assertEqual(len(ts['result']),len(py))
                    for a,b in zip(ts['result'],py):
                        self.assertEqual(len(a),len(b))
                        for x,y in zip(a,b):
                            self.assertEqual(x==0,y==0)
                            self.assertTrue(math.isclose(x,y,rel_tol=1e-12,abs_tol=0),(x,y))
