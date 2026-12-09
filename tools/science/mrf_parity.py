#!/usr/bin/env python3
"""Compare actual TS-source/installed E02 results with the actual Python SDK.

Only key names are adapted. This script contains no scientific solver. Ten
hand-calculated reference vectors and deterministic scenarios are evaluated by
both engines, including their error boundaries. No network is used.
"""
from __future__ import annotations

import argparse
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import importlib
import json
import math
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]


def snake(value):
    if isinstance(value, dict):
        return {(k if k in ('C', 'H', 'O', 'N', 'S', 'P') else re.sub(r'([A-Z])', lambda m: '_' + m[1].lower(), k)): snake(v) for k, v in value.items()}
    if isinstance(value, list):
        return [snake(v) for v in value]
    return value


def camel(value):
    if isinstance(value, dict):
        return {re.sub(r'_([a-z])', lambda m: m[1].upper(), k): camel(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [camel(v) for v in value]
    return value


def compare(actual, expected, path='$') -> int:
    if isinstance(actual, bool) or isinstance(expected, bool):
        if type(actual) is not type(expected) or actual != expected: raise AssertionError(f'Boolean mismatch at {path}')
        return 0
    if isinstance(actual, (int, float)) and isinstance(expected, (int, float)):
        if not math.isfinite(actual) or not math.isfinite(expected): raise AssertionError(f'Nonfinite value at {path}')
        scale = max(abs(actual), abs(expected))
        absolute = 1e-11 if scale >= 1e-9 or 'BalanceError' in path or 'balanceError' in path else 0
        if not math.isclose(actual, expected, rel_tol=1e-11, abs_tol=absolute):
            raise AssertionError(f'Numeric mismatch at {path}: Python={actual!r}, TS={expected!r}')
        return 1
    if isinstance(actual, dict) and isinstance(expected, dict):
        if actual.keys() != expected.keys(): raise AssertionError(f'Field mismatch at {path}: {actual.keys() ^ expected.keys()}')
        return sum(compare(actual[k], expected[k], f'{path}.{k}') for k in actual)
    if isinstance(actual, list) and isinstance(expected, list):
        if len(actual) != len(expected): raise AssertionError(f'Length mismatch at {path}')
        return sum(compare(a, e, f'{path}[{i}]') for i, (a, e) in enumerate(zip(actual, expected)))
    if type(actual) is not type(expected) or actual != expected: raise AssertionError(f'Value mismatch at {path}')
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--python-root', type=Path, default=ROOT / 'packages/python/src')
    parser.add_argument('--core-entry', type=Path)
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    python_root = args.python_root.resolve()
    sys.path.insert(0, str(python_root))
    sdk = importlib.import_module('openenviro.mrf')
    if not Path(sdk.__file__).resolve().is_relative_to(python_root): raise AssertionError('Python import escaped selected source/install root')
    errors = importlib.import_module('openenviro.errors')
    functions = {'process': sdk.calculate_mrf, 'revenue': sdk.estimate_mrf_revenue}
    command = ['node', str(ROOT / 'tools/science/mrf_vectors.mjs')]
    if args.core_entry: command.append(str(args.core_entry.resolve()))
    completed = subprocess.run(command, cwd=ROOT, text=True, encoding='utf-8', errors='strict', capture_output=True, timeout=90, check=True)
    records = json.loads(completed.stdout)
    if records['schemaVersion'] != 'openenviro-mrf-parity-v1': raise AssertionError('Unexpected vector schema')
    scalars = 0
    for vector in records['valid']:
        input = snake(vector['input']); before = deepcopy(input)
        result = functions[vector['operation']](input)
        if input != before: raise AssertionError(f'Python input mutation: {vector["id"]}')
        normalized = camel(result)
        scalars += compare(normalized, vector['result'], vector['id'])
        for path, expected in vector.get('expected', {}).items():
            actual = normalized
            for part in path.split('.'): actual = actual[int(part)] if part.isdigit() else actual[part]
            compare(actual, expected, f'{vector["id"]}.reference.{path}')
    for vector in records['invalid']:
        try:
            functions[vector['operation']](snake(vector['input']))
        except errors.ValidationError:
            pass
        else:
            raise AssertionError(f'Python accepted invalid TS vector: {vector["id"]}')
    report = {
        'schemaVersion': 'openenviro-mrf-parity-report-v1', 'status': 'PASS',
        'observedAtUtc': datetime.now(timezone.utc).isoformat(),
        'validVectors': len(records['valid']), 'invalidVectors': len(records['invalid']),
        'numericScalarsCompared': scalars, 'independentHandCalculatedVectors': records['independentHandCalculatedVectors'],
        'coreEntry': records['coreEntry'], 'pythonModule': str(Path(sdk.__file__).resolve()),
        'coreModuleSha256': hashlib.sha256((args.core_entry.resolve() if args.core_entry else ROOT / 'packages/core/src/mrf.ts').read_bytes().replace(b'\r\n', b'\n')).hexdigest(),
        'pythonModuleSha256': hashlib.sha256(Path(sdk.__file__).read_bytes().replace(b'\r\n', b'\n')).hexdigest(),
        'referenceVectorsSha256': hashlib.sha256((ROOT / 'docs/models/mrf-reference-vectors.json').read_bytes().replace(b'\r\n', b'\n')).hexdigest(),
        'noNetworkRequired': True, 'scientificScope': 'CONCEPTUAL_SERIAL_MRF_EXPLICIT_ROUTING_NOT_EQUIPMENT_OR_MARKET_VALIDATION',
    }
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
