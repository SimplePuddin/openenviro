"""Run the city/AD checks in a clean Python process using the candidate source SDK."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


class FeedSplitTests(unittest.TestCase):
    def test_browser_independent_network_and_sdk_parity(self):
        root = Path(__file__).resolve().parents[2]
        with TemporaryDirectory() as work:
            out = Path(work)/'audit.json'
            subprocess.run([sys.executable, '-B', 'tools/science/studio/split_audit.py', '--out', str(out)],
                           cwd=root, timeout=180, check=True, stdout=subprocess.PIPE)
            report = json.loads(out.read_bytes())
            self.assertEqual(report['status'], 'PASS')
            self.assertEqual(len(set(report['checks'])), 12)
            self.assertEqual(report['scope'], 'EXCLUSIVE_FEED_BALANCES')
            self.assertEqual([report[k] for k in ('baselineFeed','designAD','designCompost','designProduct')],
                             [4500,2250,2250,1181.25])
            self.assertEqual(report['growthFirstSpill'], 2035)
            self.assertEqual(report['idleYears'], [2049, 2050])
            self.assertEqual(report['externalAcceptance'], 'NOT_ASSERTED')
