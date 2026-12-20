"""Reproduce real municipal files from a fresh Studio process."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


class MunicipalTests(unittest.TestCase):
    def test_cross_format_replay_and_recovery(self):
        root = Path(__file__).resolve().parents[2]
        with TemporaryDirectory() as work:
            out = Path(work)/'municipal.json'
            subprocess.run([sys.executable, '-B', 'tools/science/studio/municipal_audit.py', '--out', str(out)],
                           cwd=root, timeout=240, check=True, stdout=subprocess.PIPE)
            report = json.loads(out.read_bytes())
        self.assertEqual(report['schemaVersion'], 1)
        self.assertEqual(report['scope'], 'MUNICIPAL_REPLAY')
        self.assertEqual(report['status'], 'PASS')
        self.assertEqual(report['cases'], 12)
        self.assertEqual(len(set(report['checks'])), 12)
        self.assertRegex(report['signature'], r'^[0-9a-f]{64}$')
        self.assertEqual(report['externalAcceptance'], 'NOT_ASSERTED')
