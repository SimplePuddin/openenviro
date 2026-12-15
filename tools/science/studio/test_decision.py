"""Independent fixture oracles plus real constrained solve and replay boundaries."""
import copy
import json
from math import fsum
from tempfile import TemporaryDirectory
import unittest
from workspace import Workspace,MAX_DECISIONS,MAX_DECISIONS_PER_RUN
from decision import query,evaluate,restore,source,encode,sha
from example import fixture


def request(objective='water',limits=None,ack=True):
    return dict(objective=objective,limits={'product':500000,'npc':30000000} if limits is None else limits,acknowledged=ack)


class DecisionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=TemporaryDirectory();cls.addClassCleanup(cls.tmp.cleanup)
        cls.raw,review,cls.capture=fixture();cls.review=json.loads(review)
        cls.w=Workspace(cls.tmp.name);cls.opened=cls.w.opened(cls.raw,cls.capture['archive'],cls.review);cls.session=cls.opened['session']
        cls.base_run=cls.w.calculate(cls.session,cls.review);cls.key=cls.base_run['id'];cls.parent,cls.binding,cls.files=cls.w.decision_parent(cls.session,cls.key)
        cls.record=evaluate(cls.parent,cls.binding,cls.files,request())

    def test_independent_constrained_water_and_material_oracle(self):
        p=self.record['result']['plan'];self.assertEqual(self.record['result']['status'],'OPTIMAL');m=p['metrics']
        self.assertEqual(p['built'],['direct','mrf']);total=fsum(91250*1.01**i for i in range(25));product=500000
        self.assertAlmostEqual(m['product'],product,places=4);self.assertAlmostEqual(m['stored'],total-product,places=4)
        # 0.08 m3/t sorting intake and 0.08 m3/t storage; 35% wet fibre yield.
        self.assertAlmostEqual(m['water'],.08*(product/.35+total-product),places=4)
        self.assertLessEqual(m['npc'],30000000);self.assertAlmostEqual(m['npc'],m['capex']+fsum(a['discountedCost'] for a in p['annual']),places=4)
        self.assertAlmostEqual(p['physical']['residueDryT'],.69*total-.8*product,places=4)
        self.assertAlmostEqual(p['physical']['residueWaterT'],.31*total-.2*product,places=4)
        self.assertAlmostEqual(p['physical']['biodegradableDryT'],.361*total-.544*product,places=4)
        for i,a in enumerate(p['annual']):
            self.assertAlmostEqual(a['inletT'],91250*1.01**i,places=5);self.assertAlmostEqual(a['product']+a['stored'],a['inletT'],places=5);self.assertAlmostEqual(a['dryT']+a['waterT'],a['stored'],places=5)
        self.assertLess(m['water'],self.record['result']['reference']['water']);self.assertFalse(self.record['result']['projectWritten'])

    def test_impossible_recovery_no_plan(self):
        r=evaluate(self.parent,self.binding,self.files,request('npc',{'product':800000}))['result']
        self.assertLess(240*.35*365*25,800000);self.assertEqual(r['status'],'INFEASIBLE');self.assertIsNone(r['plan']);self.assertEqual(r['certificate']['rawStatus'],2)

    def test_impossible_cost_ceiling_no_plan(self):
        r=evaluate(self.parent,self.binding,self.files,request('climate',{'npc':16000000}))['result']
        self.assertGreater(self.base_run['plans'][0]['metrics']['npc'],16000000);self.assertEqual(r['status'],'INFEASIBLE');self.assertIsNone(r['plan'])

    def test_strict_numeric_and_acknowledgement(self):
        for q in [request(ack=False),request('unknown'),request(limits={}),request(limits={'product':True}),request(limits={'water':float('nan')}),request(limits={'stored':-1}),request(limits={'product':1e-30}),request(limits={'unknown':1}),{**request(),'extra':True}]:
            with self.assertRaises(ValueError):query(q)
        self.assertEqual(query(request('net',{'npc':-1,'net':-1,'water':0}))['limits']['water'],0)

    def test_source_bound_download_and_restore_requires_new_consent(self):
        a=self.w.decide(self.session,self.key,request());raw=self.w.decision_download(self.session,self.key,a['id'])
        self.assertEqual(json.loads(raw),a['record']);self.assertEqual(a['record']['source']['studyBinding'],self.base_run['binding'])
        q=self.w.decision_restore(self.session,self.key,raw);self.assertEqual(q,request(ack=False))
        with self.assertRaisesRegex(ValueError,'acknowledgement'):self.w.decide(self.session,self.key,q)
        self.assertEqual(self.w.raw,self.raw);self.assertEqual(self.w.c['archive'],self.capture['archive'])

    def test_corrupt_record_and_wrong_source_refused(self):
        expected=source(self.parent,self.binding);a=copy.deepcopy(self.record);a['query']['limits']['product']=1
        with self.assertRaisesRegex(ValueError,'checksum'):restore(encode(a),expected)
        a=copy.deepcopy(self.record);a['source']['reviewSha256']='0'*64;a['sha256']=sha({k:v for k,v in a.items() if k!='sha256'})
        with self.assertRaisesRegex(ValueError,'different study'):restore(encode(a),expected)
        with self.assertRaises(ValueError):restore(b'{"schema":1,"schema":2}',expected)

    def test_import_never_returns_claimed_result(self):
        # Self-consistent checksums are not authenticity. A historical result is
        # discarded even if a third party recomputes the checksum.
        a=copy.deepcopy(self.record);a['result']['plan']['metrics']['npc']=-1e12;a['sha256']=sha({k:v for k,v in a.items() if k!='sha256'})
        self.assertEqual(restore(encode(a),source(self.parent,self.binding)),request(ack=False))

    def test_stale_session_foreign_run_and_resource_limit(self):
        for session,key in [(self.session+1,self.key),(self.session,'unissued'),(True,self.key)]:
            with self.assertRaisesRegex(ValueError,'stale'):self.w.decide(session,key,request())
        original=self.w.total_decisions
        try:
            self.w.total_decisions=MAX_DECISIONS
            with self.assertRaisesRegex(ValueError,'limit'):self.w.decide(self.session,self.key,request())
        finally:self.w.total_decisions=original
        with self.assertRaisesRegex(ValueError,'stale'):self.w.decision_download(self.session,self.key,'not-issued')

    def test_tampered_parent_is_refused(self):
        folder=self.w.runs[self.key];p=folder/'review-input.json';raw=p.read_bytes()
        try:
            p.write_bytes(raw+b' ')
            with self.assertRaisesRegex(ValueError,'checksum'):self.w.decide(self.session,self.key,request())
        finally:p.write_bytes(raw)

    def test_actual_http_decision_roundtrip_and_independent_export(self):
        from http.client import HTTPConnection
        import base64
        import threading
        from workspace import server
        from decision_evidence import verify_decisions
        with TemporaryDirectory() as tmp,server(tmp) as s:
            t=threading.Thread(target=s.serve_forever,daemon=True);t.start()
            try:
                good={'Host':s.host,'Origin':'http://'+s.host,'X-OpenEnviro-Session':s.token,'Content-Type':'application/json'}
                def post(path,body,headers=good):
                    c=HTTPConnection('127.0.0.1',s.server_port,timeout=90)
                    try:c.request('POST','/api/'+path,body=encode(body),headers=headers);r=c.getresponse();return r.status,r.read()
                    finally:c.close()
                code,raw=post('example',{});self.assertEqual(code,200);o=json.loads(raw);review=o['review'];review['acknowledged']=True
                code,raw=post('run',{'session':o['session'],'review':review});self.assertEqual(code,200);r=json.loads(raw);args={'session':o['session'],'id':r['id']}
                code,_=post('decision',{**args,'query':request()},dict(good,Origin='https://evil.example'));self.assertEqual(code,403)
                records=[]
                for req in (request(),request('water',{'npc':30000000,'product':800000})):
                    code,raw=post('decision',{**args,'query':req});self.assertEqual(code,200,raw[:200]);d=json.loads(raw)
                    code,raw=post('decision-download',{**args,'decision':d['id']});self.assertEqual(code,200);self.assertEqual(json.loads(raw),d['record']);records.append(raw)
                code,bundle=post('download',{**args,'kind':'bundle'});self.assertEqual(code,200)
                report=verify_decisions(bundle,*records);self.assertEqual(report['status'],'PASS');self.assertEqual(report['scope'],'ISSUED_DECISION_RECORD_VERIFICATION')
                code,raw=post('decision-restore',{**args,'record':base64.b64encode(records[0]).decode('ascii')});self.assertEqual(code,200);self.assertEqual(json.loads(raw),request(ack=False))
            finally:s.shutdown();t.join()
