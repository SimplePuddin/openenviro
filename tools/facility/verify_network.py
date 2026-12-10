"""Cross-language validation of the detached gross-mass network adapters.
Runs actual TypeScript and Python implementations; never publishes anything.
"""
import argparse
import json
import math
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'packages/python/src'))
from openenviro import make_thermal_record, make_thermal_facility_network  # noqa: E402


def compare(a, b, path=''):
    if type(a) in (int, float) and type(b) in (int, float):
        if not math.isclose(a, b, rel_tol=1e-10, abs_tol=1e-7):
            raise ValueError(f'Parity mismatch at {path}: {a} != {b}')
        return 1
    if type(a) is not type(b):
        raise ValueError(f'Type mismatch at {path}')
    if isinstance(a, dict):
        if a.keys() != b.keys(): raise ValueError(f'Key mismatch at {path}')
        return sum(compare(a[k], b[k], path+'/'+k) for k in a)
    if isinstance(a, list):
        if len(a) != len(b): raise ValueError(f'Length mismatch at {path}')
        return sum(compare(x, y, path+'/'+str(i)) for i, (x, y) in enumerate(zip(a, b)))
    if a != b: raise ValueError(f'Value mismatch at {path}')
    return 0


def clean_source_identity():
    status = subprocess.check_output(['git','status','--porcelain=v1','--untracked-files=all'],cwd=ROOT,timeout=20)
    if status:
        raise ValueError('Unclean source cannot produce a parity receipt:\n' + status.decode('utf-8','replace')[:4000])
    commit = subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True,timeout=20).strip()
    tree = subprocess.check_output(['git','rev-parse','HEAD^{tree}'],cwd=ROOT,text=True,timeout=20).strip()
    return commit, tree


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path)
    args = parser.parse_args()
    if args.out is not None and args.out.resolve().is_relative_to(ROOT):
        raise ValueError('Report must be outside repository')
    commit, tree = clean_source_identity()
    cases = json.loads((ROOT/'docs/models/thermal-reference-vectors.json').read_bytes())['vectors']
    if len(cases) != 7 or len({case['id'] for case in cases}) != 7:
        raise ValueError('Incomplete thermal reference inventory')
    expected = []
    for case in cases:
        record = make_thermal_record(case['operation'], case['input'])
        d = {k:'terminal-'+k for k in record['result']['products']}; d['bypass']='bypass-store'
        expected.append(make_thermal_facility_network(json.dumps(record, allow_nan=False), d))
    source = """import {makeThermalRecord} from './packages/core/src/thermalRecord.ts';
import {makeThermalFacilityNetwork} from './packages/core/src/facilityNetwork.ts';
let raw='';for await(const chunk of process.stdin)raw+=chunk;
const result=JSON.parse(raw).map(v=>{const record=makeThermalRecord(v.operation,v.input);const d=Object.fromEntries(Object.keys(record.result.products).map(k=>[k,'terminal-'+k]));d.bypass='bypass-store';return makeThermalFacilityNetwork(JSON.stringify(record),d);});
console.log(JSON.stringify(result));"""
    env = os.environ.copy(); env.pop('NODE_OPTIONS', None); env.pop('NODE_PATH', None)
    actual = json.loads(subprocess.run(['node','--experimental-strip-types','--input-type=module','-e',source],cwd=ROOT,input=json.dumps(cases),capture_output=True,encoding='utf-8',errors='strict',check=True,timeout=60,env=env).stdout)
    numeric = compare(expected, actual)
    if numeric < 406: raise ValueError('Incomplete numerical parity')
    if clean_source_identity() != (commit, tree):
        raise ValueError('Source identity changed during facility parity')
    report = dict(status='PASS',scope='DETACHED_THERMAL_ROUTING_PARITY',cases=len(cases),numericFields=numeric,externalAcceptance='NOT_ESTABLISHED',commit=commit,tree=tree)
    text = json.dumps(report,sort_keys=True,indent=2,allow_nan=False)+'\n'
    if args.out is not None:
        args.out.parent.mkdir(parents=True,exist_ok=True)
        with args.out.open('x',encoding='utf-8',newline='\n') as f: f.write(text)
    print(text,end='')


if __name__=='__main__': main()
