"""Validate local release archives, then test the wheel in an isolated venv.

No package uploads, index access, or changes to the developer environment.
Run after `python -m build` and `python -m twine check --strict`.
"""
from __future__ import annotations

import argparse
import csv
from email.parser import BytesParser
from email.policy import default
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tarfile
import tempfile
import tomllib
import venv
import zipfile
import base64

PACKAGE = Path(__file__).resolve().parents[1]
ROOT = PACKAGE.parents[1]


def require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


def metadata(blob: bytes, version: str) -> None:
    msg = BytesParser(policy=default).parsebytes(blob)
    require(msg['Name'] == 'openenviro', 'Unexpected distribution name')
    require(msg['Version'] == version, 'Unexpected version')
    require(msg['Requires-Python'] == '>=3.11', 'Unexpected Python requirement')
    require(msg['License-Expression'] == 'MIT AND LicenseRef-OpenEnviro-Interim', 'Missing scoped license expression')
    require('LICENSE' in msg.get_all('License-File', []), 'Missing License-File metadata')
    require(not msg.get_all('Requires-Dist', []), 'Unexpected runtime dependencies')
    require(msg['Description-Content-Type'] == 'text/markdown', 'Missing Markdown description')


def safe_names(names: list[str]) -> None:
    require(len(set(names)) == len(names), 'Duplicate archive entries')
    for name in names:
        p = PurePosixPath(name)
        require(not p.is_absolute() and '..' not in p.parts and '\\' not in name
                and ':' not in name, f'Unsafe archive path: {name}')
        require(not any(x in {'.venv', 'venv', '__pycache__', '.git', '.env', '.pypirc', '.ipynb_checkpoints'}
                        for x in p.parts), f'Unexpected private/generated file: {name}')
        require(not p.name.endswith(('.pyc', '.pyo', '.pem', '.key')), f'Unexpected file: {name}')


def digest(blob: bytes) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(blob).digest()).decode().rstrip('=')


def verify_archives(dist: Path, version: str, license_bytes: bytes) -> tuple[Path, Path]:
    wheels = sorted(dist.glob('*.whl'))
    sdists = sorted(dist.glob('*.tar.gz'))
    require(len(wheels) == len(sdists) == 1, 'Expected exactly one wheel and one sdist; use a clean output directory')
    wheel, sdist = wheels[0], sdists[0]
    require(wheel.name == f'openenviro-{version}-py3-none-any.whl', 'Unexpected wheel filename or platform tag')
    require(sdist.name == f'openenviro-{version}.tar.gz', 'Unexpected sdist filename')
    source = {f'openenviro/{p.name}': p.read_bytes() for p in (PACKAGE/'src/openenviro').iterdir()
              if p.is_file() and (p.suffix == '.py' or p.name == 'py.typed')}
    tests = {f'tests/{p.name}': p.read_bytes() for p in (PACKAGE/'tests').glob('test_*.py')}
    require(bool(tests), 'No SDK tests found')
    info = f'openenviro-{version}.dist-info/'
    with zipfile.ZipFile(wheel) as z:
        names = z.namelist()
        safe_names(names)
        require(z.testzip() is None, 'Wheel CRC check failed')
        require(set(names) == set(source) | {info+x for x in ('METADATA','WHEEL','RECORD','top_level.txt','licenses/LICENSE')},
                'Wheel includes unexpected files or omits package files')
        metadata(z.read(info+'METADATA'), version)
        require(b'Tag: py3-none-any' in z.read(info+'WHEEL'), 'Unexpected wheel tags')
        require(z.read(info+'licenses/LICENSE') == license_bytes, 'Wheel license differs from repository')
        for name, blob in source.items():
            require(z.read(name) == blob, f'Wheel/source mismatch: {name}')
        records = list(csv.reader(io.StringIO(z.read(info+'RECORD').decode('utf-8'))))
        require(all(len(r) == 3 for r in records), 'Invalid RECORD row')
        require(len(records) == len(names) and {r[0] for r in records} == set(names), 'RECORD coverage mismatch')
        for name, hash_value, size in records:
            if name == info+'RECORD':
                require(not hash_value and not size, 'Invalid RECORD self-entry')
            else:
                blob = z.read(name)
                require(hash_value == 'sha256='+digest(blob) and size == str(len(blob)), f'RECORD hash/size mismatch: {name}')
    prefix = f'openenviro-{version}/'
    with tarfile.open(sdist, 'r:gz') as t:
        members = t.getmembers()
        safe_names([m.name for m in members])
        require(all((m.isdir() or m.isfile()) and (m.name == prefix[:-1] or m.name.startswith(prefix)) for m in members), 'Unsafe sdist member')
        files = {m.name[len(prefix):]: m for m in members if m.isfile()}
        # Permit backend metadata only in addition to our known source files.
        expected = {f'src/{name}': blob for name, blob in source.items()} | tests | {
            n: (PACKAGE/n).read_bytes() for n in ('README.md','LICENSE','pyproject.toml','MANIFEST.in')}
        permitted_extra = {'PKG-INFO','setup.cfg'} | {f'src/openenviro.egg-info/{n}' for n in ('PKG-INFO','SOURCES.txt','dependency_links.txt','top_level.txt','not-zip-safe')}
        require(set(expected) <= set(files) <= set(expected) | permitted_extra, 'Unexpected or missing sdist files')
        for name, blob in expected.items():
            require(t.extractfile(files[name]).read() == blob, f'Sdist/source mismatch: {name}')
        metadata(t.extractfile(files['PKG-INFO']).read(), version)
    print('PASS archive metadata, scoped license, source coverage and wheel RECORD integrity', flush=True)
    return wheel, sdist


