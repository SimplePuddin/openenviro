import unittest
from copy import deepcopy
from pathlib import Path
import itertools
import math
import json
import random
import tempfile
from network import assess, network, load, validate, bind, enumerate_plans
from highs_adapter import optimize

D=load(Path(__file__).with_name('case.json'))


class Ledger(unittest.TestCase):
    def setUp(self):
        self.d=deepcopy(D)

    def test_hand_reference(self):
        # 4 t/day, 300 d, 10 km, 4 kWh/t. Inputs are synthetic.
        x=assess(self.d,[[4,0,0,0]])
        self.assertEqual(x['annualOpex'],8880)
        self.assertAlmostEqual(x['npCost'],8880/1.1+8880/1.21)
        self.assertEqual(x['annualKgCO2e'],1200*(2+25+4*.4+10*.05))
        self.assertEqual(x['annualNetKWh'],-4800)
        self.assertEqual(x['wetTDay']['landfill'],4)
        self.d['realDiscount']=0
        self.assertEqual(assess(self.d,[[4,0,0,0]])['npCost'],17760)

    def test_exclusive_sizes_limits_and_conservation(self):
        self.assertIsNone(assess(self.d,[[0,2,2,0]]))
        self.assertIsNone(assess(self.d,[[0,0,0,4]]))
        with self.assertRaises(ValueError):
            assess(self.d,[[1,1,1,2]])
        self.d['capexLimit']=0
        self.d['landfillExitLimitTDay']=3
        self.assertEqual(network(self.d)['status'],'INFEASIBLE')

    def test_provenance_numbers_and_energy(self):
        for k,v in [('co2Kg',None),('product',1.1),('capex',True),('gridKWh',float('nan')),('exportKWh',100)]:
            d=deepcopy(D);d['options'][0][k]=v
            with self.assertRaises(ValueError):
                network(d)
        del self.d['loads'][0]['km']['small']
        with self.assertRaises(ValueError):
            network(self.d)

    def test_all_feasible_and_pareto_independent(self):
        # Labelled lots, collapsed into count vectors independently of partition recursion.
        rows=set()
        for ids in itertools.product(range(4),repeat=4):
            a,b,c,d=[ids.count(i) for i in range(4)]
            if b*c==0 and b<=2 and d<=3:
                rows.add((a,b,c,d))
        actual=list(enumerate_plans(self.d))
        self.assertEqual(rows,{tuple(x['lots'][0]) for x in actual})
        def worse(x,y):
            return (x['annualNetKWh']<=y['annualNetKWh'] and x['npCost']>=y['npCost'] and
                    x['annualKgCO2e']>=y['annualKgCO2e'] and any(x[k]!=y[k] for k in ('npCost','annualNetKWh','annualKgCO2e')))
        expected=[p for p in actual if not any(worse(p,y) for y in actual)]
        front=network(self.d)['frontier']
        self.assertEqual(len(front),14)
        self.assertEqual(sorted(x['lots'] for x in expected),sorted(x['lots'] for x in front))
        self.assertEqual(front[0]['stress'][0]['deltaKgCO2e'],0)
        self.assertAlmostEqual(front[0]['stress'][0]['deltaCost'],480*(1/1.1+1/1.21))

    def test_multiple_sources_and_forbidden_transport(self):
        north=self.d['loads'][0];north['lots']=2
        south=deepcopy(north);south['id']='south';south['km']['bury']=None
        self.d['loads'].append(south)
        out=network(self.d)
        self.assertTrue(out['frontier'])
        for x in out['frontier']:
            self.assertEqual(x['lots'][1][0],0)
        south['material']='unknown'
        self.assertEqual(network(self.d)['status'],'INFEASIBLE')

    def test_strict_file_and_large_grid(self):
        with tempfile.TemporaryDirectory() as folder:
            p=Path(folder)/'bad.json'
            for text in ['{"x":1,"x":2}',json.dumps(D).replace('"lotTonnes": 1','"lotTonnes": 1e-999')]:
                p.write_text(text)
                with self.assertRaises(ValueError):
                    load(p)
        self.d['loads'][0]['lots']=1000
        with self.assertRaises(ValueError):
            network(self.d)

    def test_binding(self):
        data={'schema':'oe-run/1','digest':'a'*64,'document':{'parameters':{'daysInYear':{'value':300}}},'summary':{'dailyGenerated':8}}
        self.assertEqual(bind(D,data)['lotTonnes'],2)
        data['document']['parameters']['daysInYear']['value']=365
        with self.assertRaises(ValueError):
            bind(D,data)


class Solver(unittest.TestCase):
    def test_three_extremes(self):
        for goal,plan in [('cost',[[4,0,0,0]]),('ghg',[[0,0,4,0]]),('power',[[0,1,0,3]])]:
            self.assertEqual(optimize(D,goal)['plan']['lots'],plan)
        self.assertEqual(optimize(D,'cost',5000)['status'],'INFEASIBLE')
        self.assertEqual(optimize(D,'cost',6000)['plan']['lots'],[[0,0,4,0]])

    def test_seeded_milp_vs_complete_enumeration(self):
        rng=random.Random(3921)
        for i in range(20):
            d=deepcopy(D)
            d['capexLimit']=rng.randint(0,12500)
            d['landfillExitLimitTDay']=rng.choice([1,2,3,4])
            d['loads'][0]['lots']=rng.randrange(1,5)
            d['gridPrice']=rng.random()
            if i%2:
                d['loads'].append({'id':'south','lots':1,'material':'mixed','km':{'small':None,'large':9,'bury':40,'recover':5}})
            plans=list(enumerate_plans(d))
            for goal,metric,fn in [('power','annualNetKWh',max),('cost','npCost',min),('ghg','annualKgCO2e',min)]:
                result=optimize(d,goal)
                if plans:
                    self.assertTrue(math.isclose(result['plan'][metric],fn(x[metric] for x in plans),rel_tol=1e-10))
                else:
                    self.assertEqual(result['status'],'INFEASIBLE')


if __name__=='__main__':
    unittest.main()
