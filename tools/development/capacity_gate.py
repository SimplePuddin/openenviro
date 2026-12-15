#!/usr/bin/env python3
"""PR40C measured capacity gate, additive to every existing release check."""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
import sys

from product_preflight import ROOT, git_identity, measure
from remote_gate import strict_json

BASE_COMMIT = 'cba6c2f617568e0d7ebe87e32341fc20dfe9da84a09a8a611e611ecdb2fdf6d6'
BASE_TREE = 'f1c0339b34cd40bb3538bf8139cd62abf74a4475a9a9d3ea72753be19e410daa'
BASE_ARTIFACT = 16830170928
BASE_DIST = 'b8adeae2562e2dbb08728d50bbff894902f3d9de9a5855cfd57d3f32d9639d58'
BASE_SHELL = '285faf96d558b92cf3917eadd5072d34'
BASE_METRICS = {'largestJS': 218211, 'initialRaw': 601699, 'initialGzip': 260856,
                'offlineBytes': 1199407, 'initialPresentationFiles': 3,
                'initialPresentationBytes': 68144}
BUDGETS = {'largestJS': 500000, 'initialRaw': 800000, 'initialGzip': 270000,
           'offlineBytes': 1200000}
MIN_OFFLINE_SAVING = 10000


def need(ok, reason):
    if not ok:
        raise ValueError(reason)


def capacity(measured):
    """Compare genuine static measurements, not a second browser acceptance."""
    m = measured['metrics']
    need(measured['budgets'] == BUDGETS, 'Original hard budgets changed')
    need(set(m) == set(BASE_METRICS) and all(type(v) is int and v > 0 for v in m.values()),
         'Incomplete or invalid measured metrics')
    need(all(m[k] <= limit for k, limit in BUDGETS.items()), 'Original hard budget exceeded')
    need(m['offlineBytes'] <= BASE_METRICS['offlineBytes'] - MIN_OFFLINE_SAVING,
         'Actual offline saving below 10000 bytes')
    need(all(m[k] <= BASE_METRICS[k] for k in ('initialRaw', 'initialGzip', 'largestJS')),
         'Startup or largest chunk regressed against accepted PR40B')
    need(all(m[k] == BASE_METRICS[k] for k in ('initialPresentationFiles', 'initialPresentationBytes')),
         'Initial presentation data inventory changed')
    shell = measured['shell']
    need(shell['status'] == 'PASS' and re.fullmatch(r'[0-9a-f]{32}', shell['version']) is not None
         and shell['version'] != BASE_SHELL and type(shell['files']) is int and shell['files'] > 0
         and type(shell['bytes']) is int and 0 < shell['bytes'] < m['offlineBytes'],
         'New complete shell identity missing')
    need(re.fullmatch(r'[0-9a-f]{64}', measured['distSha256']) is not None and measured['distSha256'] != BASE_DIST,
         'New distribution fingerprint missing')
    need(measured['deploymentDecoder'] == {'status': 'PASS', 'files': shell['files']+2,
                                           'liveAcceptance': 'NOT_ASSERTED'},
         'Complete deployment decoder evidence missing')
    return {'baseline': {'commit': BASE_COMMIT, 'tree': BASE_TREE, 'pagesArtifactId': BASE_ARTIFACT,
                         'distSha256': BASE_DIST, 'shell': BASE_SHELL, 'metrics': BASE_METRICS},
            'candidate': {k: measured[k] for k in ('metrics','budgets','shell','distSha256','deploymentDecoder')},
            'savedBytes': {k: BASE_METRICS[k]-m[k] for k in BUDGETS},
            'offlineHeadroomBytes': BUDGETS['offlineBytes']-m['offlineBytes'],
            'minimumOfflineSavingBytes': MIN_OFFLINE_SAVING}


def verify_report(root, dist, report):
    identity = git_identity(root)
    actual = measure(root, dist)
    expected = {'schemaVersion': 1, 'scope': 'STATIC_PRODUCTION_ASSETS_ONLY', 'status': 'PASS',
                'browserAcceptance': 'NOT_ASSERTED', **identity, **actual}
    need(report == expected, 'Preflight does not match fresh exact-source distribution')
    return {'schemaVersion': 1, 'scope': 'MEASURED_CAPACITY_NOT_BROWSER_ACCEPTANCE', 'status': 'PASS',
            'browserAcceptance': 'NOT_ASSERTED', **identity, **capacity(actual)}


def verify_compiler_report(root, report):
    identity = git_identity(root)
    need(report.get('scope') == 'HOSTED_LINUX_LOCKED_NPM_REPLAY' and report.get('status') == 'PASS'
         and report.get('byteMatch') is True and all(report.get(k) == v for k,v in identity.items()),
         'Compiler replay identity or success differs')
    need(report.get('online') == report.get('offline') and isinstance(report.get('online'), dict),
         'Fresh online/offline production bytes differ')
    return {'schemaVersion': 1, 'scope': 'MEASURED_CAPACITY_COMPILER_REPLAY_NOT_BROWSER_ACCEPTANCE',
            'status':'PASS', 'browserAcceptance': 'NOT_ASSERTED', **identity, **capacity(report['online'])}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    group = p.add_mutually_exclusive_group(required=True)
    group.add_argument('--report', type=Path)
    group.add_argument('--compiler-report', type=Path)
    p.add_argument('--dist', type=Path, default=ROOT/'apps/web/dist')
    p.add_argument('--out', type=Path, required=True)
    a = p.parse_args()
    out = a.out.resolve()
    need(not out.is_relative_to(ROOT) and not out.exists(), 'Use a new report outside the checkout')
    src = (a.report or a.compiler_report).resolve(strict=True)
    need(src.is_file() and src.stat().st_size < 1024*1024, 'Missing or oversized preflight report')
    report = strict_json(src.read_bytes())
    result = verify_report(ROOT, a.dist, report) if a.report else verify_compiler_report(ROOT, report)
    if a.compiler_report:
        need(measure(ROOT, a.dist) == report['offline'], 'Compiler report does not match actual final distribution')
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open('x', encoding='utf-8') as f:
        json.dump(result, f, indent=2, sort_keys=True, allow_nan=False); f.write('\n')
    print('CAPACITY GATE PASS:', json.dumps(result['savedBytes'], sort_keys=True), flush=True)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, TypeError, KeyError) as e:
        print('CAPACITY GATE STOP:', e, file=sys.stderr)
        sys.exit(1)
