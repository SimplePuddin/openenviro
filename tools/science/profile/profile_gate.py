"""Fresh profile transport cases plus independent example report verification."""
import argparse
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
import zipfile
from bridge import HERE,ROOT,need,encode,parse,run
from example import fixture
sys.path.insert(0,str(ROOT/'tools/unified'))
from optimizer_report import run_suite
from profile_evidence import verify_bundle,verify_evidence


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',type=Path,required=True);a=p.parse_args();out=a.out.resolve();need(not out.exists() and not out.is_relative_to(ROOT),'use new output outside source')
    tests=run_suite(unittest.defaultTestLoader.discover(str(HERE)),sys.stderr)
    expected=parse((HERE/'test-inventory.json').read_bytes())['tests'];need(tests['status']=='PASS' and sorted(tests['passed'])==sorted(expected),'profile exact test inventory')
    with TemporaryDirectory(dir=out.parent) as td:
        p,r,c=fixture();dest,b=run(p,r,Path(td)/'report',c['archive']);need(b['studyStatus']=='PREVIEW','profile example')
        bundle=Path(td)/'profile-example.zip'
        with zipfile.ZipFile(bundle,'x',zipfile.ZIP_DEFLATED) as z:
            for path in sorted(dest.rglob('*')):
                if path.is_file():z.write(path,path.relative_to(dest).as_posix())
        raw=bundle.read_bytes();receipt=encode(dict(status='PASS',tests=tests,study=verify_bundle(raw)));verify_evidence(receipt,raw)
        with out.open('xb') as f:f.write(raw)
    print(receipt.decode('utf8'),flush=True)

if __name__=='__main__':main()
