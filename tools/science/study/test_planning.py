"""Tiny independent oracle and stress cases. All price/quantity inputs are artificial."""
import unittest
import itertools
from copy import deepcopy
from bounds import HERE,read
from planning import solve,sweep,outcome,compact
from assessment import Study,METRICS
from test_assessment import case


def tiny():
    # Two service years. Each continuous dispatch polytope is an interval with
    # integer endpoints. Complete unit enumeration includes every LP vertex here.
    spec,s,y=case()
    p=spec['prices']
    n=spec['network']
    n.update(days=1,realDiscount=0,gridPrice=0,freightPrice=0,capexLimit=5)
    p.update(productEURt=0,sellEURkWh=0,storedEURt=0,renewalFraction=0,salvageFraction=0)
    n['options']=n['options'][:2]
    a,b=n['options']
    a.update(fixed=0,capacity=5,variable=5,capex=0)
    b.update(fixed=1,capacity=3,capex=5,variable=1,product=.25)
    l=n['loads'][0]
    l['km']={'bypass':22,'compact':8}
    n['loads']=[l]
    for group,key in [('sites','B'),('disposal','B'),('sources','south')]:spec['geo'][group].pop(key)
    for r,v in zip(y,(4,5)):r.update(days=1,daily=v,annual=v)
    return spec,s,y


def oracle():
    rows=[]
    for direct,sort in itertools.product((0,1),repeat=2):
        for x,y in itertools.product(range(5),range(6)):
            if x>3*sort or y>3*sort or max(4-x,5-y)>5*direct:continue
            rows.append((5*sort+2*sort+x+y+5*(9-x-y),x,y))
    return sorted(rows)


def scale_case():
    s,site,y=case(25)
    n,g=s['network'],s['geo']
    opts=deepcopy(n['options'])
    g['sites']={};g['disposal']={};g['sources']={}
    n['options']=[];n['loads']=[]
    for j in range(12):
        site_id='L' if not j else 'R'+str((j+1)//2)
        f={**opts[0 if not j else 1+j%3],'id':'tech'+str(j),'site':site_id,'capacity':85+j}
        n['options'].append(f)
        g['sites'][site_id]=[30.1,40.01]
        g['disposal'][site_id]=0 if not j else 12
    for i in range(16):
        g['sources']['zone'+str(i)]=[30,40]
        n['loads'].append(dict(id='zone'+str(i),material='mixed',lots=i+1,
              km={f['id']:12+(7*i+3*j)%33 for j,f in enumerate(n['options'])}))
    for i,r in enumerate(y):r.update(daily=260+2*i,annual=365*(260+2*i))
    n['capexLimit']=44000000
    return Study(s,site,y)


class Programs(unittest.TestCase):
    def test_exhaustive(self):
        st=Study(*tiny())
        r=solve(st)
        self.assertEqual(r['status'],'OPTIMAL')
        cost,x,y=oracle()[0]
        self.assertEqual((cost,x,y),(28,3,3))
        self.assertAlmostEqual(r['plan']['audit']['metrics']['npc'],cost)
        self.assertEqual([a[0][1] for a in r['plan']['flows']],[x,y])

    def test_capacity_conflicts_and_outage(self):
        for key in ('capacity','budget','exclusive'):
            s,p,y=tiny()
            n=s['network']
            if key=='capacity':n['options'][0]['capacity']=1
            elif key=='budget':
                n['capexLimit']=4
                s['prices']['minProduct']=.1
            else:
                n['options'][1]['site']='L'
                n['loads'][0]['km']['compact']=22
                s['prices']['minProduct']=.1
                for g in ('sites','disposal'):s['geo'][g].pop('A')
            self.assertEqual(solve(Study(s,p,y))['status'],'INFEASIBLE',key)
        st=Study(*tiny())
        self.assertEqual(solve(st,built=['compact'])['status'],'INFEASIBLE')
        self.assertEqual(solve(st,outages={(1,'bypass'):0})['status'],'INFEASIBLE')
        self.assertEqual(solve(st,epsilon={'product':2})['status'],'INFEASIBLE')

    def test_all_goals(self):
        for key in METRICS:self.assertEqual(solve(Study(*tiny()),key)['status'],'OPTIMAL')
        with self.assertRaises(ValueError):solve(Study(*tiny()),'magic')
        with self.assertRaises(ValueError):solve(Study(*tiny()),epsilon={'water':float('nan')})
        s,p,y=tiny()
        s['network']['options'][0]['variable']=None
        with self.assertRaises(ValueError):Study(s,p,y)

    def test_status(self):
        self.assertEqual(outcome(1,True,'Time limit reached'),'TIME_LIMIT')
        self.assertEqual(outcome(1,False,'Time limit reached'),'TIME_LIMIT')
        self.assertEqual(outcome(1,True,'node bound'),'FEASIBLE')
        self.assertEqual(outcome(1,False,'node bound'),'LIMIT_NO_SOLUTION')
        self.assertEqual(outcome(2,False,''),'INFEASIBLE')
        self.assertEqual(outcome(3,False,''),'UNBOUNDED')
        self.assertEqual(outcome(4,True,''),'ERROR')
        self.assertEqual(outcome(0,False,''),'ERROR')

    def test_front(self):
        s,p,y=case(4)
        path=sweep(Study(s,p,y),'npc','product',3)
        self.assertEqual(path['status'],'SAMPLED')
        self.assertGreaterEqual(len(path['frontier']),2)
