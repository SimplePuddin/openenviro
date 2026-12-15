import unittest
from copy import deepcopy
from bounds import read,HERE
from assessment import Study,ledger,reconcile
from physical import chain

def case(count=2):
    spec,site=read(HERE/'network.json'),read(HERE/'site.json')
    spec['network']['years']=count
    spec['prices'].update(renewalYear=min(2,count),purchaseIndex=[1.]*count)
    return spec,site,[dict(year=2030+i,daily=250,annual=91250,days=365) for i in range(count)]

class Evaluation(unittest.TestCase):
    def test_dcf_analytic(self):
        s,p,y=case()
        n=s['network']
        n['realDiscount']=.1
        f=n['options'][0]
        f.update(capex=1000,fixed=100)
        p['gas']['k']=0
        st=Study(s,p,y)
        a=ledger(st,['bypass'],[[[150,0,0,0],[100,0,0,0]]]*2)
        cost=100+365*(250*(23+3*.16)+(150*22+100*14)*.14)
        self.assertAlmostEqual(a['metrics']['npc'],1000+cost/1.1+(cost+150-80)/1.21)
        self.assertAlmostEqual(a['metrics']['water'],2*91250*.08)
        self.assertAlmostEqual(a['postClosureCH4kg'],0)
        self.assertEqual(a['NPV'],-a['metrics']['npc'])
        self.assertAlmostEqual(a['levelizedEURperT'],a['metrics']['npc']/(91250*(1/1.1+1/1.21)))

    def test_permutation_and_real_electricity(self):
        st=Study(*case())
        flows=[[[0,150,0,0],[100,0,0,0]]]*2
        a=ledger(st,['bypass','compact'],flows)
        b=chain(st.s,st.n,st.geo,st.years,flows,st.source)
        reconcile(st,a,b)
        self.assertEqual(a['annual'][0]['energySales'],0)
        self.assertGreater(a['annual'][1]['energySales'],0)
        self.assertGreater(a['postClosureCH4kg'],0)
        with self.assertRaises(ValueError):ledger(st,['compact','full'],flows)

    def test_missing_and_mixed_bases(self):
        for key,v in [('currency','USD'),('priceYear',2025),('basis','nominal'),('allocation','credit'),
                      ('productEURt',None),('purchaseIndex',[1.])]:
            s,p,y=case()
            s['prices'][key]=v
            with self.assertRaises(ValueError):Study(s,p,y)
        s,p,y=case()
        y[1]['days']=366
        with self.assertRaises(ValueError):Study(s,p,y)
