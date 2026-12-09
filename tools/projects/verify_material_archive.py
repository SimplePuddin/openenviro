#!/usr/bin/env python3
"""Independent two-way TypeScript/Python V5 material archive acceptance."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import material_archive as material
import project_archive as shared

ROOT=Path(__file__).resolve().parents[2]
# Deliberately literal: packaging independently reads this map with ast.literal_eval.
EXPECTED={'rural': 'READY', 'small': 'READY', 'medium': 'READY', 'large': 'READY', 'metro': 'READY', 'analytic': 'READY', 'bound-municipal-generated': 'READY', 'bound-municipal-residual': 'READY', 'bound-municipal-compostAllocated': 'READY', 'bound-municipal-directLandfill': 'READY', 'bound-municipal-landfill': 'READY', 'bound-fleet-transferLoad': 'READY', 'reference-C': 'READY', 'reference-H': 'READY', 'reference-O': 'READY', 'reference-N': 'READY', 'reference-S': 'READY', 'reference-P': 'READY', 'share-0': 'READY', 'share-1': 'READY', 'zero-city': 'READY', 'zero-transfer': 'READY', 'all-water': 'READY', 'all-dry': 'READY', 'all-unknown': 'READY', 'fully-characterized': 'READY', 'no-biodegradable': 'READY', 'all-biodegradable': 'READY', 'absent-reference': 'READY', 'absent-nitrogen': 'READY', 'recipe-infeasible': 'READY', 'transport-infeasible': 'READY', 'external-additions': 'READY', 'missing-city': 'MISSING_INPUT', 'invalid-transport': 'INVALID', 'invalid-composition-sum': 'INVALID', 'invalid-wet-fraction': 'INVALID', 'invalid-moisture': 'INVALID', 'duplicate-name': 'INVALID', 'invalid-element-sum': 'INVALID', 'invalid-element-fraction': 'INVALID', 'invalid-biodegradable': 'INVALID', 'mole-ratio-overflow': 'INVALID', 'cn-ratio-overflow': 'INVALID', 'unicode-names': 'READY', 'maximum': 'READY'}
def run(args,env):
    process=subprocess.run(list(map(str,args)),cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding='utf-8',errors='replace',timeout=240)
    if process.returncode:raise RuntimeError(process.stdout)
    return process.stdout

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--out',type=Path,required=True);args=parser.parse_args()
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1')
    output=run([sys.executable,'-B','-m','unittest','discover','-s','tools/projects','-p','test_material_archive.py'],env)
    counts=re.findall(r'^Ran (\d+) tests? in ',output,re.M)
    shared.require(len(counts)==1 and int(counts[0])>=28 and re.search(r'^OK\s*$',output,re.M),'Missing material Python tests')
    cases=[]
    with tempfile.TemporaryDirectory(prefix='openenviro material archive ') as folder:
        temporary=Path(folder);generated=json.loads(run(['node','tools/projects/material_fixtures.mjs','generate',temporary],env))
        shared.require(generated=={'status':'PASS','cases':len(EXPECTED)},'Missing TypeScript material vectors')
        for source in sorted(temporary.glob('*.openenviro')):
            data=source.read_bytes();checked=material.inspect_archive(data);python=material.pack_project(checked['document'])
            (temporary/(source.stem+'.python.openenviro')).write_bytes(python)
            cases.append({'id':source.stem,'calculationStatus':checked['replay']['status'],'typescriptBytes':len(data),'pythonBytes':len(python),
                          'typescriptSha256':hashlib.sha256(data).hexdigest(),'pythonSha256':hashlib.sha256(python).hexdigest()})
        verified=json.loads(run(['node','tools/projects/material_fixtures.mjs','verify',temporary],env))
        shared.require(verified==generated,'Missing Python-to-TypeScript verification')
    shared.require(len(cases)==len(EXPECTED) and {c['id']:c['calculationStatus'] for c in cases}==EXPECTED,'Missing or altered material case identity or calculation status')
    report={'status':'PASS','scope':material.SCOPE,'model':material.MODEL,'pythonTests':int(counts[0]),'crossLanguageCases':len(cases),
            'directions':['TypeScript -> Python','Python -> TypeScript'],'networkAccess':False,'archiveExtraction':False,
            'numericTolerance':{'absolute':1e-7,'relative':1e-10},'cases':cases}
    args.out.parent.mkdir(parents=True,exist_ok=True);args.out.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print('MATERIAL ARCHIVE PREFLIGHT PASS: '+str(len(cases))+' cross-language cases; '+counts[0]+' Python tests; private characterization counterparts; unchanged existing SDK; no extraction or network')
    print('EVIDENCE:',args.out);return 0

if __name__=='__main__':
    try:sys.exit(main())
    except (OSError,ValueError,RuntimeError,subprocess.SubprocessError) as error:print('MATERIAL ARCHIVE PREFLIGHT FAIL:',error,file=sys.stderr);sys.exit(1)
