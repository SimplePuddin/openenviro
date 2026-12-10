"""Standard-library regression for the new evidence and artifact checks."""
import base64, io, json, tarfile, tempfile, unittest
from pathlib import Path
from quality import check_shell, check_npm_archive, node_count, safe_name, sha, BASE_TS

class GateTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.root=Path(self.tmp.name); self.dist=self.root/'dist'; self.dist.mkdir()
        self.template=self.root/'worker.txt'; self.template.write_bytes(b'const SHELL = /*__OE_SHELL__*/null;\r\n')
        self.files={'index.html':b'<link rel="manifest" href="/openenviro/manifest.webmanifest"><script src="/openenviro/assets/app.js"></script>', 'manifest.webmanifest':b'{}','icons/icon-192.png':b'icon1','icons/icon-512.png':b'icon2','templates/population.csv':b'year,population','templates/population.xlsx':b'xlsx','license.txt':b'Interim rights notice','assets/app.js':b'export {}'}
        self.make_shell()
    def tearDown(self): self.tmp.cleanup()
    def make_shell(self):
        for n,b in self.files.items(): p=self.dist/n;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
        entries=[{'path':n,'sha256':sha(b),'size':len(b)} for n,b in sorted(self.files.items())]
        compact=lambda v:json.dumps(v,separators=(',',':'),ensure_ascii=False)
        raw=self.template.read_bytes().decode(); manifest={'version':sha((compact(entries)+'\n'+raw).encode())[:32],'entries':entries}
        (self.dist/'openenviro-shell.json').write_text(json.dumps(manifest));(self.dist/'sw.js').write_bytes(raw.replace('/*__OE_SHELL__*/null',compact([manifest['version'],[[e['path'],base64.b64encode(bytes.fromhex(e['sha256'])).decode('ascii'),e['size']] for e in entries]])).encode())
    def test_valid_shell(self): self.assertEqual(check_shell(self.dist,self.template)['files'],len(self.files))
    def test_tamper(self):
        (self.dist/'assets/app.js').write_bytes(b'tampered')
        with self.assertRaisesRegex(ValueError,'hash or size'): check_shell(self.dist,self.template)
    def test_extra_file(self):
        (self.dist/'extra.txt').write_text('extra')
        with self.assertRaisesRegex(ValueError,'complete web build'): check_shell(self.dist,self.template)
    def test_missing_file(self):
        (self.dist/'assets/app.js').unlink()
        with self.assertRaisesRegex(ValueError,'Missing'): check_shell(self.dist,self.template)
    def test_missing_rights_notice(self):
        self.files.pop('license.txt'); (self.dist/'license.txt').unlink(); self.make_shell()
        with self.assertRaisesRegex(ValueError,'Missing distribution asset: license.txt'): check_shell(self.dist,self.template)
    def test_wrong_base(self):
        self.files['index.html']=b'<script src="/assets/app.js"></script>'; self.make_shell()
        with self.assertRaisesRegex(ValueError,'base path'): check_shell(self.dist,self.template)
    def test_remote_script(self):
        self.files['index.html']=b'<script src="https://example.org/app.js"></script>'; self.make_shell()
        with self.assertRaisesRegex(ValueError,'Remote index asset'): check_shell(self.dist,self.template)
    def test_worker_drift(self):
        (self.dist/'sw.js').write_text('tamper')
        with self.assertRaisesRegex(ValueError,'Worker contents'): check_shell(self.dist,self.template)
    def test_worker_digest_drift(self):
        manifest=json.loads((self.dist/'openenviro-shell.json').read_text());digest=base64.b64encode(bytes.fromhex(manifest['entries'][0]['sha256'])).decode('ascii');p=self.dist/'sw.js';old=p.read_bytes();replacement=('A' if digest[0]!='A' else 'B')+digest[1:];self.assertIn(digest.encode(),old);p.write_bytes(old.replace(digest.encode(),replacement.encode(),1))
        with self.assertRaisesRegex(ValueError,'Worker contents'): check_shell(self.dist,self.template)
    def test_duplicate(self):
        p=self.dist/'openenviro-shell.json'; m=json.loads(p.read_text()); m['entries'].append(m['entries'][0]);p.write_text(json.dumps(m))
        with self.assertRaisesRegex(ValueError,'Duplicate'): check_shell(self.dist,self.template)
    def test_path_traversal(self):
        for n in ('../foo','/foo','a/../b','a\\b','.env','a//b','C:/x'):
            self.assertFalse(safe_name(n),n)
    def test_valid_tap(self): self.assertEqual(node_count(self.tap()),BASE_TS)
    def tap(self,tests=BASE_TS,passed=BASE_TS,fail=0,skip=0): return f'# tests {tests}\n# pass {passed}\n# fail {fail}\n# cancelled 0\n# skipped {skip}\n# todo 0\n'
    def test_skip_and_fail(self):
        for t in (self.tap(skip=1),self.tap(passed=BASE_TS-1,fail=1),self.tap(tests=BASE_TS-1,passed=BASE_TS-1)):
            with self.assertRaises(ValueError): node_count(t)
    def test_duplicate_tap_summary(self):
        with self.assertRaises(ValueError): node_count(self.tap()*2)
    def archive(self, *, extra=None, meta=None, license=b'MIT'):
        d={'name':'@simplepuddin/openenviro-core','version':'0.1.0-alpha.1','type':'module','private':True,'license':'SEE LICENSE IN LICENSE','exports':{'.':{'types':'./dist/index.d.ts','import':'./dist/index.js'}}}
        d.update(meta or {})
        files={'package/package.json':json.dumps(d).encode(),'package/LICENSE':license,'package/README.md':b'# Test','package/API.json':b'[]','package/dist/index.d.ts':b'export {}','package/dist/index.js':b'export {}'}
        files.update(extra or {}); path=self.root/'test.tgz'
        with tarfile.open(path,'w:gz') as t:
            for n,b in files.items(): i=tarfile.TarInfo(n);i.size=len(b);t.addfile(i,io.BytesIO(b))
        return path
    def test_valid_npm(self): self.assertEqual(check_npm_archive(self.archive(),b'MIT')['type'],'module')
    def test_npm_secret_rejected(self):
        with self.assertRaises(ValueError): check_npm_archive(self.archive(extra={'package/.env':b'secret'}),b'MIT')
    def test_npm_traversal_rejected(self):
        with self.assertRaises(ValueError): check_npm_archive(self.archive(extra={'package/../bad':b'x'}),b'MIT')
    def test_npm_script_rejected(self):
        with self.assertRaisesRegex(ValueError,'dependency or script'): check_npm_archive(self.archive(meta={'scripts':{'postinstall':'echo x'}}),b'MIT')
    def test_npm_missing_export(self):
        with self.assertRaisesRegex(ValueError,'Missing exported'): check_npm_archive(self.archive(meta={'exports':{'.':{'import':'./dist/missing.js'}}}),b'MIT')
    def test_npm_legacy_metadata_rejected(self):
        with self.assertRaisesRegex(ValueError,'npm metadata'): check_npm_archive(self.archive(meta={'license':'MIT'}),b'MIT')
    def test_npm_nonprivate_metadata_rejected(self):
        with self.assertRaisesRegex(ValueError,'npm metadata'): check_npm_archive(self.archive(meta={'private':False}),b'MIT')
    def test_npm_license(self):
        with self.assertRaisesRegex(ValueError,'license mismatch'): check_npm_archive(self.archive(license=b'wrong'),b'MIT')

