"""Adversarial fixtures plus actual two-reporter Node executions."""
from __future__ import annotations
import copy
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

from core_test_evidence import (MANIFEST,REPORTER,canonical,evaluate,identity_inventory,run_core,tap_check,tracked_test_files,verify)

ROOT=Path(__file__).resolve().parents[2]


def make_repo(base):
    root=base/'repo';root.mkdir();(root/'packages/core/tests').mkdir(parents=True);(root/'tools/development').mkdir(parents=True)
    def git(*args):return subprocess.check_output(['git',*args],cwd=root,stderr=subprocess.STDOUT,timeout=30)
    git('init','--object-format=sha256','-b','main');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','commit.gpgsign','false');git('config','core.autocrlf','false')
    (root/REPORTER).write_bytes((ROOT/REPORTER).read_bytes())
    (root/'packages/core/tests/a.test.ts').write_text("import {describe,it,test} from 'node:test';\ndescribe('outer',()=>{it('same',()=>{});describe('inner',()=>it('same',()=>{}));it('same',()=>{});});\ntest('literal # \\\\ tab\\t new\\nline',()=>{});\n",encoding='utf-8')
    (root/'packages/core/tests/b.test.ts').write_text("import {test} from 'node:test'; test('same',()=>{});\n",encoding='utf-8')
    git('add','.');git('commit','-qm','fixture cases')
    # Establish fixture's independently specified identities, not from its result.
    inv={'schemaVersion':1,'scope':'NODE_CORE_TEST_IDENTITIES','files':{
        'packages/core/tests/a.test.ts':sorted([
            ['suite',[['outer',1]]],['suite',[['outer',1],['inner',1]]],
            ['test',[['outer',1],['same',1]]],['test',[['outer',1],['same',2]]],
            ['test',[['outer',1],['inner',1],['same',1]]],['test',[['literal # \\ tab\t new\nline',1]]]],key=canonical),
        'packages/core/tests/b.test.ts':[['test',[['same',1]]]]},'sourceBlobs':tracked_test_files(root)}
    (root/MANIFEST).write_bytes(canonical(inv));git('add',MANIFEST);git('commit','-qm','reviewed fixture inventory')
    return root,git


class CoreIdentityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=tempfile.TemporaryDirectory(prefix='oe core identity ');cls.base=Path(cls.tmp.name);cls.root,_=make_repo(cls.base)
        cls.tap=cls.base/'actual.tap';cls.events=cls.base/'actual.jsonl';cls.report=cls.base/'report.json'
        cls.result=run_core(cls.root,cls.tap,cls.events,cls.report,workers=2)
        cls.raw=cls.events.read_bytes();cls.tap_raw=cls.tap.read_bytes()
        cls.rows=[json.loads(x) for x in cls.raw.splitlines()]
    @classmethod
    def tearDownClass(cls):cls.tmp.cleanup()
    def test_real_hierarchical_duplicate_names_and_crlf(self):
        r=verify(self.root,self.tap,self.events,self.report);self.assertEqual((r['tests'],r['suites'],r['files']),(5,2,2))
        inv,total,rows=identity_inventory(self.raw);self.assertEqual(tap_check(self.tap_raw.replace(b'\n',b'\r\n'),total,rows),5)
        self.assertIn(['test',[['outer',1],['same',2]]],inv['files']['packages/core/tests/a.test.ts'])
    def test_summary_only_and_truncated_tap_rejected(self):
        _,total,rows=identity_inventory(self.raw)
        for bad in (b'# tests 5\n# pass 5\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n',self.tap_raw.replace(b'ok 1 - same',b'ok 1 - wrong',1),self.tap_raw.replace(b'    ok 1 - same',b'    # erased',1),self.tap_raw+b'\n# tests 5\n'):
            with self.subTest(bad=bad[:50]),self.assertRaises(ValueError):tap_check(bad,total,rows)
    def test_partial_missing_duplicate_and_negative_event_refused(self):
        for bad in (self.raw[:-1],b'\n'.join(self.raw.splitlines()[:-1])+b'\n',self.raw+self.raw,self.raw.replace(b'"event":"pass"',b'"event":"fail"',1),self.raw.replace(b'"skip":false',b'"skip":true',1),self.raw.replace(b'"number":1',b'"number":2',1),self.raw.replace(b'"event":"start"',b'"event":"start","event":"start"',1)):
            with self.subTest(bad=bad[:50]),self.assertRaises(ValueError):identity_inventory(bad)
    def test_same_count_different_case_identity_fails(self):
        path=self.base/'changed.jsonl';tap=self.base/'changed.tap'
        changed=self.raw.replace(b'"name":"same"',b'"name":"else"')
        path.write_bytes(changed);tap.write_bytes(self.tap_raw.replace(b' - same',b' - else'))
        with self.assertRaisesRegex(ValueError,'inventory mismatch'):evaluate(self.root,tap,path)
    def test_same_test_names_changed_source_blob_fails(self):
        with tempfile.TemporaryDirectory(prefix='oe-assertion-change-') as tmp:
            root,git=make_repo(Path(tmp));p=root/'packages/core/tests/b.test.ts';p.write_text(p.read_text().replace('()=>{}','()=>{ void 1; }'),encoding='utf-8');git('add','.');git('commit','-qm','same name changed assertion')
            with self.assertRaisesRegex(ValueError,'inventory mismatch'):evaluate(root,self.tap,self.events)
    def test_report_stale_source_or_digest_refused(self):
        tampered=self.base/'tampered.json';r=copy.deepcopy(self.result);r['commit']='0'*64;tampered.write_bytes(canonical(r))
        with self.assertRaisesRegex(ValueError,'report differs'):verify(self.root,self.tap,self.events,tampered)
        r=copy.deepcopy(self.result);r['tapSha256']='0'*64;tampered.write_bytes(canonical(r))
        with self.assertRaisesRegex(ValueError,'report differs'):verify(self.root,self.tap,self.events,tampered)
    def test_existing_output_cannot_be_reused_as_fresh(self):
        with self.assertRaisesRegex(ValueError,'new distinct'):run_core(self.root,self.tap,self.events,self.report)
    def test_coverage_reporter_preserves_case_identity(self):
        with tempfile.TemporaryDirectory(prefix='oe-coverage-') as tmp:
            base=Path(tmp);root,_=make_repo(base)
            result=run_core(root,base/'coverage.tap',base/'events.jsonl',base/'identity.json',coverage=True,workers=2)
            self.assertEqual((result['tests'],result['suites'],result['identitySha256']),(5,2,self.result['identitySha256']))
            self.assertEqual(verify(root,base/'coverage.tap',base/'events.jsonl',base/'identity.json'),result)
            self.assertIn(b'# start of coverage report',(base/'coverage.tap').read_bytes())
    def test_committed_inventory_has_all_current_files_and_exact_blobs(self):
        # The repository's real tests must be reviewed in the manifest. This
        # check runs before the long suite, even on Windows development tooling.
        m=json.loads((ROOT/MANIFEST).read_bytes());self.assertEqual(m['sourceBlobs'],tracked_test_files(ROOT));self.assertEqual(set(m['files']),set(m['sourceBlobs']))
        self.assertGreaterEqual(sum(sum(r[0]=='test' for r in rows) for rows in m['files'].values()),3732)
