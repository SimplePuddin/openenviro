"""Fresh exact-case Studio tests, real browser tasks, downloadable input replay."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest
from workspace import HERE, ROOT, need, digest, parse, encode, bundle_inputs
from example import fixture
sys.path.insert(0,str(ROOT/'tools/unified'))
from optimizer_report import run_suite
from scientific_studio_evidence import verify


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',type=Path,required=True);a=p.parse_args();out=a.out.resolve();need(not out.is_relative_to(ROOT),'Evidence outside source');out.mkdir(parents=True,exist_ok=False)
    tests=run_suite(unittest.defaultTestLoader.discover(str(HERE),pattern='test_workspace.py'),sys.stderr)
    (out/'tests.json').write_bytes(encode(tests));need(tests['status']=='PASS','Scientific Studio unit tests')
    f=out/'fixtures';f.mkdir();raw,review,c=fixture();(f/'profile.oeprofile.json').write_bytes(raw);(f/'baseline.openenviro').write_bytes(c['archive']);(f/'review.json').write_bytes(review)
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1');env.pop('NODE_OPTIONS',None) # browser CDP needs local loopback; bridge itself explicitly denies external Node network
    with (out/'browser.log').open('xb') as log:
        p=subprocess.run(['node',str(HERE/'verify_browser.mjs'),sys.executable,str(out/'browser'),str(f)],cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=300)
    if p.returncode: print((out/'browser.log').read_bytes()[-3500:].decode('utf8','replace'),file=sys.stderr);raise RuntimeError('Scientific Studio real browser gate failed')
    receipt=verify(out);(out/'receipt.json').write_bytes(encode(receipt));print(encode(receipt).decode(),flush=True)

if __name__=='__main__':main()