class RemoteGateTests(unittest.TestCase):
    def test_exact_commit_and_event(self):
        from remote_gate import evaluate_runs, EXPECTED_WORKFLOWS
        sha='a'*40
        runs=[{'name':name,'head_sha':sha,'event':'push','head_branch':'main','status':'completed','conclusion':'success','run_number':1,'id':i} for i,name in enumerate(EXPECTED_WORKFLOWS)]
        runs.append({**runs[0],'head_sha':'b'*40,'conclusion':'failure','run_number':2})
        runs.append({**runs[0],'event':'pull_request','conclusion':'failure','run_number':3})
        self.assertEqual({v['status'] for v in evaluate_runs(runs,sha).values()},{'PASS'})
    def test_triggered_python_is_separate_exact_branch_gate(self):
        from remote_gate import evaluate_runs
        sha='a'*64; branch='candidate/pr25-rights'
        python={'name':'Python SDK','head_sha':sha,'event':'push','head_branch':branch,'status':'completed','conclusion':'success','run_number':1,'id':7}
        self.assertEqual(evaluate_runs([python],sha,branch,workflows=('Python SDK',))['Python SDK']['status'],'PASS')
        self.assertEqual(evaluate_runs([python],sha,'main',workflows=('Python SDK',))['Python SDK']['status'],'MISSING')
        self.assertEqual(evaluate_runs([{**python,'conclusion':'failure'}],sha,branch,workflows=('Python SDK',))['Python SDK']['status'],'FAIL')
        with self.assertRaises(ValueError): evaluate_runs([python],sha,branch,workflows=('untrusted',))
    def test_newer_failed_attempt_wins(self):
        from remote_gate import evaluate_runs, EXPECTED_WORKFLOWS
        sha='a'*40
        run={'name':EXPECTED_WORKFLOWS[0],'head_sha':sha,'event':'push','head_branch':'main','status':'completed','conclusion':'success','run_number':5,'run_attempt':1}
        data=evaluate_runs([run,{**run,'run_attempt':2,'conclusion':'failure'}],sha)
        self.assertEqual(data[EXPECTED_WORKFLOWS[0]]['status'],'FAIL')
        self.assertEqual(data[EXPECTED_WORKFLOWS[1]]['status'],'MISSING')

if __name__=='__main__': unittest.main()
