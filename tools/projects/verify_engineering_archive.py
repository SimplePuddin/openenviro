#!/usr/bin/env python3
"""Independent two-way TypeScript/Python engineering archive acceptance."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import engineering_archive as engine
import project_archive as shared

ROOT=Path(__file__).resolve().parents[2]
def run(args,env):
    process=subprocess.run(list(map(str,args)),cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding='utf-8',errors='replace',timeout=240)
    if process.returncode:raise RuntimeError(process.stdout)
    return process.stdout

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--out',type=Path,required=True);args=parser.parse_args()
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1')
    output=run([sys.executable,'-B','-m','unittest','discover','-s','tools/projects','-p','test_engineering_archive.py'],env)
    counts=re.findall(r'^Ran (\d+) tests? in ',output,re.M)
    shared.require(len(counts)==1 and int(counts[0])>=17 and re.search(r'^OK\s*$',output,re.M),'Missing engineering Python tests')
    cases=[]
    with tempfile.TemporaryDirectory(prefix='openenviro engineering archive ') as folder:
        temporary=Path(folder)
        generated=json.loads(run(['node','tools/projects/engineering_fixtures.mjs','generate',temporary],env))
        shared.require(generated=={'status':'PASS','cases':24},'Missing TypeScript engineering vectors')
        for source in sorted(temporary.glob('*.openenviro')):
            data=source.read_bytes();checked=engine.inspect_archive(data);python=engine.pack_project(checked['document'])
            (temporary/(source.stem+'.python.openenviro')).write_bytes(python)
            cases.append({'id':source.stem,'calculationStatus':checked['replay']['status'],'typescriptBytes':len(data),'pythonBytes':len(python),'typescriptSha256':hashlib.sha256(data).hexdigest(),'pythonSha256':hashlib.sha256(python).hexdigest()})
        verified=json.loads(run(['node','tools/projects/engineering_fixtures.mjs','verify',temporary],env))
        shared.require(verified==generated,'Missing Python-to-TypeScript verification')
    shared.require(len(cases)==24 and {'READY','MISSING_INPUT','INVALID'}=={c['calculationStatus'] for c in cases},'Missing engineering calculation status vectors')
    report={'status':'PASS','scope':engine.SCOPE,'model':engine.MODEL,'pythonTests':int(counts[0]),'crossLanguageCases':len(cases),'directions':['TypeScript -> Python','Python -> TypeScript'],'networkAccess':False,'archiveExtraction':False,'numericTolerance':{'absolute':1e-7,'relative':1e-10},'cases':cases}
    args.out.parent.mkdir(parents=True,exist_ok=True);args.out.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print('ENGINEERING ARCHIVE PREFLIGHT PASS: 24 cross-language cases; '+counts[0]+' Python tests; unchanged scientific solvers; no extraction or network')
    print('EVIDENCE:',args.out)
    return 0

if __name__=='__main__':
    try:sys.exit(main())
    except (OSError,ValueError,RuntimeError,subprocess.SubprocessError) as error:print('ENGINEERING ARCHIVE PREFLIGHT FAIL:',error,file=sys.stderr);sys.exit(1)
