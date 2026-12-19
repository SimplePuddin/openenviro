"""Exercise the real Studio service from a clean process without a browser or solver."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


class InvestmentTests(unittest.TestCase):
    def test_exhaustive_alternatives_and_dated_costs(self):
        root = Path(__file__).resolve().parents[2]
        with TemporaryDirectory() as work:
            out = Path(work)/'investment.json'
            subprocess.run([sys.executable, '-B', 'tools/science/studio/investment_audit.py', '--out', str(out)],
                           cwd=root, timeout=240, check=True, stdout=subprocess.PIPE)
            report = json.loads(out.read_bytes())
        self.assertEqual(report['status'], 'PASS')
        self.assertEqual(report['scope'], 'INVESTMENT_SCREENING')
        self.assertEqual(report['cases'], 12)
        self.assertEqual(len(set(report['checks'])), 12)
        self.assertEqual(report['winners'], dict(base=75, stress=0, regret=25))
        self.assertIs(report['pricesReversed'], True)
        self.assertIs(report['allRejected'], True)
        self.assertRegex(report['reportSha256'], r'^[0-9a-f]{64}$')
        self.assertEqual(report['externalAcceptance'], 'NOT_ASSERTED')
