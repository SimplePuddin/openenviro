"""Regression tests for isolated CI preparation and failure-state reporting."""
import importlib.metadata as metadata
import json, os, subprocess, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
from ci_bootstrap import CHECK, prepare, verify
from remote_gate import wait_ci, EXPECTED_WORKFLOWS

class BootstrapTests(unittest.TestCase):
    def test_missing_project_stops_before_install(self):
        with tempfile.TemporaryDirectory() as temp, patch('ci_bootstrap.subprocess.run') as run:
            with self.assertRaises(ValueError): prepare(Path(temp))
            run.assert_not_called()

    def test_build_tools_then_editable_then_isolated_check(self):
        with tempfile.TemporaryDirectory() as temp, patch('ci_bootstrap.subprocess.run') as run:
            root=Path(temp); package=root/'packages/python'; package.mkdir(parents=True)
            (package/'pyproject.toml').write_text('[project]\n',encoding='utf-8')
            prepare(root,'python-test')
            calls=[x.args[0] for x in run.call_args_list]
            self.assertEqual(len(calls),3)
            self.assertEqual(calls[0][-2:],['build','twine'])
            self.assertIn('--no-deps',calls[1]); self.assertEqual(calls[1][-2:],['-e',str(package)])
            self.assertEqual(calls[2][:3],['python-test','-I','-c'])
            for call in run.call_args_list: self.assertTrue(call.kwargs['check'])

    def test_bootstrap_failure_blocks_verify(self):
        with tempfile.TemporaryDirectory() as temp, patch('ci_bootstrap.subprocess.run',side_effect=subprocess.CalledProcessError(1,['pip'])) as run:
            root=Path(temp); package=root/'packages/python'; package.mkdir(parents=True)
            (package/'pyproject.toml').touch()
            with self.assertRaises(subprocess.CalledProcessError): prepare(root)
            self.assertEqual(run.call_count,1)

    def test_verify_does_not_depend_on_pythonpath(self):
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ,{'PYTHONPATH':'wrong'}), patch('ci_bootstrap.subprocess.run') as run:
            verify(Path(temp),'python-test')
            self.assertNotIn('PYTHONPATH',run.call_args.kwargs['env'])
            self.assertIn('-I',run.call_args.args[0])

    def test_isolated_source_script_rejects_mismatch(self):
        # Emulate the interpreter's imported module; the same check runs under -I in CI.
        import types
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); module=types.ModuleType('openenviro'); module.__file__=str(root/'other.py'); module.__version__='0.1.0'
            with patch.dict(sys.modules,{'openenviro':module}),patch.object(sys,'argv',['check',str(root)]):
                with self.assertRaisesRegex(SystemExit,'Wrong isolated SDK source'): exec(CHECK,{})

    def test_isolated_source_script_rejects_metadata_mismatch(self):
        import types
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp); module=types.ModuleType('openenviro'); module.__file__=str(root/'packages/python/src/openenviro/__init__.py'); module.__version__='0.1.0'
            with patch.dict(sys.modules,{'openenviro':module}),patch.object(sys,'argv',['check',str(root)]),patch.object(metadata,'version',return_value='0.2.0'):
                with self.assertRaisesRegex(SystemExit,'version metadata'): exec(CHECK,{})

    def test_failed_ci_waits_for_other_completed_workflow(self):
        commit='a'*64
        def response(other):
            return json.dumps({'workflow_runs':[{'name':n,'head_sha':commit,'head_branch':'main','event':'push','status':status,'conclusion':conclusion,'id':i+1} for i,(n,status,conclusion) in enumerate([(EXPECTED_WORKFLOWS[0],other,'success' if other=='completed' else None),(EXPECTED_WORKFLOWS[1],'completed','failure')])]}).encode()
        with patch('remote_gate.fetch',side_effect=[response('in_progress'),response('completed')]),patch('remote_gate.time.sleep'):
            result=wait_ci(commit,seconds=5)
        self.assertEqual(result['status'],'FAIL');self.assertEqual(result['workflows'][EXPECTED_WORKFLOWS[0]]['status'],'PASS')

if __name__=='__main__': unittest.main()
