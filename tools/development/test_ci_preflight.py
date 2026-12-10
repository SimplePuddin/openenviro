"""Reproduce bytecode leakage and prove the actual CI preflight prevents it."""
import contextlib
import io
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from ci_preflight import run_development_tests


class CleanPreflightTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='oe-ci-clean-')
        self.root = Path(self.temp.name)
        self.git('init', '--object-format=sha256', '-b', 'main')
        self.git('config', 'user.name', 'Fixture')
        self.git('config', 'user.email', 'fixture@example.invalid')
        self.git('config', 'core.autocrlf', 'false')
        excludes = self.root / '.git' / 'empty-global-ignore'
        excludes.write_bytes(b'')
        self.git('config', 'core.excludesFile', str(excludes))
        self.git('config', 'commit.gpgsign', 'false')
        (self.root / 'tests').mkdir()
        (self.root / 'tests' / 'helper.py').write_text('VALUE = 3\n', encoding='utf-8')
        self.fixture('import helper\nimport unittest\nclass Test(unittest.TestCase):\n    def test_ok(self): self.assertEqual(helper.VALUE, 3)\n')

    def tearDown(self):
        self.temp.cleanup()

    def git(self, *args):
        return subprocess.check_output(['git', *args], cwd=self.root, stderr=subprocess.STDOUT, timeout=30)

    def fixture(self, body):
        (self.root / 'tests' / 'test_case.py').write_text(body, encoding='utf-8')
        self.git('add', '--', 'tests')
        self.git('commit', '-m', 'fixture')

    def run_gate(self, minimum=1):
        with contextlib.redirect_stdout(io.StringIO()):
            return run_development_tests(self.root, 'tests', minimum)

    def test_normal_discovery_reproduces_untracked_bytecode(self):
        env = os.environ.copy()
        env.pop('PYTHONDONTWRITEBYTECODE', None)
        env.pop('PYTHONPYCACHEPREFIX', None)
        result = subprocess.run([sys.executable, '-m', 'unittest', 'discover', '-s', 'tests'], cwd=self.root, env=env, capture_output=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(list(self.root.rglob('*.pyc')))
        self.assertIn(b'__pycache__', self.git('ls-files', '--others', '--exclude-standard'))
        with self.assertRaisesRegex(RuntimeError, 'Unexpected checkout changes'):
            self.run_gate()

    def test_fixed_gate_no_bytecode_even_in_nested_python(self):
        self.fixture('import helper, os, subprocess, sys, unittest\nclass Test(unittest.TestCase):\n    def test_ok(self):\n        self.assertEqual(helper.VALUE,3)\n        subprocess.run([sys.executable,"-c","import helper"],cwd="tests",check=True)\n')
        with patch.dict(os.environ, {'PYTHONDONTWRITEBYTECODE': ''}):
            self.assertEqual(self.run_gate(), 1)
        self.assertFalse(list(self.root.rglob('*.pyc')))
        self.assertEqual(self.git('status', '--porcelain'), b'')

    def test_sdk_workflow_prevents_cross_step_bytecode(self):
        # Read the actual committed workflow's global environment, not a
        # separately hard-coded test environment. Simulate separate Python
        # steps plus a nested interpreter that does not receive -B.
        workflow = (Path(__file__).resolve().parents[2] / '.github/workflows/sdk-readiness.yml').read_text(encoding='utf-8')
        import re
        matches = re.findall(r'^env:\n  PYTHONDONTWRITEBYTECODE: "(1)"$', workflow, re.M)
        self.assertEqual(matches, ['1'])
        env = os.environ.copy()
        env.pop('PYTHONPYCACHEPREFIX', None)
        env['PYTHONDONTWRITEBYTECODE'] = matches[0]
        self.fixture('import helper, subprocess, sys, unittest\nclass Test(unittest.TestCase):\n    def test_ok(self):\n        self.assertEqual(helper.VALUE, 3)\n        subprocess.run([sys.executable, "-c", "import helper"],cwd="tests",check=True)\n')
        result = subprocess.run([sys.executable, '-m', 'unittest', 'discover', '-s', 'tests'],cwd=self.root,env=env,capture_output=True,timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        subprocess.run([sys.executable, '-B', '-c', 'import helper'],cwd=self.root/'tests',env=env,check=True,timeout=30)
        self.assertEqual(self.git('status','--porcelain=v1','--untracked-files=all'), b'')
        self.assertFalse(list(self.root.rglob('*.pyc')))

    def test_unexpected_generated_file_is_not_deleted_or_ignored(self):
        self.fixture('from pathlib import Path\nimport unittest\nclass Test(unittest.TestCase):\n    def test_ok(self): Path("unexpected.txt").write_text("keep me")\n')
        with self.assertRaisesRegex(RuntimeError, 'Unexpected checkout changes'):
            self.run_gate()
        self.assertEqual((self.root/'unexpected.txt').read_text(), 'keep me')

    def test_dirty_tracked_file_is_refused(self):
        (self.root/'tests/helper.py').write_text('VALUE=9\n')
        with self.assertRaisesRegex(RuntimeError, 'Unexpected checkout changes'):
            self.run_gate()

    def test_failed_or_skipped_or_incomplete_suite_is_refused(self):
        with self.assertRaisesRegex(RuntimeError, 'incomplete'):
            self.run_gate(minimum=2)
        self.fixture('import unittest\nclass Test(unittest.TestCase):\n    @unittest.skip("fixture")\n    def test_skip(self): pass\n')
        with self.assertRaisesRegex(RuntimeError, 'skipped'):
            self.run_gate()
        self.fixture('import unittest\nclass Test(unittest.TestCase):\n    def test_fail(self): self.fail("fixture")\n')
        with self.assertRaisesRegex(RuntimeError, 'failed'):
            self.run_gate()
