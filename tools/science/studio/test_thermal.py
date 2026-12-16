"""Source-bound WtE alternatives, independent mass/energy/fate oracle, real HTTP."""
from copy import deepcopy
import json, threading, base64
from tempfile import TemporaryDirectory
from http.client import HTTPConnection
import unittest
from workspace import Workspace, server, encode, MAX_PROCESSES
from thermal_review import evaluate, restore, example, sha, validate
from thermal_evidence import verify_thermal
from example import fixture

class ThermalTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=TemporaryDirectory();cls.addClassCleanup(cls.tmp.cleanup)
        cls.raw,r,c=fixture();cls.w=Workspace(cls.tmp.name);cls.c=c
        opened=cls.w.opened(cls.raw,c['archive'],json.loads(r));cls.session=opened['session'];rr=deepcopy(opened['review']);rr['acknowledged']=True
        cls.base=cls.w.calculate(cls.session,rr);cls.key=cls.base['id'];cls.parent,cls.binding,_=cls.w.decision_parent(cls.session,cls.key)
        cls.bundle=cls.w.download(cls.session,cls.key,'bundle')[0]
    def request(self):
        return dict(plan=self.parent['plans'][0]['id'],material='Food',technology='wte',fraction=.5,capacityTDay=40,source='Explicit synthetic teaching assumptions',settings=example(),acknowledged=True)
    def calc(self,q=None):return evaluate(self.parent,self.binding,self.request() if q is None else q)
    def test_independent_mass_energy_and_fate_oracle(self):
        r=self.calc();v=verify_thermal(self.bundle,encode(r));self.assertEqual(v['processedT'],365000);self.assertAlmostEqual(v['bottomAshT'],12848);self.assertAlmostEqual(v['netElectricKWh'],151713466.6666667,places=4);self.assertFalse(v['baselineChanged'])
    def test_explicit_ash_and_lhv_refusal(self):
        for field,value,reason in [('ashDryFraction',.1,'CHONSCl'),('dryLhvMjPerKg',10,'Wet LHV'),('minimumWasteLhvMjPerKg',7,'Wet LHV'),('calciumHydroxideKgPerT',0,'calcium hydroxide')]:
            q=self.request();q['settings'][field]=value
            with self.assertRaisesRegex(ValueError,reason):self.calc(q)
        q=self.request();q['material']='Mineral'
        with self.assertRaisesRegex(ValueError,'CHONSCl'):self.calc(q)
    def test_fate_allocations_exclusive_and_unresolved(self):
        q=self.request();q['settings'].update(bottomTreatmentFraction=0,bottomDisposalFraction=0,apcTreatmentFraction=0,apcDisposalFraction=1)
        t=self.calc(q)['result']['totals'];self.assertEqual(t['bottomUnresolvedT'],t['bottomAshT']);self.assertEqual(t['apcUnresolvedT'],0);self.assertEqual(t['apcDisposalT'],t['apcResidueT'])
        q['settings']['apcTreatmentFraction']=.1
        with self.assertRaisesRegex(ValueError,'exceed unity'):self.calc(q)
    def test_strict_settings_consent_and_provenance(self):
        for edit in [dict(fraction=0),dict(capacityTDay=True),dict(settings={}),dict(source=''),dict(source='password: abc'),dict(acknowledged=False),dict(technology='gasification')]:
            q=self.request();q.update(edit)
            with self.assertRaises(ValueError):validate(q)
        for field,value in [('dryLhvMjPerKg',float('nan')),('bottomTreatmentFraction',-1),('excessAirRatio',.9),('fossilCarbonFraction',1.1)]:
            q=self.request();q['settings'][field]=value
            with self.assertRaises(ValueError):validate(q)
    def test_capacity_fossil_split_and_no_baseline_mutation(self):
        before=encode(self.parent);q=self.request();q['capacityTDay']=10;q['settings']['fossilCarbonFraction']=.3
        t=self.calc(q)['result']['totals'];self.assertEqual(t['processedT'],91250);self.assertAlmostEqual(t['fossilCo2T']/(t['fossilCo2T']+t['biogenicCo2T']),.3);self.assertEqual(encode(self.parent),before);self.assertEqual(self.w.raw,self.raw);self.assertEqual(self.w.c['archive'],self.c['archive'])
    def test_checksum_foreign_binding_and_replayed_claims(self):
        q=self.request();r=self.calc(q);self.assertEqual(restore(encode(r),self.parent,self.binding),{**q,'acknowledged':False})
        r['result']['totals']['bottomAshT']=0
        with self.assertRaisesRegex(ValueError,'checksum'):restore(encode(r),self.parent,self.binding)
        r['sha256']=sha({k:v for k,v in r.items() if k!='sha256'});self.assertEqual(restore(encode(r),self.parent,self.binding),{**q,'acknowledged':False})
        r['source']['reviewSha256']='0'*64;r['sha256']=sha({k:v for k,v in r.items() if k!='sha256'})
        with self.assertRaisesRegex(ValueError,'different study'):restore(encode(r),self.parent,self.binding)
    def test_stale_run_resource_limit_and_tamper(self):
        for session,key in [(self.session+1,self.key),(self.session,'unknown'),(True,self.key)]:
            with self.assertRaisesRegex(ValueError,'stale'):self.w.process(session,key,self.request())
        before=self.w.total_processes
        try:
            self.w.total_processes=MAX_PROCESSES
            with self.assertRaisesRegex(ValueError,'limit'):self.w.process(self.session,self.key,self.request())
        finally:self.w.total_processes=before
        p=self.w.runs[self.key]/'review-input.json';raw=p.read_bytes()
        try:
            p.write_bytes(raw+b' ')
            with self.assertRaisesRegex(ValueError,'checksum'):self.w.process(self.session,self.key,self.request())
        finally:p.write_bytes(raw)
    def test_http_download_restore_and_fresh_consent(self):
        with server(self.tmp.name) as s:
            s.workspace=self.w;t=threading.Thread(target=s.serve_forever,daemon=True);t.start()
            good={'Host':s.host,'Origin':'http://'+s.host,'X-OpenEnviro-Session':s.token,'Content-Type':'application/json'}
            def post(path,body,headers=good):
                c=HTTPConnection('127.0.0.1',s.server_port,timeout=60)
                try:c.request('POST','/api/'+path,body=encode(body),headers=headers);r=c.getresponse();return r.status,r.read()
                finally:c.close()
            a={'session':self.session,'id':self.key};q=self.request()
            try:
                self.assertEqual(post('process',{**a,'query':q},dict(good,Origin='https://elsewhere.example'))[0],403)
                status,raw=post('process',{**a,'query':q});self.assertEqual(status,200);record=json.loads(raw)
                status,raw=post('process-download',{**a,'process':record['id']});self.assertEqual(status,200);self.assertEqual(raw,encode(record['record']));verify_thermal(self.bundle,raw)
                status,raw=post('process-restore',{**a,'record':base64.b64encode(raw).decode()});self.assertEqual(status,200);self.assertEqual(json.loads(raw),{**q,'acknowledged':False});self.assertEqual(post('process',{**a,'query':json.loads(raw)})[0],400)
            finally:s.shutdown();t.join(timeout=5)
