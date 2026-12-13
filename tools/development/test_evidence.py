"""Independent evidence protocol tests; local bare Git remotes only."""
import copy
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

from evidence import (BRANCH, SCIENCE, WORKFLOWS, blob_hash, browser_count, canonical, ci_receipt, gtext, inventory, native_receipt, oid, publish_native, remote_tip, safe_path, sha, source_snapshot, tap_count, validate_native)


def tap(n=3):
    return 'TAP version 13\n'+''.join(f'ok {i} - fixture {i}\n' for i in range(1,n+1))+f'1..{n}\n# tests {n}\n# suites 0\n# pass {n}\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 1\n'


def receipt_inputs():
    suites = {k: {field:n,'passed':n,'failed':0,'skipped':0} for k,field,n in [('unit','tests',538),('cli','cases',61),('mcp','cases',35),('installed','cases',482),('skill','checks',73)]}
    shell = '1'*32
    gates = {'status':'PASS','quality':{'web':{'typescript_tests':3639,'browser':'PASS','browser_checks':227,'shell':{'version':shell,'files':91}},'python_candidate':{'source_tests':436,'installed_tests':436},'npm_candidate':{'entry_points':47}},'connect':copy.deepcopy(suites)}
    connect = {'status':'PASS','suites':suites,'toolNames':[str(i) for i in range(18)],'privateFixture':'must never escape'}
    ci = {'status':'PASS','workflows':{n:{'id':i+1,'status':'PASS','conclusion':'success'} for i,n in enumerate(WORKFLOWS)}}
    pages = {'status':'PASS','version':shell,'local_byte_match':True,'assets_verified':92}
    return gates,connect,ci,pages


class ProtocolTests(unittest.TestCase):
    def test_tap_strict(self):
        self.assertEqual(tap_count(tap()),3)
        for bad in (tap().replace('# pass 3','# pass 2'),tap().replace('# skipped 0','# skipped 1'),tap()+tap(),tap().replace('# todo 0',''),tap(0), '# tests 3\n# pass 3\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n'):
            with self.assertRaises(ValueError):tap_count(bad)
    def test_browser_strict(self):
        line='OPENENVIRO BROWSER GATE PASS: 227 checks; 0 responsive audit warning(s).'
        self.assertEqual(browser_count(line),227)
        for bad in ('',line+'\n'+line,line.replace('0 responsive','1 responsive'),line.replace('227 checks','0 checks')):
            with self.assertRaises(ValueError):browser_count(bad)
    def test_browser_raw_windows_and_mixed_newlines(self):
        line='OPENENVIRO BROWSER GATE PASS: 236 checks; 0 responsive audit warning(s).'
        for raw in (line+'\r\n', 'PASS: earlier\r\n'+line+'\n', 'PASS: earlier\n'+line+'\r\n'):
            self.assertEqual(browser_count(raw.encode('utf-8').decode('utf-8')),236)
    def test_browser_ambiguous_windows_and_failure(self):
        line='OPENENVIRO BROWSER GATE PASS: 236 checks; 0 responsive audit warning(s).'
        for raw in (line+'\r\n'+line+'\r\n',line+'\r\nOPENENVIRO BROWSER GATE PASS: malformed',line.replace('0 responsive','1 responsive')+'\r\n',line+'\r\nOPENENVIRO BROWSER GATE FAILED: later failure',line+'\r',line+'  \r\n'):
            with self.assertRaises(ValueError):browser_count(raw)
    def test_paths_and_ids(self):
        for name in ('../bad','/abs','x/../y','.git/config','a\\b','C:bad','a//b','a/./b','a\x00b',''):
            with self.assertRaises(ValueError):safe_path(name)
        for value in (None,True,'G'*64,'a'*63,'a'*41):
            with self.assertRaises(ValueError):oid(value)
    def test_native_allowlist(self):
        r=native_receipt('a'*64,'b'*64,*receipt_inputs())
        self.assertNotIn(b'privateFixture',canonical(r))
        self.assertEqual(r['scientific'],SCIENCE)
        self.assertEqual(validate_native(r),r)
    def test_rejects_extra_fields_and_wrong_counts(self):
        base=native_receipt('a'*64,'b'*64,*receipt_inputs())
        for mut in (lambda r:r.update(log='secret'),lambda r:r['quality'].update(typescriptTests=True),lambda r:r['quality'].update(typescriptTests=3638),lambda r:r['quality'].update(responsiveWarnings=1),lambda r:r['pages'].update(localByteMatch=False),lambda r:r['pages'].update(path='secret'),lambda r:r['ci'][WORKFLOWS[0]].update(conclusion='failure'),lambda r:r['ci'][WORKFLOWS[0]].update(runId='42'),lambda r:r['scientific'].update(stable='PASS'),lambda r:r.update(schemaVersion=True),lambda r:r.update(tree='b'*40)):
            value=copy.deepcopy(base);mut(value)
            with self.assertRaises(ValueError):validate_native(value)
    def test_rejects_inconsistent_native_inputs(self):
        for mut in (lambda g,c,i,p:g.update(status='FAIL'),lambda g,c,i,p:c['suites']['unit'].update(failed=1),lambda g,c,i,p:i['workflows'].pop(WORKFLOWS[0]),lambda g,c,i,p:p.update(assets_verified=91),lambda g,c,i,p:p.update(version='2'*32),lambda g,c,i,p:p.update(local_byte_match=False)):
            args=receipt_inputs();mut(*args)
            with self.assertRaises(ValueError):native_receipt('a'*64,'b'*64,*args)


class GitTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(prefix='oe-dev-test-'); self.base=Path(self.tmp.name);self.root=self.base/'repo';self.root.mkdir();self.remote=self.base/'remote.git'
        gtext(self.root,'init','--object-format=sha256','-b','main')
        gtext(self.root,'config','user.name','Fixture Maintainer')
        gtext(self.root,'config','user.email','fixture@example.invalid')
        gtext(self.root,'config','commit.gpgsign','false')
        gtext(self.root,'config','core.autocrlf','false')
        (self.root/'a.txt').write_bytes(b'committed\n');(self.root/'tools').mkdir();(self.root/'tools'/'run.sh').write_bytes(b'#!/bin/sh\n')
        gtext(self.root,'add','.');gtext(self.root,'update-index','--chmod=+x','tools/run.sh');gtext(self.root,'commit','-m','Initial fixture')
        self.head=gtext(self.root,'rev-parse','HEAD');self.tree=gtext(self.root,'rev-parse','HEAD^{tree}')
        gtext(self.base,'init','--bare','--object-format=sha256','-b','main',self.remote);gtext(self.root,'remote','add','origin',self.remote);gtext(self.root,'push','origin','main')
    def tearDown(self):self.tmp.cleanup()
    def receipt(self):return native_receipt(self.head,self.tree,*receipt_inputs())
    def test_snapshot_exact_dirty_exclusion_and_modes(self):
        (self.root/'a.txt').write_bytes(b'local edit\n');(self.root/'private.txt').write_bytes(b'not committed')
        out=self.base/'snapshot';value=source_snapshot(self.root,self.head,out)
        self.assertEqual(value['tree'],self.tree);self.assertEqual(value['sourceCount'],2);self.assertEqual(value['sourceSha256'],sha((out/'source.zip').read_bytes()))
        with zipfile.ZipFile(out/'source.zip') as z:
            self.assertEqual(set(z.namelist()),{'a.txt','tools/run.sh'});self.assertEqual(z.read('a.txt'),b'committed\n');self.assertEqual(z.getinfo('tools/run.sh').external_attr>>16,0o100755)
        self.assertEqual(json.loads((out/'source-inventory.json').read_bytes()),inventory(self.root,self.head))
    def test_snapshot_deterministic_and_wrong_head(self):
        a=source_snapshot(self.root,self.head,self.base/'one');b=source_snapshot(self.root,self.head,self.base/'two');self.assertEqual(a,b)
        with self.assertRaises(ValueError):source_snapshot(self.root,'0'*64,self.base/'bad')
        with self.assertRaises(ValueError):source_snapshot(self.root,self.head,self.root/'out')
    def test_ci_scope_and_no_logs(self):
        from test_core_test_evidence import make_repo
        from core_test_evidence import run_core
        base=self.base/'core-fixture';base.mkdir();root,git=make_repo(base)
        d=root/'apps/web/dist';d.mkdir(parents=True);(d/'openenviro-shell.json').write_text(json.dumps({'version':'2'*32}));git('add','.');git('commit','-qm','fixture shell')
        head=git('rev-parse','HEAD').decode().strip();ts=base/'ts.tap';events=base/'events.jsonl';identity=base/'identity.json';br=base/'browser.log'
        result=run_core(root,ts,events,identity,workers=2)
        br.write_text('PRIVATE LOG LINE\nOPENENVIRO BROWSER GATE PASS: 227 checks; 0 responsive audit warning(s).\n')
        out=base/'handoff';r=ci_receipt(root,head,ts,br,out,events=events,identity_report=identity)
        self.assertEqual(set(p.name for p in out.iterdir()),{'source.zip','source-inventory.json','receipt.json'});self.assertEqual(r['nativeAcceptance'],'NOT_ASSERTED');self.assertEqual(r['typescriptTests'],5);self.assertEqual(json.loads(identity.read_bytes()),result);self.assertNotIn(b'PRIVATE',(out/'receipt.json').read_bytes())
    def test_ci_rejects_bad_log_before_writing(self):
        ts=self.base/'ts';br=self.base/'br';ts.write_text(tap());br.write_text('fail')
        with self.assertRaises(ValueError):ci_receipt(self.root,self.head,ts,br,self.base/'out',events=self.base/'missing',identity_report=self.base/'identity')
        self.assertFalse((self.base/'out').exists())
    def test_snapshot_ignores_crlf_export_conversion_and_keeps_duplicate_blobs(self):
        (self.root/'.gitattributes').write_bytes(b'*.txt text eol=crlf\n');(self.root/'duplicate.txt').write_bytes(b'committed\n');(self.root/'empty.txt').write_bytes(b'')
        gtext(self.root,'add','.');gtext(self.root,'commit','-m','CRLF archive fixture');head=gtext(self.root,'rev-parse','HEAD')
        out=self.base/'crlf';r=source_snapshot(self.root,head,out)
        with zipfile.ZipFile(out/'source.zip') as z:
            self.assertEqual(z.read('a.txt'),b'committed\n');self.assertEqual(z.read('duplicate.txt'),b'committed\n');self.assertEqual(z.read('empty.txt'),b'')
        inv=json.loads((out/'source-inventory.json').read_bytes());self.assertEqual(inv['a.txt']['oid'],inv['duplicate.txt']['oid']);self.assertEqual(r['tree'],gtext(self.root,'rev-parse','HEAD^{tree}'))
    def test_native_branch_is_separate_and_idempotent(self):
        before=gtext(self.root,'status','--porcelain');r=self.receipt();self.assertEqual(publish_native(self.root,r),'PUBLISHED');first=remote_tip(self.root,BRANCH);self.assertIsNotNone(first)
        self.assertEqual(remote_tip(self.root,'refs/heads/main'),self.head);self.assertEqual(gtext(self.root,'rev-parse','HEAD'),self.head);self.assertEqual(gtext(self.root,'status','--porcelain'),before)
        self.assertEqual(list(inventory(self.root,first)),[f'receipts/{self.head}.json']);self.assertEqual(json.loads(gtext(self.root,'show',f'{first}:receipts/{self.head}.json')),r)
        self.assertEqual(publish_native(self.root,r),'ALREADY_PUBLISHED');self.assertEqual(remote_tip(self.root,BRANCH),first)
    def test_append_new_commit_no_overwrite(self):
        publish_native(self.root,self.receipt());first=remote_tip(self.root,BRANCH);old=self.head
        (self.root/'a.txt').write_bytes(b'second\n');gtext(self.root,'add','a.txt');gtext(self.root,'commit','-m','Next fixture');self.head=gtext(self.root,'rev-parse','HEAD');self.tree=gtext(self.root,'rev-parse','HEAD^{tree}');gtext(self.root,'push','origin','main')
        self.assertEqual(publish_native(self.root,self.receipt()),'PUBLISHED');second=remote_tip(self.root,BRANCH);self.assertEqual(gtext(self.root,'rev-parse',second+'^'),first);self.assertEqual(set(inventory(self.root,second)),{f'receipts/{old}.json',f'receipts/{self.head}.json'})
    def test_conflicting_receipt_refused(self):
        r=self.receipt();publish_native(self.root,r);first=remote_tip(self.root,BRANCH);r['quality']['typescriptTests']+=1
        with self.assertRaises(ValueError):publish_native(self.root,r)
        self.assertEqual(remote_tip(self.root,BRANCH),first)
    def test_wrong_source_refused(self):
        r=self.receipt();r['tree']='0'*64
        with self.assertRaises(ValueError):publish_native(self.root,r)
        self.assertIsNone(remote_tip(self.root,BRANCH))
    def test_unrelated_existing_branch_not_touched(self):
        gtext(self.root,'push','origin',self.head+':'+BRANCH);prior=remote_tip(self.root,BRANCH)
        with self.assertRaises(ValueError):publish_native(self.root,self.receipt())
        self.assertEqual(remote_tip(self.root,BRANCH),prior)
    def test_remote_main_moved_refused(self):
        r=self.receipt();(self.root/'a.txt').write_bytes(b'other\n');gtext(self.root,'add','a.txt');gtext(self.root,'commit','-m','Other');gtext(self.root,'push','origin','main');gtext(self.root,'checkout','--detach',self.head)
        with self.assertRaises(ValueError):publish_native(self.root,r)
        self.assertIsNone(remote_tip(self.root,BRANCH))


if __name__=='__main__':unittest.main()
