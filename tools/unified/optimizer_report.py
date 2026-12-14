#!/usr/bin/env python3
"""Run the actual optimizer unittest suite and emit platform-neutral evidence.

Human unittest output goes to stderr, never used to infer test identities.
"""
from __future__ import annotations
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]


class IdentityResult(unittest.TextTestResult):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.started_ids = []
        self.passed_ids = []

    def startTest(self, test):
        super().startTest(test)
        self.started_ids.append(test.id())

    def addSuccess(self, test):
        super().addSuccess(test)
        self.passed_ids.append(test.id())


def run_suite(suite, stream):
    discovered = suite.countTestCases()
    result = unittest.TextTestRunner(stream=stream, verbosity=2, resultclass=IdentityResult).run(suite)
    counts = {
        'failures': len(result.failures), 'errors': len(result.errors),
        'skipped': len(result.skipped), 'expectedFailures': len(result.expectedFailures),
        'unexpectedSuccesses': len(result.unexpectedSuccesses),
    }
    ok = (result.wasSuccessful() and not any(counts.values()) and not result.shouldStop
          and discovered > 0 and discovered == result.testsRun == len(result.started_ids) == len(result.passed_ids)
          and result.started_ids == result.passed_ids
          and len(set(result.started_ids)) == discovered)
    return {
        'schema': 'oe-python-unittest-result/1', 'status': 'PASS' if ok else 'FAIL',
        'discovered': discovered, 'testsRun': result.testsRun,
        'started': result.started_ids, 'passed': result.passed_ids,
        'counts': counts, 'stopped': result.shouldStop,
    }


def main():
    suite = unittest.defaultTestLoader.discover(str(ROOT / 'tools/decision'))
    report = run_suite(suite, sys.stderr)
    print(json.dumps(report, ensure_ascii=True, allow_nan=False, sort_keys=True), flush=True)
    return int(report['status'] != 'PASS')


if __name__ == '__main__':
    sys.exit(main())
