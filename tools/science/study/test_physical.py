import unittest
from copy import deepcopy
from bounds import HERE,read
from physical import chain,owned_example,water_model,recovery,validate_site

class Coupling(unittest.TestCase):
    def setUp(self):
        self.s=read(HERE/'site.json')

    def test_v2_actual_residue_has_no_inherited_yield(self):
        x=owned_example(self.s)
        self.assertEqual(x['methane'],'MISSING_INPUT')
        self.assertAlmostEqual(sum(x['tonnes'].values()),12756.2025)
        self.assertLess(x['targetMarginM3'],0)
        self.assertGreater(x['unassignedTonnesDay'],0)
        self.assertEqual(x['eligibility'],'BLOCKED')
        d=dict(view=x['view'],source='negative control',kind='synthetic',potential={})
        with self.assertRaises(ValueError):owned_example(self.s,d)
        d['potential']=dict(direct=40,digestate=20,**{'bottom-ash':0})
        y=owned_example(self.s,d)
        self.assertEqual(y['annualGas'][0]['generatedM3'],0)
        self.assertGreater(y['annualGas'][1]['generatedM3'],0)
        d['view']='past'
        with self.assertRaises(ValueError):owned_example(self.s,d)

    def test_inflow_ownership_and_analytical_reject(self):
        f=dict(id='sort',product=.25,capacity=310,process='mechanical',other=0,site='Y')
        def go(flow):
            return chain(self.s,dict(days=365,years=1,options=[f],loads=[dict(id='north',km={'sort':12})]),
                {'disposal':{'Y':15}},[{'year':2030,'daily':100}],[[[flow]]],'test')
        row=go(100)['annual'][0]
        self.assertAlmostEqual(row['wetT'],27375)
        self.assertAlmostEqual(row['waterT'],36500*(.20*.2+.35*.6+.20*.05))
        self.assertAlmostEqual(row['elementsT']['C'],36500*(.20*.8*.43+.35*.4*.45))
        with self.assertRaises(ValueError):go(200)
        f['process']='pyrolysis'
        with self.assertRaises(ValueError):go(100)

    def test_bucket_and_load(self):
        w=dict(self.s['water'],depthM=1,rainMm=1000,runoff=.2,etMm=200,storageMm=100,drainage=.5,
               collection=.8,chlorideMgL=250)
        _,balance,loads=water_model(w,[1000,1000],2030)
        self.assertAlmostEqual(balance['rows'][0]['collected_m3'],440)
        self.assertAlmostEqual(balance['rows'][1]['collected_m3'],480)
        self.assertAlmostEqual(loads['totals']['pollutants'][0]['load_kg'],230)
        self.assertAlmostEqual(balance['totals']['final_storage_m3'],50)

    def test_no_unbounded_chemistry_or_implicit_capacity(self):
        for k in ['densityKgM3','afterYears','energy']:
            v=deepcopy(self.s)
            del v['gas'][k]
            with self.assertRaises(ValueError):validate_site(v)
        self.s['materials'][2]['L0']=10
        with self.assertRaises(ValueError):validate_site(self.s)
        self.assertAlmostEqual(recovery(self.s['gas'],0)['emittedKg'],0)
        q=recovery(self.s['gas'],1000)
        self.assertAlmostEqual(q['netKWh'],1000*.68*.74*.88*35.9/3.6*.34*.92)
