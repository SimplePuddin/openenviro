#!/usr/bin/env python3
"""Independent two-way TypeScript/Python V7 MRF archive acceptance."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import mrf_archive as mrf
import project_archive as shared

ROOT=Path(__file__).resolve().parents[2]
# Deliberately literal: packaging independently reads this map with ast.literal_eval.
EXPECTED={'teaching': 'READY', 'included-water': 'READY', 'linked-generated': 'READY', 'annual-landfill': 'READY', 'custom-names-decimals': 'READY', 'potential-revenue': 'READY', 'linked-share': 'READY', 'zero-linked-share': 'READY', 'zero-capacity': 'READY', 'partial-capacity': 'READY', 'zero-hours': 'READY', 'partial-availability': 'READY', 'no-products': 'INVALID', 'all-other': 'READY', 'zero-manual-feed': 'READY', 'all-water-components': 'READY', 'annual-partial-range': 'READY', 'annual-no-diversion': 'READY', 'annual-all-external': 'READY', 'annual-zero-share': 'READY', 'annual-zero-city': 'READY', 'published-missing-citation': 'READY', 'inert-unicode': 'READY', 'opaque-component-ids': 'READY', 'missing-period': 'MISSING_INPUT', 'missing-feed-mass': 'MISSING_INPUT', 'missing-stage-hours': 'MISSING_INPUT', 'missing-allocation': 'MISSING_INPUT', 'missing-stages': 'MISSING_INPUT', 'missing-price': 'MISSING_INPUT', 'missing-price-source': 'MISSING_INPUT', 'missing-currency': 'MISSING_INPUT', 'missing-annual-start': 'MISSING_INPUT', 'missing-annual-assumption': 'MISSING_INPUT', 'missing-terminal-destination': 'MISSING_INPUT', 'missing-base-city': 'MISSING_INPUT', 'included-missing-water': 'MISSING_INPUT', 'invalid-mass-balance': 'INVALID', 'invalid-allocation-sum': 'INVALID', 'negative-feed': 'INVALID', 'invalid-hours': 'INVALID', 'invalid-price-date': 'INVALID', 'source-identity-mismatch': 'INVALID', 'annual-wrong-source': 'INVALID', 'annual-outside-calendar': 'INVALID', 'duplicate-terminal-route': 'INVALID', 'unknown-terminal-route': 'INVALID', 'manual-annual-link': 'INVALID', 'invalid-base-material': 'INVALID', 'overflow-stage-capacity': 'INVALID'}
def run(args,env):
    process=subprocess.run(list(map(str,args)),cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding='utf-8',errors='replace',timeout=240)
    if process.returncode:raise RuntimeError(process.stdout)
    return process.stdout

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--out',type=Path,required=True);args=parser.parse_args()
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1')
    output=run([sys.executable,'-B','-m','unittest','discover','-s','tools/projects','-p','test_mrf_archive.py'],env)
    counts=re.findall(r'^Ran (\d+) tests? in ',output,re.M)
    shared.require(len(counts)==1 and int(counts[0])>=30 and re.search(r'^OK\s*$',output,re.M),'Missing MRF Python tests')
    cases=[]
    with tempfile.TemporaryDirectory(prefix='openenviro MRF archive ') as folder:
        temporary=Path(folder);generated=json.loads(run(['node','tools/projects/mrf_fixtures.mjs','generate',temporary],env))
        shared.require(generated=={'status':'PASS','cases':len(EXPECTED)},'Missing TypeScript MRF vectors')
        for source in sorted(temporary.glob('*.openenviro')):
            data=source.read_bytes();checked=mrf.inspect_archive(data);python=mrf.pack_project(checked['document'])
            (temporary/(source.stem+'.python.openenviro')).write_bytes(python)
            cases.append({'id':source.stem,'calculationStatus':checked['replay']['status'],'typescriptBytes':len(data),'pythonBytes':len(python),
                          'typescriptSha256':hashlib.sha256(data).hexdigest(),'pythonSha256':hashlib.sha256(python).hexdigest()})
        verified=json.loads(run(['node','tools/projects/mrf_fixtures.mjs','verify',temporary],env))
        shared.require(verified==generated,'Missing Python-to-TypeScript verification')
    shared.require(len(cases)==len(EXPECTED) and {c['id']:c['calculationStatus'] for c in cases}==EXPECTED,'Missing or altered MRF case identity or calculation status')
    report={'status':'PASS','scope':mrf.SCOPE,'model':mrf.MODEL,'pythonTests':int(counts[0]),'crossLanguageCases':len(cases),
            'directions':['TypeScript -> Python','Python -> TypeScript'],'networkAccess':False,'archiveExtraction':False,
            'numericTolerance':{'absolute':1e-7,'relative':1e-10},'cases':cases}
    args.out.parent.mkdir(parents=True,exist_ok=True);args.out.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print('MRF ARCHIVE PREFLIGHT PASS: '+str(len(cases))+' cross-language cases; '+counts[0]+' Python tests; genuine Python MRF and landfill SDK; no extraction or network')
    print('EVIDENCE:',args.out);return 0

if __name__=='__main__':
    try:sys.exit(main())
    except (OSError,ValueError,RuntimeError,subprocess.SubprocessError) as error:print('MRF ARCHIVE PREFLIGHT FAIL:',error,file=sys.stderr);sys.exit(1)
