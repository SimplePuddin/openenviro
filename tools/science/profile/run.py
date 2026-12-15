"""OpenEnviro Studio profile to annual science, without project mutation."""
import argparse
from pathlib import Path
import sys
from bridge import bounded_file,prepare,run,PROFILE_MAX


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('action',choices=('prepare','run'))
    p.add_argument('--profile',required=True,type=Path);p.add_argument('--archive',type=Path)
    p.add_argument('--review',type=Path);p.add_argument('--out',required=True,type=Path)
    a=p.parse_args();raw=bounded_file(a.profile,PROFILE_MAX);archive=bounded_file(a.archive,1048576) if a.archive else None
    if a.action=='prepare':
        if a.review:p.error('prepare does not accept --review')
        dest=prepare(raw,a.out,archive);print('REVIEW REQUIRED:',dest/'review-guide.html');return 0
    if not a.review:p.error('run requires --review')
    dest,b=run(raw,bounded_file(a.review,1048576),a.out,archive)
    print(b['studyStatus'],dest);return 0 if b['studyStatus']=='PREVIEW' else 2


if __name__=='__main__':
    try:sys.exit(main())
    except (ValueError,OSError,TypeError,KeyError,RuntimeError) as e:print('STOP:',str(e)[:700],file=sys.stderr);sys.exit(1)
