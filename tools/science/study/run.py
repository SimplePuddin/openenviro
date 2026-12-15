"""Run a detached Scientific Intelligence study. Never applies changes to the project."""
import argparse
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from bounds import HERE,ROOT,need,encode,sha
from study_host import evaluate,input_files,MAX_ARCHIVE
from report import export


def main():
    p=argparse.ArgumentParser(description=__doc__)
    group=p.add_mutually_exclusive_group(required=True)
    group.add_argument('--example',action='store_true',help='Explicit synthetic 25-year teaching example')
    group.add_argument('--archive',type=Path,help='Current shared-city V1 .openenviro archive')
    p.add_argument('--inputs',type=Path,help='Directory of three explicit JSON inputs; required for own archive')
    p.add_argument('--out',type=Path,required=True)
    a=p.parse_args()
    out=a.out.resolve();need(not out.exists() and not out.is_relative_to(ROOT),'choose an unused output outside the repository')
    need(a.example or a.inputs is not None,'provide explicit network, site and shocks files for archive')
    archive=None
    if a.archive is not None:
        with a.archive.open('rb') as f:archive=f.read(MAX_ARCHIVE+1)
        need(len(archive)<=MAX_ARCHIVE,'archive too large')
    r=evaluate(input_files(a.inputs or HERE),archive=archive,example=a.example)
    if r['status']!='PREVIEW':
        print(encode(r).decode('utf-8'));return 2
    out.parent.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory(dir=out.parent) as tmp:
        staged=Path(tmp)/'study';export(r,staged,sha(r))
        need(not out.exists(),'output already exists');staged.rename(out)
    print('READ_ONLY SCIENCE PREVIEW:',r['binding'])
    print('Report:',out/'review.html')
    return 0


if __name__=='__main__':
    try:sys.exit(main())
    except (ValueError,OSError,KeyError,TypeError,RuntimeError) as err:
        print('STOP:',str(err)[:700],file=sys.stderr);sys.exit(1)
