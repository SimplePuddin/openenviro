"""Fresh scientific tests, public synthetic example and independent export checks."""
import argparse
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
import zipfile
from bounds import HERE,ROOT,sha,encode,need,parse
from gate_evidence import verify_bundle,verify_evidence
from optimizer_report import run_suite
from study_host import evaluate,input_files
from report import export


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',required=True,type=Path);a=p.parse_args()
    out=a.out.resolve();need(not out.exists() and not out.is_relative_to(ROOT),'output must be outside source')
    suite=unittest.defaultTestLoader.discover(str(HERE));tests=run_suite(suite,sys.stderr)
    expected=parse((HERE/'gate-inventory.json').read_bytes())['tests']
    need(tests['status']=='PASS' and sorted(tests['passed'])==sorted(expected),'science test inventory or failures')
    with TemporaryDirectory(dir=out.parent) as temp:
        dest=Path(temp)/'example';r=evaluate(input_files(HERE),example=True);export(r,dest,sha(r))
        bundle=Path(temp)/'science-example.zip'
        with zipfile.ZipFile(bundle,'x',zipfile.ZIP_DEFLATED) as z:
            for path in sorted(dest.rglob('*')):
                if path.is_file():z.write(path,path.relative_to(dest).as_posix())
        raw=bundle.read_bytes();report=encode(dict(status='PASS',tests=tests,study=verify_bundle(raw)))
        verify_evidence(report,raw)
        with out.open('xb') as f:f.write(raw)
    print(report.decode('utf8'),flush=True)


if __name__=='__main__':main()
