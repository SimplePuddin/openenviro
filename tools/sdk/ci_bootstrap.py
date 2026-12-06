"""Prepare a dedicated Python CI interpreter and verify editable source identity."""
from __future__ import annotations
import argparse, os, subprocess, sys
from pathlib import Path
from quality import clean_env

CHECK = r"""
import importlib.metadata as md, pathlib, sys, openenviro
root = pathlib.Path(sys.argv[1]).resolve()
expected = (root / 'packages/python/src/openenviro/__init__.py').resolve()
actual = pathlib.Path(openenviro.__file__).resolve()
if actual != expected:
    raise SystemExit(f'Wrong isolated SDK source: {actual}; expected {expected}')
if md.version('openenviro') != openenviro.__version__:
    raise SystemExit('Installed SDK version metadata differs from source')
print('ISOLATED SDK SOURCE AND METADATA PASS:', openenviro.__version__)
"""

def verify(root: Path, python: str = sys.executable):
    return subprocess.run([python,'-I','-c',CHECK,str(root)],cwd=root,env=clean_env(),check=True,timeout=60)

def prepare(root: Path, python: str = sys.executable):
    if not (root/'packages/python/pyproject.toml').is_file():
        raise ValueError('OpenEnviro Python project missing')
    # Install into the caller-selected CI/temporary interpreter, never global or user site.
    # --no-deps on the SDK preserves the runtime dependency-free contract.
    commands = ([python,'-m','pip','install','--disable-pip-version-check','build','twine'],
                [python,'-m','pip','install','--disable-pip-version-check','--no-deps','-e',str(root/'packages/python')])
    for cmd in commands:
        subprocess.run(cmd,cwd=root,env=clean_env(),check=True,timeout=600)
    verify(root,python)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root',default='.')
    p.add_argument('--verify-only',action='store_true')
    a=p.parse_args(); root=Path(a.root).resolve()
    if a.verify_only: verify(root)
    else: prepare(root)
    return 0

if __name__=='__main__': sys.exit(main())