def run_installed(wheel: Path, version: str) -> int:
    env = os.environ.copy()
    for key in ('PYTHONPATH','PYTHONHOME','VIRTUAL_ENV'):
        env.pop(key, None)
    env['PYTHONNOUSERSITE'] = '1'
    env['PIP_DISABLE_PIP_VERSION_CHECK'] = '1'
    with tempfile.TemporaryDirectory(prefix='openenviro-release-') as tmp:
        path = Path(tmp)
        venv.EnvBuilder(with_pip=True).create(path/'venv')
        py = path/'venv'/('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
        subprocess.run([str(py), '-m', 'pip', 'install', '--no-index', '--no-deps', str(wheel.resolve())], cwd=path, env=env, check=True)
        result = subprocess.run([str(py), '-I', '-m', 'openenviro', '--version'], cwd=path, env=env, check=True, text=True, capture_output=True)
        require(result.stdout.strip() == f'OpenEnviro SDK {version}', 'Installed CLI version mismatch')
        smoke = """import json, sys, pathlib, openenviro
from openenviro import CityScenario
p=pathlib.Path(openenviro.__file__).resolve()
assert p.is_relative_to(pathlib.Path(sys.prefix).resolve()), str(p)
r=CityScenario.sakarya_reference().simulate()
assert abs(r.daily_waste-2189.6353889989437)<1e-6
assert abs(r.landfill.total_mass-6688167.573973495)<1e-4
print(json.dumps({'population':r.population,'daily_waste':r.daily_waste,'landfill_mass':r.landfill.total_mass}))
"""
        subprocess.run([str(py), '-I', '-c', smoke], cwd=path, env=env, check=True)
        result = subprocess.run([str(py), '-I', '-m', 'unittest', 'discover', '-s', str(PACKAGE/'tests')], cwd=path, env=env, text=True, capture_output=True)
        print(result.stdout, end=''); print(result.stderr, end='')
        result.check_returncode()
        match = re.search(r'Ran (\d+) tests? in', result.stderr + result.stdout)
        require(match is not None and int(match[1]) >= 261, 'Expected at least 261 installed-package tests')
        require(re.search(r'^OK\s*$', result.stderr, re.M) is not None, 'Tests were skipped or not fully successful')
        return int(match[1])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dist', type=Path, default=PACKAGE/'dist/m1408')
    args = parser.parse_args()
    try:
        project = tomllib.loads((PACKAGE/'pyproject.toml').read_text(encoding='utf-8'))['project']
        require(project['name'] == 'openenviro' and project['license'] == 'MIT AND LicenseRef-OpenEnviro-Interim', 'Unexpected project metadata')
        version_text = (PACKAGE/'src/openenviro/_version.py').read_text(encoding='utf-8')
        match = re.search(r'^__version__\s*=\s*"([0-9]+\.[0-9]+\.[0-9]+)"\s*$', version_text, re.M)
        require(match is not None, 'Cannot read SDK version')
        version = match[1]
        license_bytes = (ROOT/'LICENSE').read_bytes()
        require(b'OpenEnviro - Interim rights notice' in license_bytes and b'Original MIT notice for previously MIT-licensed material' in license_bytes and b'Permission is hereby granted' in license_bytes, 'Scoped license or prior MIT notice missing')
        require((PACKAGE/'LICENSE').read_bytes() == license_bytes, 'Copy the root LICENSE into packages/python/LICENSE first')
        dist = args.dist.resolve()
        wheel, sdist = verify_archives(dist, version, license_bytes)
        count = run_installed(wheel, version)
        report = {'status':'PASS','version':version,'python':sys.version.split()[0], 'installed_tests':count,
                  'artifacts':{p.name:{'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size} for p in (wheel,sdist)}}
        (dist/'m1408-release-report.json').write_text(json.dumps(report, indent=2)+'\n', encoding='utf-8')
        print(f'M14.08 release: PASS. {count} installed-package tests passed.')
        print('Local archives verified; no publication performed.')
        return 0
    except (OSError, ValueError, subprocess.SubprocessError, KeyError, tarfile.TarError, zipfile.BadZipFile) as exc:
        print(f'M14.08 release: FAIL. {exc}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
