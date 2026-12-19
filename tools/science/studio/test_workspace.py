"""PR42C boundary regressions using the actual PR42B bridge, never a fake solver."""
import copy
import io
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
import zipfile
import threading
from http.client import HTTPConnection
from workspace import Workspace,bundle_inputs,server,transport_json,encode,decode,digest,MAX_BUNDLE
from example import fixture


class StudioTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw, cls.review_raw, cls.capture = fixture()
        cls.review = json.loads(cls.review_raw)

    def setUp(self):
        self.tmp=TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.w=Workspace(self.tmp.name)

    def opened(self):return self.w.opened(self.raw,self.capture['archive'],self.review)

    def run_case(self, opened, changes=None):
        r=copy.deepcopy(opened['review']);r['acknowledged']=True
        if changes:changes(r)
        return self.w.calculate(opened['session'],r)

    def test_open_is_read_only_and_requires_acknowledgement(self):
        o=self.opened();self.assertFalse(o['review']['acknowledged']);self.assertEqual(len(o['profile']),17)
        self.assertEqual(o['years'][0]['annual'],91250);self.assertEqual(len(o['years']),25)
        self.assertEqual(self.raw,self.w.raw);self.assertEqual(self.capture['archive'],self.w.c['archive']);self.assertFalse(self.w.runs)
        with self.assertRaisesRegex(ValueError,'acknowledge'):self.w.calculate(o['session'],o['review'])

    def test_real_profile_open_has_blank_required_review(self):
        o=self.w.opened(self.raw,self.capture['archive']);r=o['review'];self.assertIsNone(r['directProcessEURt']);self.assertEqual(r['source'],'');self.assertFalse(r['acknowledged'])
        r['acknowledged']=True
        with self.assertRaises(ValueError):self.w.calculate(o['session'],r)

    def test_reference_npc_and_annual_mass(self):
        o=self.opened();r=self.run_case(o);self.assertEqual(r['status'],'PREVIEW');self.assertEqual(len(r['certificates']),8);self.assertEqual(len(r['stress']),10)
        p=r['plans'][0];self.assertEqual(p['built'],['direct','mrf']);self.assertAlmostEqual(p['metrics']['npc'],16010500.817548197,places=2)
        for i,y in enumerate(p['annual']):
            self.assertAlmostEqual(y['inletT'],91250*1.01**i,places=5);self.assertAlmostEqual(y['inletT'],y['product']+y['stored'],places=5)
            self.assertAlmostEqual(y['product'],240*.35*365,places=5)
        self.assertEqual(self.raw,self.w.raw);self.assertEqual(self.capture['archive'],self.w.c['archive'])

    def test_alternative_cost_uses_existing_engine(self):
        o=self.opened();a=self.run_case(o);b=self.run_case(o,lambda r:r.update(sortProcessEURt=12))
        self.assertEqual(a['revision'],b['revision']);self.assertNotEqual(a['reviewSha256'],b['reviewSha256']);self.assertEqual(b['sequence'],2)
        # Same installed capacities and maximum 240 t/day sorting in the fixture.
        expected=2*240*365*sum(1.04**-t for t in range(1,26))
        self.assertAlmostEqual(b['plans'][0]['metrics']['npc']-a['plans'][0]['metrics']['npc'],expected,places=2)

    def test_infeasible_volume_has_no_plan_and_explains_bound(self):
        o=self.opened();r=self.run_case(o,lambda r:r['site']['land'].update(availableM3=0));self.assertEqual(r['status'],'BLOCKED');self.assertFalse(r['plans']);self.assertTrue(all(c['status']=='INFEASIBLE' for c in r['certificates']))
        d=next(x for x in r['diagnostics'] if x['code']=='airspace');self.assertGreater(d['required'],0);self.assertEqual(d['available'],0)
        with self.assertRaisesRegex(ValueError,'No feasible report'):self.w.download(o['session'],r['id'],'report')
        raw,_,_=self.w.download(o['session'],r['id'],'bundle');p,a,rev=bundle_inputs(raw);self.assertEqual((p,a),(self.raw,self.capture['archive']));self.assertEqual(rev['site']['land']['availableM3'],0)

    def test_reopen_preserves_exact_inputs_and_requires_fresh_run(self):
        o=self.opened();r=self.run_case(o);raw,_,_=self.w.download(o['session'],r['id'],'bundle');p,a,rev=bundle_inputs(raw)
        self.assertEqual(p,self.raw);self.assertEqual(a,self.capture['archive']);self.assertEqual(rev,self.review)
        n=self.w.opened(p,a,rev);self.assertFalse(n['review']['acknowledged']);self.assertFalse(self.w.runs)
        with self.assertRaisesRegex(ValueError,'stale'):self.w.download(o['session'],r['id'],'bundle')
        rr=self.run_case(n);self.assertEqual(rr['binding'],r['binding']);self.assertAlmostEqual(rr['plans'][0]['metrics']['npc'],r['plans'][0]['metrics']['npc'],places=8)

    def test_corrupt_duplicate_or_traversal_zip_is_rejected(self):
        o=self.opened();r=self.run_case(o);raw,_,_=self.w.download(o['session'],r['id'],'bundle')
        with zipfile.ZipFile(io.BytesIO(raw)) as z:entries=[(i.filename,z.read(i)) for i in z.infolist()]
        for changed in ([*entries,('../escape',b'x')],[(n,b'{}' if n=='review-input.json' else b) for n,b in entries]):
            b=io.BytesIO()
            with zipfile.ZipFile(b,'w') as z:
                for n,v in changed:z.writestr(n,v)
            with self.assertRaises(ValueError):bundle_inputs(b.getvalue())
        with self.assertRaises(ValueError):bundle_inputs(b'not a zip')

    def test_wrong_review_and_session_refused_without_changes(self):
        o=self.opened();bad=copy.deepcopy(o['review']);bad.update(acknowledged=True,profileSha256='0'*64)
        with self.assertRaisesRegex(ValueError,'different profile'):self.w.calculate(o['session'],bad)
        with self.assertRaisesRegex(ValueError,'stale'):self.w.calculate(o['session']+1,self.review)
        self.assertFalse(self.w.runs)
        with self.assertRaises(ValueError):self.w.opened(b'{}')
        self.assertEqual(self.w.raw,self.raw);self.assertEqual(self.w.revision,o['session'])

    def test_transport_limits_and_duplicate_keys(self):
        self.assertEqual(decode('YQ==',1),b'a')
        for b in ('','ab','YWE=','YQ==\n'):
            with self.assertRaises(ValueError):decode(b,1)
        with self.assertRaises(ValueError):transport_json(b'{"profile":1,"profile":2}')
        with self.assertRaises(ValueError):transport_json(b'{"constructor":1}')
        with self.assertRaises(ValueError):transport_json(b'{"archive":NaN}')

    def test_denied_post_framing_and_deadline(self):
        from email.message import Message
        from unittest.mock import Mock, patch
        from types import SimpleNamespace
        from workspace import Handler, MAX_REQUEST
        payload=b'x'*131073
        for sizes,extra,consumed in [
            ([str(len(payload))],{},len(payload)), (['2'],{},2), ([],{},0),
            (['2','3'],{},0), (['2'],{'Transfer-Encoding':'chunked'},0),
            (['2'],{'Expect':'100-continue'},0), (['-1'],{},0),
            ([str(MAX_REQUEST+1)],{},0), (['9'*5000],{},0)
        ]:
            h=Handler.__new__(Handler)
            h.headers=Message()
            for size in sizes:h.headers['Content-Length']=size
            for k,v in extra.items():h.headers[k]=v
            h.server=SimpleNamespace(host='127.0.0.1:1234')
            h.connection=Mock()
            h.connection.gettimeout.return_value=30
            h.rfile=io.BytesIO(payload+b'trailer')
            h.reply=Mock()
            h.do_POST()
            self.assertTrue(h.close_connection)
            self.assertEqual(h.rfile.tell(),consumed)
            h.reply.assert_called_once_with(403,b'{"error":"Local session refused"}')
            if consumed:h.connection.settimeout.assert_called_with(30)
        h.headers=Message()
        h.headers['Content-Length']=str(len(payload))
        h.rfile=io.BytesIO(payload)
        h.reply.reset_mock()
        with patch('workspace.time.monotonic',side_effect=[0,0.1,0.51]):
            h.do_POST()
        self.assertEqual(h.rfile.tell(),65536)
        h.connection.settimeout.assert_called_with(30)
        h.reply.assert_called_once_with(403,b'{"error":"Local session refused"}')

    def test_denied_post_loopback_and_recovery(self):
        with server(self.tmp.name) as s:
            thread=threading.Thread(target=s.serve_forever,daemon=True)
            thread.start()
            try:
                good={'Host':s.host,'Origin':'http://'+s.host,'X-OpenEnviro-Session':s.token,'Content-Type':'application/json'}
                for header,value in [('Origin','https://evil.example'),('Host','invalid.example'),
                                     ('X-OpenEnviro-Session','bad'),('X-OpenEnviro-Session','é')]:
                    c=HTTPConnection('127.0.0.1',s.server_port,timeout=5)
                    try:
                        c.request('POST','/api/decision',body=b'!'*131073,headers={**good,header:value})
                        r=c.getresponse()
                        self.assertEqual((r.status,r.read()),(403,b'{"error":"Local session refused"}'))
                    finally:c.close()
                c=HTTPConnection('127.0.0.1',s.server_port,timeout=5)
                try:
                    c.request('POST','/api/decision',body=b'x',headers={**good,'Origin':'null','Content-Length':'20'})
                    r=c.getresponse()
                    self.assertEqual((r.status,r.read()),(403,b'{"error":"Local session refused"}'))
                finally:c.close()
                c=HTTPConnection('127.0.0.1',s.server_port,timeout=5)
                try:
                    c.request('GET','/',headers={'Host':s.host})
                    r=c.getresponse()
                    self.assertEqual(r.status,200)
                    self.assertIn(b'Scientific Studio',r.read())
                finally:c.close()
            finally:s.shutdown();thread.join()

    def test_http_host_origin_token_and_static_allowlist(self):
        with server(self.tmp.name) as s:
            thread=threading.Thread(target=s.serve_forever,daemon=True);thread.start()
            try:
                def request(method,path,headers,body=None):
                    c=HTTPConnection('127.0.0.1',s.server_port,timeout=20)
                    try:c.request(method,path,body=body,headers=headers);r=c.getresponse();return r.status,r.read(),dict(r.getheaders())
                    finally:c.close()
                good={'Host':s.host,'Origin':'http://'+s.host,'X-OpenEnviro-Session':s.token,'Content-Type':'application/json'}
                for header,value in [('Host','evil.example'),('Origin','https://evil.example'),('X-OpenEnviro-Session','wrong')]:
                    self.assertEqual(request('POST','/api/example',{**good,header:value},b'{}')[0],403)
                self.assertEqual(request('GET','/../workspace.py',{'Host':s.host})[0],404)
                code,raw,headers=request('GET','/',{'Host':s.host});self.assertEqual(code,200);self.assertIn(b'Scientific Studio',raw);self.assertEqual(headers['Cache-Control'],'no-store');self.assertIn("frame-ancestors 'none'",headers['Content-Security-Policy'])
                code,raw,_=request('POST','/api/example',good,b'{}');self.assertEqual(code,200);self.assertFalse(json.loads(raw)['review']['acknowledged'])
                self.assertEqual(request('POST','/api/run',good,b'{}')[0],400)
            finally:s.shutdown();thread.join()
