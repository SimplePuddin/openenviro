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


def assert_connect_deadline_contract(workflow):
    """Check the repository's deliberately simple, literal CI policy."""
    import re
    matches = re.findall(r'^  connect:\n((?:(?:    .*|[ \t]*)\n)*)', workflow, re.M)
    if len(matches) != 1:
        raise AssertionError('Missing unique Connect matrix job')
    block = matches[0]
    if re.findall(r'^    timeout-minutes: (.+)$', block, re.M) != ['45']:
        raise AssertionError('Connect jobs require a shared literal 45-minute limit')
    if re.findall(r'^        os: (.+)$', block, re.M) != ['[ubuntu-latest, windows-latest]'] or re.findall(r'^      fail-fast: (.+)$', block, re.M) != ['false']:
        raise AssertionError('Both OSes must run without matrix fail-fast')
    steps = re.split(r'^      - ', block, flags=re.M)[1:]
    verify = [s for s in steps if s.startswith('name: Verify CLI, local MCP clients, installed package and Skill distribution\n')]
    if len(verify) != 1 or re.findall(r'^        timeout-minutes: (.+)$', verify[0], re.M) != ['35']:
        raise AssertionError('Connect verification requires a separate 35-minute limit')
    invocation = '        run: python tools/connect/verify.py --root . --output "${{ runner.temp }}/oe-connect" --browser-dir "${{ runner.temp }}/oe-material-routing-browser"'
    if verify[0].splitlines().count(invocation) != 1 or re.search(r'^\s*(?:if|continue-on-error):', verify[0], re.M) or re.search(r'^    (?:if|continue-on-error):', block, re.M):
        raise AssertionError('Mandatory Connect verification must not be skipped or soft-failed')
    diagnostics = [s for s in steps if s.startswith('name: Preserve failed application diagnostics\n')]
    if len(diagnostics) != 1 or re.findall(r'^        if: (.+)$', diagnostics[0], re.M) != ['failure() || cancelled()']:
        raise AssertionError('Failure/cancellation diagnostics missing')


class ConnectDeadlineTests(unittest.TestCase):
    def setUp(self):
        self.workflow = (Path(__file__).resolve().parents[2] / '.github/workflows/sdk-readiness.yml').read_text(encoding='utf-8')

    def test_actual_workflow_has_shared_bounded_deadlines(self):
        assert_connect_deadline_contract(self.workflow)

    def test_old_asymmetric_and_short_deadlines_refused(self):
        for replacement in ('20', '0', '${{ matrix.os == \'windows-latest\' && 40 || 20 }}', '360'):
            with self.subTest(replacement=replacement), self.assertRaises(AssertionError):
                assert_connect_deadline_contract(self.workflow.replace('    timeout-minutes: 45\n', '    timeout-minutes: '+replacement+'\n', 1))
        with self.assertRaises(AssertionError):
            assert_connect_deadline_contract(self.workflow.replace('        timeout-minutes: 35\n', '', 1))

    def test_missing_os_skipped_soft_failed_or_missing_diagnostics_refused(self):
        for old,new in (
            ('os: [ubuntu-latest, windows-latest]', 'os: [windows-latest]'),
            ('        timeout-minutes: 35\n','        timeout-minutes: 35\n        if: false\n'),
            ('        timeout-minutes: 35\n','        timeout-minutes: 35\n        continue-on-error: true\n'),
            ('--browser-dir "${{ runner.temp }}/oe-material-routing-browser"',''),
            ('if: failure() || cancelled()', 'if: failure()'),
        ):
            with self.subTest(change=new), self.assertRaises(AssertionError):
                assert_connect_deadline_contract(self.workflow.replace(old,new,1))
