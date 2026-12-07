"""Real TS/Python shared-domain comparisons for the new internal project contracts."""
from __future__ import annotations
import json, subprocess, unittest, math
from pathlib import Path
from openenviro.population import project_population
from openenviro.waste import daily_waste
from openenviro.annual_waste import project_landfill_schedule
ROOT=Path(__file__).resolve().parents[2]

class ProjectContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        p=subprocess.run(['node','--experimental-strip-types',str(ROOT/'tools/foundation/contract_vectors.mjs')],cwd=ROOT,capture_output=True,encoding='utf-8',errors='strict',timeout=60,check=True)
        cls.v=json.loads(p.stdout)
    def near(self,a,b):
        self.assertTrue(math.isfinite(a) and math.isfinite(b) and math.isclose(a,b,rel_tol=1e-10,abs_tol=1e-8),(a,b))
    def test_metadata_units_and_real_functions(self):
        self.assertEqual(self.v['schemaVersion'],1)
        self.assertEqual(len(self.v['parameters']),12)
        self.assertEqual(self.v['parameters']['baseWasteRate']['unit'],'kg/person/day')
        self.assertEqual(self.v['parameters']['recyclingFraction']['maximum'],1)
        self.assertEqual({x['id'] for x in self.v['models']},{'population-two-observation-v1','daily-waste-v1','annual-waste-v1'})
    def test_population_common_domain(self):
        self.assertEqual(len(self.v['population']),3)
        for x in self.v['population']:
            r=project_population(*x['input'])
            for ts,py in [('arithmetic','arithmetic'),('geometric','geometric'),('arithmeticGrowth','arithmetic_growth'),('geometricGrowth','geometric_growth')]:self.near(x['result'][ts],getattr(r,py))
    def test_daily_waste(self):
        self.assertEqual(len(self.v['waste']),4)
        for x in self.v['waste']:self.near(x['result'],daily_waste(*x['input']))
    def test_annual_profiles(self):
        pairs={'baseYear':'base_year','basePopulation':'base_population','annualPopulationGrowth':'annual_population_growth','startYear':'start_year','endYear':'end_year','baseWasteRate':'base_waste_rate','annualWasteRateGrowth':'annual_waste_rate_growth','recyclingFraction':'recycling_fraction','compostFractionOfResidual':'compost_fraction_of_residual','compostRejectFraction':'compost_reject_fraction','daysInYear':'days_in_year'}
        self.assertEqual([x['scenario']['projection']['basePopulation'] for x in self.v['profiles']],[5000,50000,250000,1000000,5000000])
        for x in self.v['profiles']:
            s=x['scenario']; p=s['projection']; self.assertEqual(set(p),set(pairs)); self.assertIn('not measured',s['provenance']['note'])
            r=project_landfill_schedule(**{py:p[ts] for ts,py in pairs.items()}); d=r.rows[s['designYear']-r.start_year]; q=x['summary']
            for ts,py in [('population','population'),('dailyGenerated','daily_generated'),('annualGenerated','annual_generated'),('annualLandfill','annual_landfill')]:self.near(q[ts],getattr(d,py))
            self.near(q['lifetimeLandfill'],r.total_landfill_mass);self.assertEqual(q['operatingYears'],r.design_years)
            for row in r.rows:self.near(row.annual_generated,row.annual_recycled+row.annual_compost_retained+row.annual_landfill)
