"""Fail closed on incomplete or substituted detached contract test evidence."""
from importlib.util import spec_from_file_location, module_from_spec
from pathlib import Path
import unittest

spec=spec_from_file_location("unified_gate",Path(__file__).resolve().parents[1]/"unified/gate.py")
gate=module_from_spec(spec);spec.loader.exec_module(gate)

class TestUnifiedGate(unittest.TestCase):
    def fixture(self):
        return b"TAP version 13\nok 1 - alpha\nok 2 - beta\n1..2\n# tests 2\n# suites 0\n# pass 2\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n"
    def test_exact_names_and_crlf(self):
        self.assertEqual(gate.tap_names(self.fixture(),["beta","alpha"]),2)
        self.assertEqual(gate.tap_names(self.fixture().replace(b"\n",b"\r\n"),["alpha","beta"]),2)
    def test_reject_substitution_or_skip(self):
        for raw in (self.fixture().replace(b"beta",b"other"),self.fixture().replace(b"beta",b"beta # SKIP"),self.fixture().replace(b"ok 2",b"ok 1"),self.fixture().replace(b"# skipped 0",b"# skipped 1")):
            with self.subTest(raw=raw),self.assertRaises(ValueError):gate.tap_names(raw,["alpha","beta"])
    def test_reject_missing_and_failed_summary(self):
        for raw in (self.fixture()[:-9],self.fixture().replace(b"# fail 0",b"# fail 1"),self.fixture()+b"# pass 2\n",self.fixture()+b"Bail out!\n"):
            with self.subTest(raw=raw),self.assertRaises(ValueError):gate.tap_names(raw,["alpha","beta"])

# Exercise the actual unittest result recorder, not a simulated transcript.
import copy
import io
import json

report_spec=spec_from_file_location('optimizer_report',Path(__file__).resolve().parents[1]/'unified/optimizer_report.py')
reporter=module_from_spec(report_spec);report_spec.loader.exec_module(reporter)

class TestOptimizerIdentityEvidence(unittest.TestCase):
    def run_fixture(self, kind='pass'):
        class Fixture(unittest.TestCase):
            def test_alpha(self):
                pass
            def test_beta(self):
                pass
        if kind=='fail':
            Fixture.test_beta=lambda s:s.fail('failure')
        elif kind=='error':
            def err(s): raise RuntimeError('error')
            Fixture.test_beta=err
        elif kind=='skip':
            Fixture.test_beta=unittest.skip('skip')(Fixture.test_beta)
        elif kind=='expectedFailure':
            Fixture.test_beta=unittest.expectedFailure(lambda s:s.fail('expected failure'))
        elif kind=='unexpectedSuccess':
            Fixture.test_beta=unittest.expectedFailure(Fixture.test_beta)
        elif kind=='subtest':
            def sub(s):
                with s.subTest(i=1): s.fail('failed subtest')
            Fixture.test_beta=sub
        elif kind=='setup':
            def setup(cls): raise RuntimeError('setup failure')
            Fixture.setUpClass=classmethod(setup)
        suite=unittest.defaultTestLoader.loadTestsFromTestCase(Fixture)
        ids=[t.id() for t in suite]
        result=reporter.run_suite(suite,io.StringIO())
        return result,ids
    def test_real_result_and_json_line_endings(self):
        result,ids=self.run_fixture()
        for end in ('\n','\r\n'):
            raw=(json.dumps(result,indent=2).replace('\n',end)+end).encode('utf-8')
            self.assertEqual(gate.optimizer_identities(raw,ids),2)
        self.assertEqual(len(gate.PYTHON_NAMES),9)
    def test_all_nonpassing_unittest_outcomes_rejected(self):
        for kind in ('fail','error','skip','expectedFailure','unexpectedSuccess','subtest','setup'):
            with self.subTest(kind=kind):
                row,ids=self.run_fixture(kind)
                self.assertEqual(row['status'],'FAIL')
                with self.assertRaises(ValueError):gate.optimizer_identities(json.dumps(row).encode(),ids)
    def test_missing_substituted_duplicate_or_forged_results_rejected(self):
        original,ids=self.run_fixture()
        for mutation in ('started','passed','substitution','duplicate','count','boolCount','status','skipped','stopped','extra','boolError'):
            with self.subTest(mutation=mutation):
                row=copy.deepcopy(original)
                if mutation in ('started','passed'):row[mutation].pop()
                elif mutation=='substitution':row['started'][1]=row['passed'][1]='other.test'
                elif mutation=='duplicate':row['started'][1]=row['passed'][1]=ids[0]
                elif mutation=='count':row['testsRun']=1
                elif mutation=='boolCount':row['testsRun']=True
                elif mutation=='status':row['status']='FAIL'
                elif mutation=='skipped':row['counts']['skipped']=1
                elif mutation=='stopped':row['stopped']=True
                elif mutation=='extra':row['extra']=True
                elif mutation=='boolError':row['counts']['errors']=False
                with self.assertRaises(ValueError):gate.optimizer_identities(json.dumps(row).encode(),ids)
        duplicate=json.dumps(original).replace('"status": "PASS"','"status": "FAIL", "status": "PASS"')
        with self.assertRaises(ValueError):gate.optimizer_identities(duplicate.encode(),ids)
    def test_reject_empty_suite_and_duplicate_executions(self):
        class Fixture(unittest.TestCase):
            def test_a(self):pass
        for suite in (unittest.TestSuite(),unittest.TestSuite([Fixture('test_a'),Fixture('test_a')])):
            row=reporter.run_suite(suite,io.StringIO())
            self.assertEqual(row['status'],'FAIL')
