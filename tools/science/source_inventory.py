#!/usr/bin/env python3
"""Create a local review inventory of source annotations, not a license verdict."""
import argparse
import json
from pathlib import Path
import re

ROOT=Path(__file__).resolve().parents[2]
PATTERN=re.compile(r'ENVE\s*307|Sakarya|course equations|EPA\b|IPCC\b|Buswell|JRC\b|GHG Protocol',re.I)


def inventory(root):
    rows=[]
    for base,extension in [('packages/core/src','*.ts'),('packages/python/src/openenviro','*.py')]:
        for path in sorted((root/base).glob(extension)):
            if not path.is_file() or path.is_symlink():continue
            for number,line in enumerate(path.read_text(encoding='utf-8').splitlines(),1):
                if PATTERN.search(line):rows.append(dict(path=path.relative_to(root).as_posix(),line=number,annotation=line.strip()[:500],status='REVIEW_LEAD'))
    return dict(schema_version=1,status='INVENTORY_ONLY',notice='String matches are leads, not proof of source origin, permission or correctness.',matches=rows)


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--root',type=Path,default=ROOT);ap.add_argument('--out',type=Path,required=True);a=ap.parse_args();report=inventory(a.root.resolve());a.out.parent.mkdir(parents=True,exist_ok=True);a.out.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf-8');print('SOURCE ANNOTATION REVIEW LEADS:',len(report['matches']))

if __name__=='__main__':main()
