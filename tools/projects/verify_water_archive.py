#!/usr/bin/env python3
"""Independent two-way TypeScript/Python V6 water archive acceptance."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import water_archive as water
import project_archive as shared

ROOT=Path(__file__).resolve().parents[2]
# Deliberately literal: packaging independently reads this map with ast.literal_eval.
EXPECTED={'teaching': 'READY', 'analytic': 'READY', 'phase-active': 'READY', 'phase-closed': 'READY', 'hydrology-only': 'READY', 'quality-only': 'READY', 'flow-collected': 'READY', 'flow-leakage': 'READY', 'flow-drainage': 'READY', 'annual': 'READY', 'zero-water': 'READY', 'zero-concentrations': 'READY', 'zero-capacity': 'READY', 'zero-operating-days': 'READY', 'no-collection': 'READY', 'all-runoff': 'READY', 'dry-storage-carry': 'READY', 'area-zero-retains-storage': 'READY', 'published-empty-citation': 'READY', 'inert-unicode': 'READY', 'missing-hydrology': 'MISSING_INPUT', 'missing-precipitation': 'MISSING_INPUT', 'missing-storage': 'MISSING_INPUT', 'missing-area': 'MISSING_INPUT', 'missing-period': 'MISSING_INPUT', 'missing-month': 'MISSING_INPUT', 'empty-periods': 'MISSING_INPUT', 'missing-quality-source': 'MISSING_INPUT', 'missing-concentration': 'MISSING_INPUT', 'treatment-without-quality': 'MISSING_INPUT', 'missing-treatment-capacity': 'MISSING_INPUT', 'missing-treatment-fate': 'MISSING_INPUT', 'invalid-runoff': 'INVALID', 'negative-area': 'INVALID', 'calendar-gap': 'INVALID', 'quality-calendar-mismatch': 'INVALID', 'treatment-calendar-mismatch': 'INVALID', 'treatment-pollutant-mismatch': 'INVALID', 'treatment-zero-recovery-positive-product': 'INVALID', 'treatment-full-recovery-positive-concentrate': 'INVALID', 'invalid-operating-days': 'INVALID', 'overflow-rain': 'INVALID', 'overflow-load': 'INVALID', 'phase-missing-id': 'MISSING_INPUT', 'phase-not-found': 'INVALID', 'phase-wrong-year': 'INVALID', 'phase-double-count': 'INVALID', 'missing-base-city': 'MISSING_INPUT', 'invalid-base-material': 'INVALID'}
def run(args,env):
    process=subprocess.run(list(map(str,args)),cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding='utf-8',errors='replace',timeout=240)
    if process.returncode:raise RuntimeError(process.stdout)
    return process.stdout

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--out',type=Path,required=True);args=parser.parse_args()
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1')
    output=run([sys.executable,'-B','-m','unittest','discover','-s','tools/projects','-p','test_water_archive.py'],env)
    counts=re.findall(r'^Ran (\d+) tests? in ',output,re.M)
    shared.require(len(counts)==1 and int(counts[0])>=28 and re.search(r'^OK\s*$',output,re.M),'Missing water Python tests')
    cases=[]
    with tempfile.TemporaryDirectory(prefix='openenviro water archive ') as folder:
        temporary=Path(folder);generated=json.loads(run(['node','tools/projects/water_fixtures.mjs','generate',temporary],env))
        shared.require(generated=={'status':'PASS','cases':len(EXPECTED)},'Missing TypeScript water vectors')
        for source in sorted(temporary.glob('*.openenviro')):
            data=source.read_bytes();checked=water.inspect_archive(data);python=water.pack_project(checked['document'])
            (temporary/(source.stem+'.python.openenviro')).write_bytes(python)
            cases.append({'id':source.stem,'calculationStatus':checked['replay']['status'],'typescriptBytes':len(data),'pythonBytes':len(python),
                          'typescriptSha256':hashlib.sha256(data).hexdigest(),'pythonSha256':hashlib.sha256(python).hexdigest()})
        verified=json.loads(run(['node','tools/projects/water_fixtures.mjs','verify',temporary],env))
        shared.require(verified==generated,'Missing Python-to-TypeScript verification')
    shared.require(len(cases)==len(EXPECTED) and {c['id']:c['calculationStatus'] for c in cases}==EXPECTED,'Missing or altered water case identity or calculation status')
    report={'status':'PASS','scope':water.SCOPE,'model':water.MODEL,'pythonTests':int(counts[0]),'crossLanguageCases':len(cases),
            'directions':['TypeScript -> Python','Python -> TypeScript'],'networkAccess':False,'archiveExtraction':False,
            'numericTolerance':{'absolute':1e-7,'relative':1e-10},'cases':cases}
    args.out.parent.mkdir(parents=True,exist_ok=True);args.out.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print('WATER ARCHIVE PREFLIGHT PASS: '+str(len(cases))+' cross-language cases; '+counts[0]+' Python tests; genuine Python leachate SDK; no extraction or network')
    print('EVIDENCE:',args.out);return 0

if __name__=='__main__':
    try:sys.exit(main())
    except (OSError,ValueError,RuntimeError,subprocess.SubprocessError) as error:print('WATER ARCHIVE PREFLIGHT FAIL:',error,file=sys.stderr);sys.exit(1)
