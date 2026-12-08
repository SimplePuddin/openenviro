#!/usr/bin/env python3
"""Cross-language archive gate: TS -> Python -> TS, using the existing solvers."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from project_archive import ROOT, inspect_archive, pack_project, read_json, results_agree


def run(command, cwd=ROOT):
    result = subprocess.run(list(map(str, command)), cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            encoding='utf-8', errors='replace', timeout=180, env=dict(os.environ, PYTHONDONTWRITEBYTECODE='1'))
    if result.returncode:
        raise RuntimeError(f'Project archive gate failed: {command[0]}\n{result.stdout[-6000:]}\n{result.stderr[-6000:]}')
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__); parser.add_argument('--out', type=Path); args = parser.parse_args()
    unit = run([sys.executable, '-B', '-m', 'unittest', 'discover', '-s', 'tools/projects', '-p', 'test_*.py'])
    counts = re.findall(r'Ran (\d+) tests?', unit.stderr)
    if len(counts) != 1 or int(counts[0]) < 17 or not re.search(r'^OK\s*$', unit.stderr, re.M):
        raise RuntimeError('Incomplete Python project tests')
    with tempfile.TemporaryDirectory(prefix='openenviro-projects-') as directory:
        folder = Path(directory)
        generated = json.loads(run(['node', '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'tools/projects/archive_fixtures.mjs', 'generate', folder]).stdout)
        cases = []
        for fixture in sorted(folder.glob('*.ts.openenviro')):
            ts_bytes = fixture.read_bytes(); result = inspect_archive(ts_bytes)
            original = read_json((folder/(result['document']['id']+'.json')).read_bytes())
            if result['document'] != original:
                raise RuntimeError('Project/provenance changed during Python import')
            python_bytes = pack_project(result['document'])
            own = inspect_archive(python_bytes)
            if not results_agree(result['replay'], own['replay']):
                raise RuntimeError('Python roundtrip result mismatch')
            (folder/(result['document']['id']+'.python.openenviro')).write_bytes(python_bytes)
            cases.append({'id': result['document']['id'], 'calculationStatus': result['replay']['status'],
                          'typescriptBytes': len(ts_bytes), 'pythonBytes': len(python_bytes),
                          'typescriptSha256': hashlib.sha256(ts_bytes).hexdigest(), 'pythonSha256': hashlib.sha256(python_bytes).hexdigest()})
        verified = json.loads(run(['node', '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'tools/projects/archive_fixtures.mjs', 'verify', folder]).stdout)
        if generated['generated'] != len(cases) or verified.get('status') != 'PASS' or verified['verified'] != len(cases) or len(cases) < 15 or generated.get('boundaryCases') != 50 or verified.get('boundaryCases') != 50:
            raise RuntimeError('Missing cross-language archive vectors')
    report = {'status': 'PASS', 'scope': 'shared-city-parameters-v1', 'pythonTests': int(counts[0]), 'crossLanguageCases': len(cases), 'boundaryCases': 50,
              'directions': ['TypeScript -> Python', 'Python -> TypeScript'], 'networkAccess': False, 'archiveExtraction': False,
              'numericTolerance': {'absolute': 1e-7, 'relative': 1e-10}, 'cases': cases}
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        with args.out.open('x', encoding='utf-8') as handle:
            json.dump(report, handle, ensure_ascii=False, indent=2); handle.write('\n')
    print(json.dumps(report, ensure_ascii=False))
    print(f'PROJECT ARCHIVE PREFLIGHT PASS: {len(cases)} cross-language cases; {counts[0]} Python tests; zero extraction or network')


if __name__ == '__main__':
    main()
