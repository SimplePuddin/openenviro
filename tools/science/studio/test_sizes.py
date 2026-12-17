"""Discrete sizes, accounting and issuance regressions against the teaching study."""
import base64
from copy import deepcopy
from http.client import HTTPConnection
import json
import threading
import unittest
from unittest.mock import patch
from workspace import server, encode, MAX_SIZINGS, MAX_SIZINGS_PER_RUN
from bounds import sha
from example import fixture
import test_planner
import portfolio_sizes as sizes


class SizeTests(unittest.TestCase):
    # Share fixture construction, never inherit or rediscover the V1 test methods.
    setUpClass = classmethod(test_planner.PlannerTests.setUpClass.__func__)

    def query(self, techs=('compost',)):
        base = test_planner.PlannerTests.query(self, techs, 10)
        base['acknowledged'] = False
        for v in base['investment'].values():
            v['earliestYear'] = v['latestYear'] = self.end
        option = dict(capacityTDay=15, capitalEUR=60000, capitalKgCO2e=30000,
                      fixedEURYear=6000, variableEURt=9, otherKgCO2eT=6,
                      lifeYears=7, replacementEUR=15000, replacementKgCO2e=2000,
                      source='Synthetic illustration')
        return dict(technology='portfolio-sizes', planner=base,
                    options={'compost':option}, acknowledged=True)

    def calc(self, q):
        return sizes.evaluate(self.parent, self.binding, q)['result']

    def test_independent_sizing_and_discount_delta(self):
        q = self.query()
        before = encode([q,self.parent])
        r = self.calc(q)
        self.assertEqual(before, encode([q,self.parent]))
        self.assertEqual((r['status'], r['selectedIndex']), ('OPTIMAL_DECLARED_SIZES',1))
        self.assertAlmostEqual(r['plan']['metrics']['grossCost'], 60000/1.04**24+(6000+3650*9)/1.04**25)
        self.assertAlmostEqual(r['differenceFromBase']['grossCost'], -40000/1.04**24+(1000-3650)/1.04**25)
        self.assertEqual(r['differenceFromBase']['climate'], 10000+3650)
        self.assertEqual(r['plan']['annual'][-1]['flowsT'], {'compost':3650})

    def test_objective_switch_and_hard_ceiling(self):
        q = self.query()
        q['planner']['objective'] = 'climate'
        self.assertEqual(self.calc(q)['selectedIndex'], 0)
        q['planner']['limits']['grossCost'] = 42000
        r = self.calc(q)
        self.assertEqual(r['selectedIndex'], 1)
        self.assertIsNone(r['differenceFromBase'])
        self.assertIsNone(r['cases'][0]['metrics'])

    def test_cross_product_requires_both_larger_sizes(self):
        q = self.query(('compost','ad'))
        q['options']['ad'] = deepcopy(q['options']['compost'])
        q['planner']['limits']['processed'] = 30*365
        r = self.calc(q)
        self.assertEqual([c['alternatives'] for c in r['cases']], [[],['ad'],['compost'],['ad','compost']])
        self.assertEqual([c['status'] for c in r['cases']], ['INFEASIBLE']*3+['OPTIMAL_DECLARED_MODEL'])
        self.assertEqual(r['plan']['annual'][-1]['flowsT'], {'ad':5475,'compost':5475})
        self.assertAlmostEqual(r['plan']['annual'][-1]['outletsT']['compost.product'], 5475*.4*.7/.6)

    def test_never_stacks_capacities_or_skips_shared_receivers(self):
        q = self.query()
        for demand, receiver in [(16*365,1000),(12*365,1)]:
            q['planner']['limits']['processed'] = demand
            q['planner']['template']['capacities']['solidTreatment'] = receiver
            r = self.calc(q)
            self.assertEqual(r['status'], 'INFEASIBLE')
            for key in ('selectedIndex','plan','differenceFromBase'):
                self.assertIsNone(r[key])

    def test_lifetime_replacement_is_substituted_once(self):
        q = self.query()
        inv = q['planner']['investment']['compost']
        inv['earliestYear'] = inv['latestYear'] = self.start
        q['planner']['limits']['processed'] = 15*365*25
        p = self.calc(q)['plan']
        self.assertEqual([i for i,a in enumerate(p['annual']) if a['replacementEUR']], [7,14,21])
        self.assertAlmostEqual(p['metrics']['grossCost'], 60000+sum(15000/1.04**j for j in (7,14,21))+
                               sum((6000+9*5475)/1.04**j for j in range(1,26)), places=5)
        self.assertEqual(p['metrics']['climate'], 30000+3*2000+25*5475*6)

    def test_no_build_tie_prefers_base(self):
        q = self.query()
        q['planner']['limits'] = {}
        r = self.calc(q)
        self.assertEqual(r['selectedIndex'], 0)
        self.assertEqual(r['plan']['commissioned'], {'compost':None})
        self.assertEqual(r['plan']['metrics']['grossCost'], 0)

    def test_one_nonoptimal_case_withholds_selection(self):
        q = self.query()
        fixed = sizes.planner.evaluate(self.parent,self.binding,sizes.variants(q)[0][1])
        timeout = dict(result=dict(status='NONOPTIMAL',plan=None,solverStatus=1,relativeGap=None))
        with patch.object(sizes.planner,'evaluate',side_effect=[fixed,timeout]):
            r = self.calc(q)
        self.assertEqual(r['status'],'INCOMPLETE')
        self.assertIsNone(r['plan'])
        self.assertIsNone(r['selectedIndex'])
        self.assertIsNone(r['differenceFromBase'])

    def test_validate_every_option_before_solving(self):
        with patch.object(sizes.planner, 'evaluate') as solve:
            for key,value in [('source',' '),('source','password=example'),('capacityTDay',10),
                              ('capacityTDay',0),('variableEURt',None),('capitalEUR',True),
                              ('capitalKgCO2e',float('inf')),('otherKgCO2eT',-1),
                              ('lifeYears',1.5),('replacementEUR',-1),('inboundKm',8)]:
                q = self.query()
                q['options']['compost'][key] = value
                with self.assertRaises(ValueError, msg=key):
                    self.calc(q)
            solve.assert_not_called()

    def test_option_scope_and_fresh_consent(self):
        for edit in ['empty','foreign','three','missing','consent','old']:
            q = self.query(('compost','ad','wte'))
            if edit=='empty': q['options'] = {}
            if edit=='foreign': q['options']['unknown'] = q['options'].pop('compost')
            if edit=='three': q['options'] = dict.fromkeys(q['planner']['routes'], q['options']['compost'])
            if edit=='missing': del q['options']['compost']['replacementKgCO2e']
            if edit=='consent': q['acknowledged'] = 1
            if edit=='old': q['planner']['acknowledged'] = True
            with self.assertRaises(ValueError, msg=edit):
                self.calc(q)

    def test_tamper_and_stale_references_before_lookup(self):
        q = self.query()
        record = sizes.evaluate(self.parent, self.binding, q)
        record['result']['plan']['metrics']['grossCost'] = -1
        with self.assertRaisesRegex(ValueError, 'checksum'):
            sizes.restore(encode(record), self.parent, self.binding)
        def signed():
            record['sha256'] = sha({k:v for k,v in record.items() if k!='sha256'})
            return encode(record)
        self.assertEqual(sizes.restore(signed(),self.parent,self.binding), {**q,'acknowledged':False})
        for parent in ({**self.parent,'plans':[]},{**self.parent,'plans':[],'binding':'x'}):
            with self.assertRaisesRegex(ValueError, 'different study, plan or algorithm'):
                sizes.restore(signed(),parent,self.binding)
        record['source']['codeSha256'] = 'f'*64
        with self.assertRaisesRegex(ValueError, 'different study, plan or algorithm'):
            sizes.restore(signed(),self.parent,self.binding)

    def test_independent_record_quotas(self):
        q = self.query()
        with patch.object(self.w,'total_sizings',MAX_SIZINGS):
            with self.assertRaisesRegex(ValueError,'Size comparison limit'):
                self.w.process(self.session,self.key,q)
        with patch.object(self.w,'sizings',{self.key:dict.fromkeys(range(MAX_SIZINGS_PER_RUN))}):
            with self.assertRaisesRegex(ValueError,'Size comparison limit'):
                self.w.process(self.session,self.key,q)

    def test_http_download_settings_replay_and_changed_study(self):
        q = self.query()
        counts = (self.w.total_planners,self.w.total_accountings,self.w.total_processes)
        _,review,_ = fixture()
        new = self.w.calculate(self.session,{**json.loads(review),'sortProcessEURt':12,'acknowledged':True})['id']
        with server(self.tmp.name) as s:
            s.workspace = self.w
            t = threading.Thread(target=s.serve_forever, daemon=True)
            t.start()
            headers = {'Host':s.host,'Origin':'http://'+s.host,'X-OpenEnviro-Session':s.token,'Content-Type':'application/json'}
            def post(path, **data):
                c = HTTPConnection('127.0.0.1',s.server_port,timeout=60)
                try:
                    c.request('POST','/api/'+path,body=encode(dict({'session':self.session,'id':self.key},**data)),headers=headers)
                    res = c.getresponse()
                    return res.status,res.read()
                finally:
                    c.close()
            try:
                code,raw = post('process',query=q)
                self.assertEqual(code,200,raw)
                issued = json.loads(raw)
                code,raw = post('process-download',process=issued['id'])
                self.assertEqual(code,200)
                self.assertEqual(raw,encode(issued['record']))
                self.assertEqual(post('process-download',id=new,process=issued['id'])[0],400)
                record = base64.b64encode(raw).decode()
                code,data = post('process-restore',record=record)
                self.assertEqual(code,200,data)
                restored = json.loads(data)
                self.assertEqual(restored,{**q,'acknowledged':False})
                self.assertEqual(post('process',query=restored)[0],400)
                code,fresh = post('process',query={**restored,'acknowledged':True})
                self.assertEqual(code,200,fresh)
                self.assertEqual(json.loads(fresh)['record']['result'],issued['record']['result'])
                code,error = post('process-restore',id=new,record=record)
                self.assertEqual(code,400)
                self.assertIn(b'different study, plan or algorithm',error)
            finally:
                s.shutdown()
                t.join()
        self.assertEqual(counts,(self.w.total_planners,self.w.total_accountings,self.w.total_processes))
