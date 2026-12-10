#!/usr/bin/env python3
"""Run development tests with no checkout contamination. No cleanup or exclusions."""
from __future__ import annotations
import os
from pathlib import Path
import re
import subprocess
import sys


def git(root, *args):
    return subprocess.check_output(['git', *args], cwd=root, timeout=30)


def clean_identity(root):
    status = git(root, 'status', '--porcelain=v1', '--untracked-files=all')
    if status:
        raise RuntimeError('Unexpected checkout changes:\n' + status.decode('utf-8', 'replace'))
    return git(root, 'rev-parse', 'HEAD').strip(), git(root, 'write-tree').strip()


def run_development_tests(root, tests='tools/development', minimum=38):
    root = Path(root).resolve(strict=True)
    before = clean_identity(root)
    env = os.environ.copy()
    # -B protects this child even if the parent environment is misconfigured.
    # The environment also protects any additional Python child processes.
    env['PYTHONDONTWRITEBYTECODE'] = '1'
    result = subprocess.run([sys.executable, '-B', '-m', 'unittest', 'discover', '-s', tests], cwd=root,
                            env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=240)
    log = result.stdout.decode('utf-8', 'replace')
    print(log, end='', flush=True)
    # Check the actual post-test source, not just a successful return code.
    after = clean_identity(root)
    if after != before:
        raise RuntimeError('Checkout identity changed during development tests')
    normalized = log.replace('\r\n', '\n')
    counts = re.findall(r'^Ran (\d+) tests? in [0-9.]+s[ \t]*$', normalized, re.M)
    if result.returncode != 0 or len(counts) != 1 or int(counts[0]) < minimum or re.findall(r'^OK[ \t]*$', normalized, re.M) != ['OK'] or re.search(r'^OK \(', normalized, re.M):
        raise RuntimeError('Development tests incomplete, failed or skipped')
    print('CLEAN SOURCE DEVELOPMENT GATE PASS:', counts[0], 'tests;', before[1].decode('ascii'), flush=True)
    return int(counts[0])


if __name__ == '__main__':
    run_development_tests(Path(__file__).resolve().parents[2])
