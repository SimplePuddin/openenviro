import json,tempfile,unittest,hashlib
from pathlib import Path
from review import roles_for,source_findings,make_report,optional_review,parse_model,browser_findings,provider_payload
TREE='a'*64
SOURCE={'scope':'SOURCE_UX_INVENTORY','sourceTree':TREE,'counts':{'numericSites':1},'fields':[{'path':'apps/web/src/A.tsx','line':4,'numeric':True,'hasDescription':False}],'legacyActions':[{'path':'apps/web/src/A.tsx','line':9}]}
class ReviewTests(unittest.TestCase):
    def test_select_roles(self):self.assertIn('performance-review',roles_for(['tools/development/a.py']));self.assertIn('scientific-review',roles_for(['packages/core/src/a.ts']));self.assertNotIn('scientific-review',roles_for(['docs/README.md']))
    def test_source_scope(self):
        r=make_report(SOURCE,None,[],None);self.assertEqual(r['status'],'SOURCE_ONLY_BROWSER_NOT_RUN');self.assertEqual(r['humanParticipants'],0);self.assertEqual(len(r['findings']),2);self.assertTrue(all(x['severity']=='REVIEW' for x in r['findings']))
    def test_mismatch_reject(self):
        with self.assertRaises(ValueError):browser_findings({'scope':'SCRIPTED_BROWSER_OBSERVATIONS','sourceTree':'b'*64},TREE,None)
    def test_missing_browser_tasks_reject(self):
        with self.assertRaises(ValueError):browser_findings({'scope':'SCRIPTED_BROWSER_OBSERVATIONS','sourceTree':TREE,'status':'PASS','externalRequests':0,'uncaughtExceptions':0,'humanParticipants':0,'llmExecutions':0},TREE,None)
    def test_provider_default_no_call(self):
        calls=[];r=optional_review(make_report(SOURCE,None,[],None),{},lambda *x:calls.append(x));self.assertEqual(r['requests'],0);self.assertFalse(calls)
    def test_opt_in_without_key_no_call(self):self.assertEqual(optional_review({}, {'OPENENVIRO_REVIEW_ENABLE':'1'})['requests'],0)
    def test_source_only_external_refused(self):
        with self.assertRaises(ValueError):optional_review(make_report(SOURCE,None,[],None),{'OPENENVIRO_REVIEW_ENABLE':'1','OPENAI_API_KEY':'dummy','OPENENVIRO_REVIEW_MODEL':'test-model'},lambda *x:None)
    def test_two_independent_mock_reviews(self):
        r=make_report(SOURCE,None,[],None);r['status']='REVIEW_EVIDENCE_READY';calls=[]
        def mock(p,key):
            calls.append(p);ident=json.loads(p['input'][1]['content'])['findings'][0]['id'];return {'status':'completed','output':[{'type':'message','content':[{'type':'output_text','text':json.dumps({'proposals':[{'findingId':ident,'proposal':'Inspect visible label'}]})}]}]}
        result=optional_review(r,{'OPENENVIRO_REVIEW_ENABLE':'1','OPENAI_API_KEY':'dummy','OPENENVIRO_REVIEW_MODEL':'test-model'},mock);self.assertEqual((result['requests'],result['executions']),(2,2));self.assertTrue(all(x['store'] is False and x['max_output_tokens']==1000 for x in calls));self.assertNotIn('dummy',json.dumps(result))
    def test_unsupported_model_output(self):
        with self.assertRaises(ValueError):parse_model({'status':'incomplete'},set())
        with self.assertRaises(ValueError):parse_model({'status':'completed','output':[{'type':'message','content':[{'type':'output_text','text':'{"proposals":[{"findingId":"fake","proposal":"x"}]}'}]}]},{'real'})
    def test_provider_error_no_secret_leak(self):
        r=make_report(SOURCE,None,[],None);r['status']='REVIEW_EVIDENCE_READY'
        def fail(*a):raise ValueError('dummy secret')
        out=optional_review(r,{'OPENENVIRO_REVIEW_ENABLE':'1','OPENAI_API_KEY':'dummy secret','OPENENVIRO_REVIEW_MODEL':'test-model'},fail);self.assertEqual(out['executions'],0);self.assertNotIn('dummy secret',json.dumps(out))
