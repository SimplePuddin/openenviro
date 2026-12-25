"""Exercise the bounded protocol pair with real child processes and TAP."""
import importlib.util
import tempfile
import unittest
from pathlib import Path
import hashlib
from contextlib import redirect_stdout
import io
import json
from unittest.mock import patch

ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('connect_verification',ROOT/'tools/connect/verify.py')
verify=importlib.util.module_from_spec(spec);spec.loader.exec_module(verify)

class PairTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.base=Path(self.tmp.name);self.repo=self.base/'repo';self.repo.mkdir()
        (self.repo/'tools/connect').mkdir(parents=True)
        (self.repo/'tools/connect/deny_net.mjs').write_text('export {};',encoding='utf-8')
        folder=self.repo/'packages/connect/tests';folder.mkdir(parents=True)
        for kind,n in [('cli',67),('mcp',43)]:
            (folder/(kind+'.test.mjs')).write_text("import test from 'node:test';\nfor(let i=0;i<"+str(n)+";i++)test('case '+i,()=>{});",encoding='utf-8')
    def verifier(self,label,workers):
        output=self.base/label;output.mkdir()
        with patch.object(verify,'worker_budget',return_value=workers):
            verifier=verify.Verifier(self.repo,output,self.base,serial=workers==1)
        # The miniature fixture has its own independent expected inventory.
        for kind,n in [('cli',67),('mcp',43)]:
            names=''.join(sorted('case '+str(i)+'\n' for i in range(n)))
            verifier.inventory['source-'+kind+'-tests']={
                'tests':n,'namesSha256':hashlib.sha256(names.encode()).hexdigest()}
        return verifier
    def test_serial_and_parallel_preserve_exact_case_counts_and_logs(self):
        for workers in (1,2):
            v=self.verifier('w'+str(workers),workers)
            cli,mcp=v.paired_protocol_tests('source',v.runtime_env)
            self.assertEqual((cli['tests'],mcp['tests']),(67,43))
            self.assertEqual(v.report['parallelGroups'][0]['workers'],workers)
            self.assertEqual({e['command'] for e in v.report['events']},{'source-cli-tests','source-mcp-tests'})
            self.assertTrue(all(e['runtimeNetworkDenied'] for e in v.report['events']))
            self.assertTrue(all((v.output/e['stdout']).is_file() for e in v.report['events']))
    def test_failed_or_incomplete_pair_cannot_pass(self):
        (self.repo/'packages/connect/tests/mcp.test.mjs').write_text("import test from 'node:test';test('only one',()=>{});",encoding='utf-8')
        v=self.verifier('partial',2)
        with redirect_stdout(io.StringIO()), self.assertRaises(verify.GateFailure):v.paired_protocol_tests('source',v.runtime_env)
        self.assertEqual(v.report['parallelGroups'],[])
        self.assertEqual(v.current_step,'source-protocol-pair')

    def test_same_count_different_identity_is_rejected(self):
        path=self.repo/'packages/connect/tests/cli.test.mjs'
        path.write_text(path.read_text().replace("'case '","'different '"))
        v=self.verifier('wrong',2)
        with redirect_stdout(io.StringIO()), self.assertRaisesRegex(verify.GateFailure, 'identities'):
            v.paired_protocol_tests('source',v.runtime_env)
        self.assertEqual(v.report['workGroups'][0]['status'],'FAIL')

    def test_failure_does_not_start_following_commands(self):
        v=self.verifier('stop',1)
        calls=[]
        def execute(key):
            calls.append(key)
            if key=='fail':
                raise verify.GateFailure(key)
        with self.assertRaises(verify.GateFailure):
            v.group('stop',['first','fail','later'],execute)
        self.assertEqual(calls,['first','fail'])
        report=json.loads((v.output/'report.json').read_text())
        self.assertEqual(report['workGroups'][0]['verified'],['first'])
        self.assertEqual(report['workGroups'][0]['status'],'FAIL')

    def test_bad_tap_fails_even_with_green_totals(self):
        tap=('TAP version 13\nok 1 - first\nok 2 - second\n1..2\n# tests 2\n# suites 0\n'
             '# pass 2\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 1.25\n')
        good=verify.parse_tap(tap)
        self.assertEqual(verify.parse_tap(tap.replace('\n','\r\n')),good)
        for bad in (tap.replace('ok 2','not ok 2'),tap.replace('1..2','1..1'),
                    tap.replace('second','first'),tap.replace('ok 2','ok 1'),
                    tap.replace('second','second # SKIP'), tap.split('# duration')[0],
                    tap+tap, tap.replace('# skipped 0','# skipped 1')):
            with self.subTest(bad=bad),self.assertRaises(verify.GateFailure):
                verify.parse_tap(bad)

    def test_source_and_installed_coverage_contract(self):
        inventory=verify.read_json(ROOT/'tools/connect/test-inventory.json')
        self.assertEqual(len(inventory),22)
        for prefix,expected in [('source-',976),('installed-',616)]:
            self.assertEqual(sum(v['tests'] for k,v in inventory.items() if k.startswith(prefix)),expected)
        for group in ('cli','mcp','water','mrf','ad','thermal-routing','city-thermal',
                      'material-routing','material-decision'):
            self.assertEqual(inventory['source-'+group+'-tests'],inventory['installed-'+group+'-tests'])

    def test_deadline_retains_logs_and_reaps_child(self):
        v=self.verifier('deadline',1)
        cmd=[v.node,'-e',"console.log('started');setTimeout(()=>{},60000)"]
        with redirect_stdout(io.StringIO()), self.assertRaisesRegex(verify.GateFailure,'timeout'):
            v.run('stalled',cmd,env=v.runtime_env,timeout=2)
        self.assertFalse(v.active)
        self.assertIn('started',(v.logs/'stalled.stdout.txt').read_text())

    def test_parity_flags_are_bounded_to_node24_batches_and_errors_stop(self):
        data = self.repo/'data/connect'
        data.mkdir(parents=True)
        cases = [{'id': str(i), 'tool': 'calculate_waste', 'args': {'population': i + 1, 'wasteRate': 1.2}}
                 for i in range(28)]
        verify.write_json(data/'model-cases.json', {'schemaVersion': 'openenviro-connect-cases-v1',
                          'source': 'synthetic-analytic', 'cases': cases})
        for version, expected_flags in [('v24.24.0', ['--no-wasm-code-gc']), ('v26.10.0', [])]:
            with self.subTest(node=version):
                v = self.verifier(version, 1)
                v.report['runtime'] = {'node': version}
                saved_env = v.runtime_env.copy()
                first = type('Result', (), {'stdout': json.dumps({'status': 'READY', 'results': [{}] * 16})})()
                with patch.object(v, 'run', side_effect=[first, verify.GateFailure('batch stopped')]) as run:
                    with self.assertRaisesRegex(verify.GateFailure, 'batch stopped'):
                        v.python_parity()
                self.assertEqual(v.report['parityNodeFlags'], expected_flags)
                self.assertEqual(run.call_count, 2)
                for i, call in enumerate(run.call_args_list):
                    self.assertEqual(call.args, ('parity-typescript-' + str(i + 1),
                        [v.node, *expected_flags, self.repo/'packages/connect/src/cli.mjs', 'batch', '--input', '-']))
                    self.assertEqual(call.kwargs['env'], saved_env)
                    self.assertEqual(call.kwargs['timeout'], 240)
                    rows = cases[i * 16 : (i + 1) * 16]
                    self.assertEqual(json.loads(call.kwargs['input_text']),
                                     [dict(tool=c['tool'], args=c['args']) for c in rows])
                self.assertEqual(saved_env, v.runtime_env)
                self.assertNotIn('pythonParity', v.report)
                self.assertFalse((v.output/'python-parity.json').exists())

    def test_cancelled_group_refuses_new_process(self):
        v=self.verifier('cancel',2)
        v.cancel()
        with self.assertRaisesRegex(verify.GateFailure,'cancelled'):
            v.run('never',[v.node,'--version'])
        self.assertFalse(v.active)
        self.assertEqual(list(v.logs.iterdir()),[])
