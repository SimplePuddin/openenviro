"""Independent finance examples, integrity and local HTTP integration."""
import base64
from copy import deepcopy
from http.client import HTTPConnection
import json
import math
import threading
import unittest
from unittest.mock import patch

from workspace import server, encode
from bounds import sha
import portfolio_finance as f
import test_sizes
import test_planner


def offer(**changes):
    return dict(dict(buyer='Illustrative buyer', quality='Illustrative grade', source='Teaching quote',
                     price=20, annualLimit=60, qualified=1, internal=0, deliveryEUR=0,
                     bufferShare=0, bufferEUR=0, growth=0), **changes)


ONE = {'price':1, 'yield':1, 'demand':1}


class FinanceTests(unittest.TestCase):
    setUpClass = classmethod(test_planner.PlannerTests.setUpClass.__func__)

    def query(self, techs=('compost',), compare=False):
        if compare:
            d = test_sizes.SizeTests.query(self,techs)
            fixed = d['planner']
        else:
            d = fixed = test_planner.PlannerTests.query(self,techs,10)
            for v in fixed['investment'].values():
                v['earliestYear'] = v['latestYear'] = self.end
        d['acknowledged'] = False
        return dict(technology='portfolio-finance',design=d,source='Synthetic numbers',
                    kind='SYNTHETIC',priceYear=self.binding['priceYear'],currency='EUR',fxEUR=1,
                    fxSource='Same price year',inflation=.02,gateEURt=0,
                    life={k:dict(lastYear=self.end,maintenanceEUR=0,closureEUR=0,salvageEUR=0)
                          for k in techs}, markets=dict.fromkeys(f.products(fixed)),
                    stress=dict(ONE, price=.5),acknowledged=True)

    def calc(self,q):
        return f.evaluate(self.parent,self.binding,q)['result']

    def test_capped_100_t_product_and_40_t_management(self):
        p = f.market(100,'compost.product',offer(),ONE,0,1,5)
        self.assertEqual((p['sold'],p['unsold'],p['revenueEUR'],p['unsoldEUR']),(60,40,1200,200))
        self.assertEqual(p['revenueEUR']-p['unsoldEUR'],1000)
        self.assertEqual(-500+p['avoidedEUR']+p['revenueEUR'],1000)

    def test_internal_quality_buffer_freight_and_fx(self):
        m = offer(internal=.2,qualified=.5,growth=.10,deliveryEUR=3,bufferShare=.25,bufferEUR=2)
        r = f.market(100,'compost.product',m,ONE,1,.5,5)
        self.assertEqual((r['sold'],r['unsold'],r['internal'],r['buffered']),(40,40,20,10))
        self.assertAlmostEqual(r['revenueEUR'],440)
        self.assertEqual((r['deliveryEUR'],r['bufferEUR'],r['avoidedEUR']),(120,20,300))
        self.assertEqual(f.market(100,'compost.product',m,dict(ONE,demand=.1),0,1,5)['sold'],6)
        self.assertEqual(f.market(100,'compost.product',m,dict(ONE,**{'yield':.5}),0,1,5)['sold'],20)

    def test_irr_normal_negative_zero_and_ambiguous(self):
        for values,r in [([-100,110],.1),([-100,90],-.1),([-100,50,50],0),([0,-100,0,121],.1)]:
            self.assertAlmostEqual(f.returns(values)[0],r)
        for values,reason in [([-100,230,-132],'NONCONVENTIONAL'),([-100,-10],'NO_ROOT'),
                              ([0,0,0],'ALL_ZERO')]:
            self.assertEqual(f.returns(values),(None,reason))

    def test_payback_requires_sustained_recovery(self):
        self.assertEqual(f.payback([-100,50,60,-25,50]),4)
        self.assertIsNone(f.payback([-100,120,-21]))
        self.assertIsNone(f.payback([0,100]))

    def test_discount_zero_and_gate_break_even(self):
        vals = [dict(investmentEUR=100, endCashEUR=75, inletT=10, expensePV=125,
                     salesEUR=50,pvEUR=-25),dict(investmentEUR=0,endCashEUR=75,inletT=10,
                     expensePV=25,salesEUR=50,pvEUR=75)]
        m = f.metrics(vals,0,5)
        self.assertEqual((m['npvEUR'],m['grossEURt'],m['breakEvenEURt'],m['netEURt']),(50,7.5,2.5,-2.5))
        self.assertEqual(m['discountedPaybackYears'],2)
        for a in vals:
            a.update(inletT=0,endCashEUR=25,pvEUR=a['pvEUR']-50)
        self.assertIsNone(f.metrics(vals,0,0)['breakEvenEURt'])

    def test_closed_market_exact_gross_bridge_and_no_mutation(self):
        q = self.query(compare=True)
        before = encode([self.parent,q])
        r = self.calc(q)
        self.assertEqual(before,encode([self.parent,q]))
        self.assertEqual(r['ranking']['base'],[1,0])
        for c in r['cases']:
            m = c['scenarios']['base']['metrics']
            self.assertAlmostEqual(m['npvEUR'],-c['grossPV'])
            self.assertEqual(m['salesPV'],0)
        self.assertEqual(r['cases'][0]['scenarios']['base']['metrics']['timedEUR'][-2:],[-100000,-41500])

    def test_cash_schedule_nominal_pv_and_disposal_offset(self):
        q = self.query()
        q['design']['destinations']['solidTreatment'].update(feeEURt=5,loadedKm=10)
        q['markets']['compost.product'] = offer(deliveryEUR=1)
        q['life']['compost'].update(maintenanceEUR=500,closureEUR=2000,salvageEUR=300)
        r = self.calc(q)
        a = r['cases'][0]['scenarios']['base']['annual'][-1]
        fee = 5+10*self.parent['files']['network.json']['network']['freightPrice']
        end = 1200-60-41500-500-2000+300-fee*(3650*.4*.7/.6-60)
        self.assertAlmostEqual(a['endCashEUR'],end)
        self.assertAlmostEqual(a['pvEUR'],-100000/1.04**24+end/1.04**25)
        self.assertAlmostEqual(a['nominalEndCashEUR'],end*1.02**25)
        self.assertAlmostEqual(r['nominalRate'],.0608)
        self.assertAlmostEqual(a['displacedEUR'],60*fee)

    def test_replacement_and_early_retirement(self):
        q = self.query()
        q['design']['investment']['compost'].update(earliestYear=self.start,latestYear=self.start)
        q['design']['limits']={'processed':3650*25}
        a = self.calc(q)['cases'][0]['scenarios']['base']['annual']
        self.assertEqual([i for i,row in enumerate(a) if row['replacementEUR']],[10,20])
        q['life']['compost']['lastYear'] = self.end-1
        r = self.calc(q)
        self.assertEqual(r['cases'][0]['status'],'RETIREMENT_CONFLICT')
        self.assertEqual(r['ranking']['base'],[])

    def test_unused_facility_has_no_terminal_value(self):
        q = self.query()
        q['design']['limits']={}
        q['life']['compost'].update(salvageEUR=1e6,maintenanceEUR=100)
        r = self.calc(q)
        self.assertEqual(r['cases'][0]['scenarios']['base']['metrics']['npvEUR'],0)

    def test_energy_combines_net_ad_and_wte_with_one_offtake(self):
        q = self.query(('ad','wte'))
        q['design']['limits']['processed']=7300
        q['markets']['electricity']=offer(price=.1,annualLimit=5)
        r = self.calc(q)
        a=r['cases'][0]['scenarios']['base']['annual'][-1]
        total = heat = 0
        for route in q['design']['template']['routes']:
            k=route['technology']
            row=f.port.ENGINES[k].evaluate(self.parent,self.binding,route)['result']['annual'][-1]
            total += max(0,row['netElectricKWh'])
            heat += max(0,row['netHeatKWh' if k=='ad' else 'usefulHeatKWh'])
        self.assertAlmostEqual(a['products']['electricity']['output'],total)
        self.assertAlmostEqual(a['products']['heat']['output'],heat)
        self.assertEqual(a['salesEUR'],.5)

    def test_no_chemical_power_or_unclaimed_upstream_sale(self):
        q = self.query(('pyrolysis','gasification'))
        self.assertEqual(set(q['markets']),{'pyrolysis.char','pyrolysis.organicCondensate','gasification.rawGas'})
        for k in ('electricity','heat','carbon','upstream','gasification.tar'):
            with self.assertRaises(ValueError):
                self.calc({**q,'markets':{**q['markets'],k:offer()}})

    def test_invalid_market_and_life_refused_before_solver(self):
        with patch.object(f.planner,'evaluate') as solve:
            for k,v in [('price',None),('annualLimit',True),('price',-1),('qualified',1.01),
                        ('source',' '),('buyer',''),('quality','password=invalid'),('internal',-1),
                        ('growth',float('inf')),('deliveryEUR',float('nan')),('bufferShare',2)]:
                q = self.query()
                q['markets']['compost.product']=offer(**{k:v})
                with self.assertRaises(ValueError,msg=k):
                    self.calc(q)
            for k,v in [('fxEUR',1.5),('fxSource',''),('inflation',1),('currency','eur'),
                        ('source',''),('gateEURt',-1),('priceYear',1999),('acknowledged',1),
                        ('life',{}),('markets',{}),('stress',dict(ONE,demand=-1))]:
                with self.assertRaises(ValueError,msg=k):
                    self.calc({**self.query(),k:v})
            q=self.query(('ad',))
            q['markets']['heat']=offer(bufferShare=.1)
            with self.assertRaises(ValueError):
                self.calc(q)
            solve.assert_not_called()

    def test_incomplete_or_infeasible_is_not_ranked(self):
        q = self.query(compare=True)
        q['design']['planner']['limits']['processed']=1e7
        r=self.calc(q)
        self.assertEqual(r['status'],'NO_ELIGIBLE_CASE')
        with patch.object(f.planner,'evaluate',return_value={'result':{'status':'NONOPTIMAL','plan':None}}):
            r=self.calc(q)
            self.assertEqual(r['status'],'INCOMPLETE')
            self.assertEqual(r['ranking']['base'],[])

    def test_source_checksum_stale_and_exported_totals_untrusted(self):
        q = self.query()
        rec = f.evaluate(self.parent,self.binding,q)
        rec['result']['ranking']['base']=[99]
        def signed():
            rec['sha256']=sha({k:v for k,v in rec.items() if k!='sha256'})
            return encode(rec)
        with self.assertRaisesRegex(ValueError,'checksum'):
            f.restore(encode(rec),self.parent,self.binding)
        self.assertEqual(f.restore(signed(),self.parent,self.binding),{**q,'acknowledged':False})
        for parent in [{**self.parent,'plans':[]},{**self.parent,'binding':'other'}]:
            with self.assertRaisesRegex(ValueError,'different study'):
                f.restore(signed(),parent,self.binding)
        rec['source']['codeSha256']='x'
        with self.assertRaisesRegex(ValueError,'different study'):
            f.restore(signed(),self.parent,self.binding)

    def test_separate_finance_quotas(self):
        with patch.object(self.w,'total_finances',f.MAX_FINANCES):
            with self.assertRaisesRegex(ValueError,'Finance limit'):
                self.w.process(self.session,self.key,self.query())
        with patch.object(self.w,'finances',{self.key:dict.fromkeys(range(f.PER_RUN))}):
            with self.assertRaisesRegex(ValueError,'Finance limit'):
                self.w.process(self.session,self.key,self.query())

    def test_local_http_download_and_fresh_consent(self):
        q=self.query()
        with server(self.tmp.name) as s:
            s.workspace=self.w
            t=threading.Thread(target=s.serve_forever,daemon=True)
            t.start()
            def post(path,code=200,**kw):
                conn=HTTPConnection('127.0.0.1',s.server_port,timeout=60)
                try:
                    conn.request('POST','/api/'+path,body=encode(dict(session=self.session,id=self.key,**kw)),
                                 headers={'Origin':'http://'+s.host,'X-OpenEnviro-Session':s.token,'Content-Type':'application/json'})
                    r=conn.getresponse()
                    raw=r.read()
                    self.assertEqual(r.status,code,raw[:240])
                    return raw
                finally:
                    conn.close()
            try:
                first=json.loads(post('process',query=q))
                raw=post('process-download',process=first['id'])
                self.assertEqual(json.loads(raw),first['record'])
                restored=json.loads(post('process-restore',record=base64.b64encode(raw).decode()))
                self.assertEqual(restored,{**q,'acknowledged':False})
                post('process',400,query=restored)
                replay=json.loads(post('process',query={**restored,'acknowledged':True}))
                self.assertEqual(replay['record'],first['record'])
                post('process-download',400,process='missing')
            finally:
                s.shutdown()
                t.join()


    def test_phased_upgrade_replaces_capital_and_restarts_renewals(self):
        q=self.query(compare=True)
        fixed=q['design']['planner']
        fixed['investment']['compost'].update(earliestYear=self.start,latestYear=self.start)
        fixed['limits']['processed']=3650
        q['life']['compost']['expansion']=dict(year=self.start+11,capitalEUR=70000)
        result=self.calc(q)
        c=result['cases'][1]
        self.assertEqual(c['status'],'EVALUATED')
        annual=c['scenarios']['base']['annual']
        self.assertEqual(sum(a['capitalEUR'] for a in annual),100000)
        self.assertEqual(sum(a['expansionEUR'] for a in annual),70000)
        self.assertEqual(annual[11]['expansionEUR'],70000)
        self.assertEqual([(i,a['replacementEUR']) for i,a in enumerate(annual) if a['replacementEUR']],
                         [(10,50000),(18,15000)])
        self.assertEqual(annual[10]['fixedEUR'],5000)
        self.assertEqual(annual[11]['fixedEUR'],6000)
        self.assertEqual(sum(a['expansionEUR'] for a in result['cases'][0]['scenarios']['base']['annual']),0)
        self.assertAlmostEqual(c['scenarios']['base']['metrics']['costPV'],
            100000+50000/1.04**10+70000/1.04**11+15000/1.04**18+
            sum((5000 if t<=11 else 6000)/1.04**t for t in range(1,26))+3650*9/1.04**25)

    def test_late_expansion_never_licenses_early_throughput(self):
        q=self.query(compare=True)
        fixed=q['design']['planner']
        fixed['investment']['compost'].update(earliestYear=self.start,latestYear=self.start)
        fixed['limits']['processed']=5475*25
        q['life']['compost']['expansion']=dict(year=self.start+1,capitalEUR=20000)
        result=self.calc(q)
        self.assertEqual(result['cases'][1]['status'],'EXPANSION_CONFLICT')
        self.assertEqual(result['ranking']['base'],[])
        fixed['limits']['climate']=100000000
        with self.assertRaisesRegex(ValueError,'Phased finance'):
            self.calc(q)
