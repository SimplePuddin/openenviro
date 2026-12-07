"""Run the same accept/reject vectors through actual TS and Python functions."""
import json, math, subprocess, unittest
from pathlib import Path
from openenviro.population import project_population
from openenviro.errors import ValidationError
ROOT=Path(__file__).resolve().parents[2]

class PopulationInputParity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        p=subprocess.run(['node','--experimental-strip-types',str(ROOT/'tools/foundation/population_contract_vectors.mjs')],cwd=ROOT,capture_output=True,encoding='utf-8',errors='strict',check=True,timeout=60)
        cls.vectors=json.loads(p.stdout)
    def test_all_expected_acceptances_and_rejections(self):
        self.assertEqual(len(self.vectors),22)
        self.assertEqual(sum(x['expected'] for x in self.vectors),7)
        for v in self.vectors:
            with self.subTest(case=v['name']):
                self.assertEqual(v['accepted'],v['expected'])
                if not v['expected']:
                    with self.assertRaises(ValidationError):project_population(*v['input'])
                else:
                    r=project_population(*v['input'])
                    for ts,py in [('arithmetic','arithmetic'),('geometric','geometric'),('arithmeticGrowth','arithmetic_growth'),('geometricGrowth','geometric_growth')]:
                        self.assertTrue(math.isclose(v['result'][ts],getattr(r,py),rel_tol=1e-11,abs_tol=1e-9),(v['name'],ts))
