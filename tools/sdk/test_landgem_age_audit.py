"""Independent regression checks for the age-grid audit, without external downloads."""
import copy
import importlib.util
import math
from pathlib import Path
import unittest

path=Path(__file__).resolve().parents[1]/'science'/'landgem_age_audit.py'
spec=importlib.util.spec_from_file_location('landgem_age_audit',path)
a=importlib.util.module_from_spec(spec);spec.loader.exec_module(a)

# Fixed observed source-engine values from the published reference audit (not derived by the code under test).
def reference_fixture():
    values=[(25727244.12295,25856202.47),(1654057.52264,1662348.52),(27381301.64559,27518550.99)]
    # Alternative values below retain the full precision independently computed by direct double sum.
    rows=[]
    for (id,start,end,published,rounding),(current,_) in zip(a.CASES,values):
        left=math.fsum(.05*170*(100000 if y<=2000 else 200000)/10*math.exp(-.05*(2021-y-1+j/10)) for y in range(start,end+1) for j in range(10))
        rows.append(dict(id=id,start=start,end=end,published=published,rounding=rounding,typescript=current,python=current,alternative_age_diagnostic=left,published_rounding_match=False,diagnostic_rounding_match=True))
    return dict(status='OPEN_REFERENCE_DISCREPANCY',workbook_execution='NOT_PERFORMED',parameters=dict(k=.05,L0=170,year=2021),rows=rows)

class AgeAudit(unittest.TestCase):
    def test_single_cohort_closed_form(self):
        v=a.compare_grid([(2020,200000)],2021,.05,170)
        self.assertAlmostEqual(v['continuous'],200000*170*(-math.expm1(-.05)),places=7)
        self.assertAlmostEqual(v['left']/v['right'],math.exp(.005),places=13)
        self.assertLess(v['right'],v['continuous']);self.assertLess(v['continuous'],v['left'])
    def test_zero_k_and_l0(self):
        for k,l0 in [(0,170),(.05,0)]:
            v=a.compare_grid([(2020,200000)],2021,k,l0)
            self.assertEqual([v[x] for x in ('right','left','continuous')],[0,0,0])
    def test_no_same_or_future_year(self):
        self.assertEqual(a.compare_grid([(2020,10),(2021,100000),(2022,100000)],2021,.05,170),a.compare_grid([(2020,10)],2021,.05,170))
    def test_multiple_rates(self):
        waste=[(2000,10),(2001,100),(2008,30)]
        for k in (.00001,.02,.05,.1,.7,2):
            v=a.compare_grid(waste,2010,k,170)
            self.assertAlmostEqual(v['left']/v['right'],math.exp(k/10),places=12)
    def test_linear_mass(self):
        x=a.compare_grid([(2020,10)],2021,.05,170);y=a.compare_grid([(2020,20)],2021,.05,170)
        for name in ('right','left','continuous'):self.assertAlmostEqual(2*x[name],y[name],places=11)
    def test_rejections(self):
        for waste,k,l0 in [([(2020,-1)],.05,170),([(2020,1),(2020,2)],.05,170),([(2020,1)],-1,170),([(2020,1)],float('nan'),170),([(2020,1)],.05,-170),([(2020,float('inf'))],.05,170)]:
            with self.subTest(waste=waste,k=k,l0=l0),self.assertRaises(ValueError):a.compare_grid(waste,2021,k,l0)
    def test_all_published_intervals(self):
        r=a.analyze(reference_fixture());self.assertEqual(r['scientific_reference_status'],'OPEN_REFERENCE_DISCREPANCY')
        self.assertTrue(all(x['left_rounding_match'] and not x['right_rounding_match'] for x in r['rows']))
        self.assertEqual(r['workbook_execution'],'NOT_PERFORMED');self.assertEqual(r['solver_change'],'NONE')
    def test_tampered_reference(self):
        for key,val in [('typescript',0),('python',0),('published',1),('rounding',1000000),('alternative_age_diagnostic',0),('published_rounding_match',True),('start',1939)]:
            x=copy.deepcopy(reference_fixture());x['rows'][0][key]=val
            with self.subTest(key=key),self.assertRaises(ValueError):a.analyze(x)
    def test_reference_status_or_order_change(self):
        x=reference_fixture();x['status']='PASS'
        with self.assertRaises(ValueError):a.analyze(x)
        x=reference_fixture();x['rows'].reverse()
        with self.assertRaises(ValueError):a.analyze(x)

if __name__=='__main__':unittest.main()
