#!/usr/bin/env python3
"""Independent two-way TypeScript/Python V4 transport archive acceptance."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import transport_archive as transport
import project_archive as shared

ROOT=Path(__file__).resolve().parents[2]
# Deliberately literal: packaging independently reads this map with ast.literal_eval.
EXPECTED={
    'rural':'READY','small':'READY','medium':'READY','large':'READY','metro':'READY',
    'analytic':'READY',
    'bound-municipal-generated':'READY','bound-municipal-residual':'READY',
    'bound-municipal-compostAllocated':'READY','bound-municipal-directLandfill':'READY',
    'bound-municipal-landfill':'READY','bound-fleet-transferLoad':'READY',
    'share-0':'READY','share-1':'READY','mixed-loads':'READY','zero-manual':'READY','zero-stream':'READY',
    'hcs-infeasible':'READY','scs-infeasible':'READY','transfer-infeasible':'READY',
    'all-direct':'READY','all-transfer':'READY','recipe-infeasible':'READY',
    'external-additions':'READY','process-water-addition':'READY',
    'missing-city':'MISSING_INPUT','invalid-city':'INVALID','invalid-operations':'INVALID',
    'invalid-hcs':'INVALID','invalid-scs':'INVALID','invalid-transfer':'INVALID',
    'scs-unsafe-volume':'INVALID','scs-unsafe-mass':'INVALID',
    'hcs-overflow':'INVALID','scs-overflow':'INVALID','transfer-overflow':'INVALID',
    'unicode':'READY','maximum':'READY'
}
def run(args,env):
    process=subprocess.run(list(map(str,args)),cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding='utf-8',errors='replace',timeout=240)
    if process.returncode:raise RuntimeError(process.stdout)
    return process.stdout

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--out',type=Path,required=True);args=parser.parse_args()
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1')
    output=run([sys.executable,'-B','-m','unittest','discover','-s','tools/projects','-p','test_transport_archive.py'],env)
    counts=re.findall(r'^Ran (\d+) tests? in ',output,re.M)
    shared.require(len(counts)==1 and int(counts[0])>=26 and re.search(r'^OK\s*$',output,re.M),'Missing transport Python tests')
    cases=[]
    with tempfile.TemporaryDirectory(prefix='openenviro transport archive ') as folder:
        temporary=Path(folder);generated=json.loads(run(['node','tools/projects/transport_fixtures.mjs','generate',temporary],env))
        shared.require(generated=={'status':'PASS','cases':len(EXPECTED)},'Missing TypeScript transport vectors')
        for source in sorted(temporary.glob('*.openenviro')):
            data=source.read_bytes();checked=transport.inspect_archive(data);python=transport.pack_project(checked['document'])
            (temporary/(source.stem+'.python.openenviro')).write_bytes(python)
            cases.append({'id':source.stem,'calculationStatus':checked['replay']['status'],'typescriptBytes':len(data),'pythonBytes':len(python),
                          'typescriptSha256':hashlib.sha256(data).hexdigest(),'pythonSha256':hashlib.sha256(python).hexdigest()})
        verified=json.loads(run(['node','tools/projects/transport_fixtures.mjs','verify',temporary],env))
        shared.require(verified==generated,'Missing Python-to-TypeScript verification')
    shared.require(len(cases)==len(EXPECTED) and {c['id']:c['calculationStatus'] for c in cases}==EXPECTED,'Missing or altered transport case identity or calculation status')
    report={'status':'PASS','scope':transport.SCOPE,'model':transport.MODEL,'pythonTests':int(counts[0]),'crossLanguageCases':len(cases),
            'directions':['TypeScript -> Python','Python -> TypeScript'],'networkAccess':False,'archiveExtraction':False,
            'numericTolerance':{'absolute':1e-7,'relative':1e-10},'cases':cases}
    args.out.parent.mkdir(parents=True,exist_ok=True);args.out.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print('TRANSPORT ARCHIVE PREFLIGHT PASS: '+str(len(cases))+' cross-language cases; '+counts[0]+' Python tests; unchanged SDK solvers; no extraction or network')
    print('EVIDENCE:',args.out);return 0

if __name__=='__main__':
    try:sys.exit(main())
    except (OSError,ValueError,RuntimeError,subprocess.SubprocessError) as error:print('TRANSPORT ARCHIVE PREFLIGHT FAIL:',error,file=sys.stderr);sys.exit(1)
