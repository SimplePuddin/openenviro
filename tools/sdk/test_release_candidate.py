"""Regression for Windows encoding, full commit IDs and safe candidate assembly."""
import json, os, subprocess, sys, tempfile, unittest, zipfile
from pathlib import Path
from unittest.mock import patch
from quality import BASE_TS, BASE_PY, sha, clean_env
from remote_gate import wait_ci, EXPECTED_WORKFLOWS
from release_candidate import make_candidate, audit_state

HERE=Path(__file__).resolve().parent

class EncodingTests(unittest.TestCase):
    def test_legacy_windows_pipe_and_child_output(self):
        # Force a strict CP1252 pipe even on Linux, reproducing the original failure mode.
        with tempfile.TemporaryDirectory() as tmp:
            log=Path(tmp)/'child.log'
            code='from quality import configure_console, run; from pathlib import Path; import sys; configure_console(); run([sys.executable,"-c", "print(chr(0x2713)+chr(0x0130)+chr(0x00df))"],Path.cwd(),log=Path(sys.argv[1]))'
            env=os.environ.copy(); env.update(PYTHONIOENCODING='cp1252:strict',PYTHONUTF8='0',PYTHONDONTWRITEBYTECODE='1')
            p=subprocess.run([sys.executable,'-B','-c',code,str(log)],cwd=HERE,env=env,capture_output=True,timeout=20)
            self.assertEqual(p.returncode,0,p.stderr.decode('utf-8',errors='replace'))
            expected='\u2713\u0130\u00df'.encode('utf-8')
            self.assertIn(expected,p.stdout); self.assertIn(expected,log.read_bytes())
    def test_clean_env_overrides_legacy_codepage(self):
        with patch.dict(os.environ,{'PYTHONIOENCODING':'cp1252:strict','PYTHONUTF8':'0','PYTHONPATH':'bad'}):
            e=clean_env(); self.assertEqual(e['PYTHONUTF8'],'1'); self.assertEqual(e['PYTHONIOENCODING'],'utf-8:backslashreplace'); self.assertNotIn('PYTHONPATH',e)

class CommitTests(unittest.TestCase):
    def runs(self,commit):
        return {'workflow_runs':[{'name':n,'head_sha':commit,'head_branch':'main','event':'push','status':'completed','conclusion':'success','run_number':1,'id':i} for i,n in enumerate(EXPECTED_WORKFLOWS)]}
    def test_full_sha1_and_sha256(self):
        for n in (40,64):
            commit='a'*n
            with patch('remote_gate.fetch',return_value=json.dumps(self.runs(commit)).encode()) as f:
                self.assertEqual(wait_ci(commit,seconds=0)['status'],'PASS'); self.assertIn('head_sha='+commit,f.call_args.args[0])
    def test_abbreviation_rejected(self):
        for value in ('a'*7,'a'*41,'a'*63,'g'*64):
            with self.assertRaises(ValueError): wait_ci(value,seconds=0)
    def test_transient_query_recovers(self):
        commit='a'*64
        with patch('remote_gate.fetch',side_effect=[OSError('temporary'),json.dumps(self.runs(commit)).encode()]),patch('remote_gate.time.sleep'):
            self.assertEqual(wait_ci(commit,seconds=5)['status'],'PASS')
    def test_other_commit_is_never_pass(self):
        with patch('remote_gate.fetch',return_value=json.dumps(self.runs('b'*64)).encode()):
            self.assertEqual(wait_ci('a'*64,seconds=0)['status'],'PENDING')

    def test_candidate_and_main_are_never_interchangeable(self):
        from remote_gate import evaluate_runs
        commit = 'a'*64
        branch = 'candidate/pr24-fix3-' + commit
        main = self.runs(commit)['workflow_runs']
        candidate = [{**r, 'head_branch': branch, 'id': r['id']+100} for r in main]
        self.assertEqual({x['status'] for x in evaluate_runs(candidate,commit).values()}, {'MISSING'})
        self.assertEqual({x['status'] for x in evaluate_runs(main,commit,branch).values()}, {'MISSING'})
        mixed = [main[0],candidate[1]]
        self.assertEqual({x['status'] for x in evaluate_runs(mixed,commit,branch).values()}, {'MISSING','PASS'})
        self.assertEqual({x['status'] for x in evaluate_runs(candidate+main,commit,branch).values()}, {'PASS'})
        with patch('remote_gate.fetch',return_value=json.dumps({'workflow_runs':main+candidate}).encode()) as f:
            self.assertEqual(wait_ci(commit,seconds=0,branch=branch)['status'],'PASS')
            from urllib.parse import parse_qs, urlsplit
            self.assertEqual(parse_qs(urlsplit(f.call_args.args[0]).query)['branch'],[branch])
        failed = [{**r,'conclusion':'failure'} for r in candidate]
        self.assertEqual({x['status'] for x in evaluate_runs(main+failed,commit,branch).values()}, {'FAIL'})

    def test_candidate_invalid_branches_rejected_before_network(self):
        for branch in ('validation','feature/foo','candidate/../main','candidate/','candidate/a/b','candidate/a\n','candidate/A',None):
            with patch('remote_gate.fetch') as f, self.assertRaises(ValueError):
                wait_ci('a'*64,seconds=0,branch=branch)
            f.assert_not_called()

class CandidateTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.out=Path(self.tmp.name)
        for sub in ('npm','python'): (self.out/sub).mkdir()
        self.web=self.out/'openenviro-web-candidate.zip'
        with zipfile.ZipFile(self.web,'w') as z: z.writestr('index.html','example')
        self.npm=self.out/'npm/simplepuddin-openenviro-core-0.1.0-alpha.1.tgz'; self.npm.write_bytes(b'fixture candidate digest only')
        artifacts={}
        for name in ('openenviro-0.1.0-py3-none-any.whl','openenviro-0.1.0.tar.gz'):
            p=self.out/'python'/name; p.write_bytes(name.encode()); artifacts[name]={'sha256':sha(p.read_bytes()),'bytes':p.stat().st_size}
        self.report={'status':'PASS','mode':'all','verified_commit':'b'*64,'checks':{'web':{'typescript_tests':BASE_TS,'shell':{'status':'PASS','version':'a'*32},'browser':'PASS','browser_checks':10,'web_zip_sha256':sha(self.web.read_bytes()),'dependency_audit':{'status':'REPORTED','exit_code':0,'vulnerabilities':dict.fromkeys(('info','low','moderate','high','critical','total'),0)}},'python_candidate':{'source_tests':BASE_PY,'installed_tests':BASE_PY,'version':'0.1.0','artifacts':artifacts},'npm_candidate':{'name':'@simplepuddin/openenviro-core','version':'0.1.0-alpha.1','entry_points':10,'sha256':sha(self.npm.read_bytes())},'parity':{'cases':856,'scalar_fields':1069052,'matching_rejections':22}},'ci':{'status':'PASS','workflows':{n:{'status':'PASS','conclusion':'success'} for n in EXPECTED_WORKFLOWS}},'pages':{'status':'PASS','local_byte_match':True,'version':'a'*32}}
    def tearDown(self): self.tmp.cleanup()
    def test_candidate_success_allowlist_and_checksums(self):
        (self.out/'private.log').write_text('not for release')
        result=make_candidate(self.out,self.report,30); self.assertEqual(result['status'],'VERIFIED_ALPHA_CANDIDATE')
        dst=self.out/'release-candidate'; self.assertEqual(len(list(dst.iterdir())),7); self.assertFalse((dst/'private.log').exists())
        for line in (dst/'SHA256SUMS.txt').read_text().splitlines():
            digest,name=line.split('  ',1); self.assertEqual(sha((dst/name).read_bytes()),digest)
        self.assertEqual(result['stable_release'],'NOT_CERTIFIED')
    def test_preflight_leaves_no_candidate(self):
        result=make_candidate(self.out,self.report,30,validate_only=True)
        self.assertEqual(result['status'],'ARTIFACT_PREFLIGHT_PASS')
        self.assertFalse((self.out/'release-candidate').exists())
        self.assertEqual(make_candidate(self.out,self.report,30)['status'],'VERIFIED_ALPHA_CANDIDATE')
    def test_preflight_rejects_tampered_artifact(self):
        self.npm.write_bytes(b'tampered')
        with self.assertRaises(ValueError): make_candidate(self.out,self.report,30,validate_only=True)
        self.assertFalse((self.out/'release-candidate').exists())
    def test_tree_fingerprint_recorded(self):
        self.report['verified_tree']='b'*64
        result=make_candidate(self.out,self.report,30)
        self.assertEqual(result['verified_tree'],'b'*64)
        self.assertEqual(json.loads((self.out/'release-candidate/acceptance.json').read_text())['verified_tree'],'b'*64)
    def test_tampered_artifact_fails_atomically(self):
        self.npm.write_bytes(b'tamper')
        with self.assertRaisesRegex(ValueError,'artifact changed'): make_candidate(self.out,self.report,30)
        self.assertFalse((self.out/'release-candidate').exists())
    def test_ci_not_verified(self):
        self.report['ci']={'status':'PENDING'}
        self.assertEqual(make_candidate(self.out,self.report,30)['status'],'REVIEW_REQUIRED')
    def test_mismatched_pages(self):
        self.report['pages']['local_byte_match']=False
        self.assertEqual(make_candidate(self.out,self.report,30)['status'],'REVIEW_REQUIRED')
    def test_mismatched_version(self):
        self.report['pages']['version']='c'*32
        self.assertEqual(make_candidate(self.out,self.report,30)['status'],'REVIEW_REQUIRED')
    def test_partial_local_gate(self):
        self.report['checks']['web']['browser_checks']=9
        with self.assertRaises(ValueError): make_candidate(self.out,self.report,30)
    def test_audit_unavailable(self):
        self.report['checks']['web']['dependency_audit']={'status':'UNAVAILABLE'}
        self.assertEqual(make_candidate(self.out,self.report,30)['status'],'REVIEW_REQUIRED')
    def test_audit_findings(self):
        audit=self.report['checks']['web']['dependency_audit']; audit['vulnerabilities'].update(high=1,total=1); audit['exit_code']=1
        self.assertEqual(audit_state(audit)[0],'HIGH_OR_CRITICAL_FINDINGS'); self.assertEqual(make_candidate(self.out,self.report,30)['status'],'REVIEW_REQUIRED')
    def test_audit_inconsistent(self):
        audit=self.report['checks']['web']['dependency_audit']; audit['vulnerabilities']['total']=3
        self.assertEqual(audit_state(audit)[0],'INCONSISTENT')
    def test_missing_workflow_cannot_pass(self):
        self.report['ci']['workflows'].pop(EXPECTED_WORKFLOWS[0]); self.assertEqual(make_candidate(self.out,self.report,30)['status'],'REVIEW_REQUIRED')
    def test_second_candidate_does_not_overwrite(self):
        make_candidate(self.out,self.report,30)
        with self.assertRaisesRegex(ValueError,'already exists'): make_candidate(self.out,self.report,30)
