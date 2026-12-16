"""Actual issued study, explicit process boundaries and independent analytic cases."""
from copy import deepcopy
import json,threading,base64
from tempfile import TemporaryDirectory
from http.client import HTTPConnection
import unittest
from workspace import Workspace,server,encode,MAX_PROCESSES
from process_review import validate,evaluate,restore,examples,sha
from process_evidence import verify_processes
from example import fixture

class ProcessTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=TemporaryDirectory();cls.addClassCleanup(cls.tmp.cleanup)
        cls.raw,r,c=fixture();cls.w=Workspace(cls.tmp.name);cls.c=c;cls.review=json.loads(r)
        cls.o=cls.w.opened(cls.raw,c['archive'],cls.review);cls.session=cls.o['session'];rr=deepcopy(cls.o['review']);rr['acknowledged']=True
        cls.base_run=cls.w.calculate(cls.session,rr);cls.key=cls.base_run['id'];cls.parent,cls.binding,_=cls.w.decision_parent(cls.session,cls.key)
        cls.bundle=cls.w.download(cls.session,cls.key,'bundle')[0]
    def request(self,tech='compost'):
        return dict(plan=self.parent['plans'][0]['id'],material='Food',technology=tech,fraction=.5,capacityTDay=40,source='Explicit synthetic teaching alternative',settings=examples()[tech],acknowledged=True)
    def eval(self,q):return evaluate(self.parent,self.binding,q)
    def test_independent_compost_and_ad_mass_energy_oracle(self):
        c=self.eval(self.request());a=self.eval(self.request('ad'))
        r=verify_processes(self.bundle,encode(c),encode(a));self.assertEqual(r['processedT'],365000);self.assertAlmostEqual(r['compostWetT'],170333.33333333334,places=5);self.assertAlmostEqual(r['methaneNm3'],20024846.122759316,places=5)
        self.assertFalse(r['projectWritten']);self.assertFalse(r['baselineChanged'])
    def test_material_selection_and_capacity_bypass(self):
        q=self.request();q.update(material='Fibre',fraction=.1,capacityTDay=100);x=self.eval(q)['result']['annual'][0]
        self.assertAlmostEqual(x['availableT'],91250*.45-240*.35*365,places=5);self.assertAlmostEqual(x['processedT'],x['availableT']*.1,places=5);self.assertEqual(x['capacityBypassT'],0)
        self.assertAlmostEqual(x['processedT']+x['residualOutsideProcessT'],60590,places=5)
        q['material']='unknown'
        with self.assertRaisesRegex(ValueError,'Unknown plan or material'):self.eval(q)
    def test_inert_or_overdrawn_biodegradable_inventory_refused(self):
        q=self.request();q['material']='Mineral'
        with self.assertRaisesRegex(ValueError,'biodegradable'):self.eval(q)
        q=self.request();q['settings']['loss']=.84
        with self.assertRaisesRegex(ValueError,'biodegradable'):self.eval(q)
        q=self.request('ad');q['settings']['degradableFractionOfVs']=1;q['settings']['volatileFractionOfSolids']=1
        with self.assertRaisesRegex(ValueError,'biodegradable'):self.eval(q)
        q=self.request('ad');q['settings'].update(S=.01,C=.485)
        with self.assertRaisesRegex(ValueError,'element inventory'):self.eval(q)
    def test_explicit_assumptions_and_strict_numeric(self):
        for change in [dict(fraction=0),dict(fraction=1.1),dict(capacityTDay=True),dict(capacityTDay=float('nan')),dict(source=''),dict(source='api_key: example'),dict(technology='thermal'),dict(acknowledged=False),dict(settings={})]:
            q=self.request();q.update(change)
            with self.assertRaises(ValueError):validate(q)
        q=self.request('ad');q['settings']['regime']='other'
        with self.assertRaises(ValueError):validate(q)
    def test_no_double_count_or_baseline_mutation(self):
        before=encode(self.parent);a=self.eval(self.request());b=self.eval(self.request('ad'))
        self.assertEqual(encode(self.parent),before);self.assertEqual(a['source'],b['source'])
        self.assertEqual(a['result']['totals']['processedT'],b['result']['totals']['processedT']);self.assertEqual(self.w.raw,self.raw);self.assertEqual(self.w.c['archive'],self.c['archive'])
        self.assertNotIn('avoidedEmissions',a['result']);self.assertNotIn('npc',b['result'])
        for x in (a,b):self.assertFalse(x['result']['baselineChanged']);self.assertFalse(x['result']['projectWritten'])
    def test_corrupt_wrong_source_and_untrusted_result_replay(self):
        q=self.request();record=self.eval(q);self.assertEqual(restore(encode(record),self.parent,self.binding),{**q,'acknowledged':False})
        record['result']['totals']['processedT']=1
        with self.assertRaisesRegex(ValueError,'checksum'):restore(encode(record),self.parent,self.binding)
        record['sha256']=sha({k:v for k,v in record.items() if k!='sha256'})
        self.assertEqual(restore(encode(record),self.parent,self.binding),{**q,'acknowledged':False})
        other=deepcopy(self.parent);other['binding']='different';other['plans']=[]
        with self.assertRaisesRegex(ValueError,'different study'):restore(encode(record),other,self.binding)
        record['source']['reviewSha256']='0'*64;record['sha256']=sha({k:v for k,v in record.items() if k!='sha256'})
        with self.assertRaisesRegex(ValueError,'different study'):restore(encode(record),self.parent,self.binding)
    def test_wrong_or_tampered_parent_and_resource_limit(self):
        for session,key in [(self.session+1,self.key),(self.session,'not-issued'),(True,self.key)]:
            with self.assertRaisesRegex(ValueError,'stale'):self.w.process(session,key,self.request())
        before=self.w.total_processes
        try:
            self.w.total_processes=MAX_PROCESSES
            with self.assertRaisesRegex(ValueError,'limit'):self.w.process(self.session,self.key,self.request())
        finally:self.w.total_processes=before
        path=self.w.runs[self.key]/'review-input.json';raw=path.read_bytes()
        try:
            path.write_bytes(raw+b' ')
            with self.assertRaisesRegex(ValueError,'checksum'):self.w.process(self.session,self.key,self.request())
        finally:path.write_bytes(raw)
        with self.assertRaisesRegex(ValueError,'stale'):self.w.process_download(self.session,self.key,'not-issued')
    def test_http_actual_process_download_restore_and_origin(self):
        with server(self.tmp.name) as s:
            s.workspace=self.w;t=threading.Thread(target=s.serve_forever,daemon=True);t.start()
            good={'Host':s.host,'Origin':'http://'+s.host,'X-OpenEnviro-Session':s.token,'Content-Type':'application/json'}
            def post(path,body,headers=good):
                c=HTTPConnection('127.0.0.1',s.server_port,timeout=60)
                try:c.request('POST','/api/'+path,body=encode(body),headers=headers);r=c.getresponse();return r.status,r.read()
                finally:c.close()
            args={'session':self.session,'id':self.key};q=self.request()
            try:
                self.assertEqual(post('process',{**args,'query':q},dict(good,Origin='https://elsewhere.example'))[0],403)
                code,raw=post('process',{**args,'query':q});self.assertEqual(code,200);issued=json.loads(raw)
                code,raw=post('process-download',{**args,'process':issued['id']});self.assertEqual(code,200);self.assertEqual(raw,encode(issued['record']))
                code,restored=post('process-restore',{**args,'record':base64.b64encode(raw).decode()});self.assertEqual(code,200);self.assertEqual(json.loads(restored),{**q,'acknowledged':False})
                self.assertEqual(post('process',{**args,'query':json.loads(restored)})[0],400)
            finally:s.shutdown();t.join(timeout=5)
