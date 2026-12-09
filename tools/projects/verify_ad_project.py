#!/usr/bin/env python3
"""Native gate for V8 independent replay, source identity and local file CLI."""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
import ad_archive as ad
import project_archive as shared
ROOT=Path(__file__).resolve().parents[2]
EXPECTED={'manual':'READY','linked-reject':'READY','included-water':'READY','annual-base-manual':'READY','cysteine':'READY','zero-route':'READY','full-route':'READY','half-conversion':'READY','thermophilic':'READY','zero-conversion':'READY','zero-manual-feed':'READY','missing-ad':'MISSING_INPUT','missing-base-period':'MISSING_INPUT','invalid-base-period':'INVALID','unknown-stream':'INVALID','bad-fraction':'INVALID','bad-component-order':'INVALID','missing-chemistry':'INVALID','extra-settings':'INVALID','bad-heat-efficiency':'INVALID','invalid-manual-missing':'INVALID','bad-biodegradable-inventory':'INVALID','sold-product-conflict':'INVALID','sold-product-zero-route':'READY','unsold-product':'READY','landfill-route-conflict':'INVALID','landfill-zero-route':'READY','material-linked-external':'READY','inert-provenance':'READY'}

def sha(b):return hashlib.sha256(b).hexdigest()
def verify_identity():
    pins=ad.CONTRACT['sourcePins'];shared.require(len(pins)==8,'Unexpected V8 source scope')
    for name,h in pins.items():shared.require(sha((ROOT/name).read_bytes().replace(b'\r\n',b'\n'))==h,'V8 source pin mismatch: '+name)
    shared.require(ad.MODEL['fingerprint']=='sha256:'+sha(json.dumps(pins,sort_keys=True,separators=(',',':')).encode('utf-8')),'V8 fingerprint mismatch')
    return ad.MODEL['fingerprint']

def run(args,env,expected=0):
    p=subprocess.run(list(map(str,args)),cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=240)
    shared.require(p.returncode==expected,'Unexpected CLI exit: '+repr(args)+' '+p.stderr.decode('utf-8',errors='replace')[-2500:]);return p.stdout

def cli_checks(folder,env):
    results=[]
    base=ROOT/'data/mrf/mrf-teaching.openenviro';original=base.read_bytes();manual=shared.read_json((folder/'manual.json').read_bytes())
    config=folder/'attachment.json';config.write_bytes(shared.json_bytes({k:manual[k] for k in ('ad','provenance')}))
    for language,cli in [('typescript',['node','tools/projects/ad_project_cli.mjs']),('python',[sys.executable,'-B','tools/projects/ad_archive.py'])]:
        def invoke(name,*args,exit=0):
            value=run([*cli,*args],env,exit);results.append(language+':'+name);return value
        def parse(data):return json.loads(data)
        out=folder/(language+'-attach.openenviro');invoke('attach','attach',base,'--settings',config,'--out',out)
        shared.require(shared.results_agree(ad.inspect_archive(out.read_bytes())['document'],manual),'Attach changed the base or settings')
        before=out.read_bytes();invoke('no-overwrite','attach',base,'--settings',config,'--out',out,exit=2);shared.require(out.read_bytes()==before and base.read_bytes()==original,'Existing data was changed')
        shared.require(parse(invoke('inspect','inspect',out))['replay']['status']=='READY','Inspection not ready')
        shared.require(parse(invoke('replay','replay',out))['status']=='READY','Replay not ready')
        shared.require(parse(invoke('validate','validate',folder/'missing-ad.json'))['status']=='MISSING_INPUT','Missing data hidden')
        copy=folder/(language+'-pack.openenviro');invoke('pack','pack',folder/'linked-reject.json','--out',copy);shared.require(ad.inspect_archive(copy.read_bytes())['replay']['status']=='READY','Pack not ready')
        draft=folder/(language+'-draft.openenviro');invoke('reject-implicit-draft','pack',folder/'missing-ad.json','--out',draft,exit=2);shared.require(not draft.exists(),'Implicit draft written')
        invoke('explicit-draft','pack',folder/'missing-ad.json','--allow-draft','--out',draft);shared.require(ad.inspect_archive(draft.read_bytes())['replay']['status']=='MISSING_INPUT','Draft status lost')
        invalid=folder/(language+'-invalid.openenviro');invoke('reject-invalid','pack',folder/'sold-product-conflict.json','--allow-draft','--out',invalid,exit=2);shared.require(not invalid.exists(),'Invalid project written')
        invoke('reject-wrong-extension','pack',folder/'manual.json','--out',folder/(language+'.txt'),exit=2)
        old=ROOT/'data/projects/synthetic-medium.openenviro';shared.require(parse(invoke('old-read','inspect',old))['kind']=='project','V1 not readable')
        invoke('reject-old-attach','attach',old,'--settings',config,'--out',invalid,exit=2);shared.require(not invalid.exists(),'Unexpected V1 conversion')
        bad=folder/(language+'-bad.openenviro');damaged=bytearray(before);damaged[100]^=1;bad.write_bytes(damaged);invoke('corrupt-archive','inspect',bad,exit=2)
    return results

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',type=Path,required=True);args=p.parse_args();fingerprint=verify_identity();env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1',PYTHONPATH=str(ROOT/'packages/python/src'))
    # unittest writes the test report to stderr; capture it separately for exact count.
    proc=subprocess.run([sys.executable,'-B','-m','unittest','discover','-s','tools/projects','-p','test_ad_archive.py'],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=240)
    text=proc.stdout.decode('utf-8',errors='replace');counts=re.findall(r'^Ran (\d+) tests? in ',text,re.M);shared.require(proc.returncode==0 and counts==['20'] and re.search(r'^OK\s*$',text,re.M),'Missing exact V8 Python tests: '+text[-2500:])
    cases=[]
    with tempfile.TemporaryDirectory(prefix='openenviro V8 archive ') as temp:
        folder=Path(temp);generated=json.loads(run(['node','tools/projects/ad_project_fixtures.mjs','generate',folder],env));shared.require(generated=={'status':'PASS','cases':len(EXPECTED)},'Missing TS cases')
        for name,status in EXPECTED.items():
            source=(folder/(name+'.openenviro')).read_bytes();checked=ad.inspect_archive(source);shared.require(checked['replay']['status']==status,'V8 status drift: '+name);python=ad.pack_project(checked['document']);(folder/(name+'.python.openenviro')).write_bytes(python);cases.append({'id':name,'status':status,'typescriptSha256':sha(source),'pythonSha256':sha(python),'typescriptBytes':len(source),'pythonBytes':len(python)})
        shared.require(json.loads(run(['node','tools/projects/ad_project_fixtures.mjs','verify',folder],env))==generated,'Missing Python-to-TypeScript verification')
        checks=cli_checks(folder,env)
    shared.require(len(checks)==26 and len(set(checks))==26,'Incomplete CLI checks')
    report={'status':'PASS','scope':'V8_AD_MRF_PROJECT_REPLAY','modelFingerprint':fingerprint,'pythonTests':20,'crossLanguageCases':len(cases),'directions':['TypeScript -> Python','Python -> TypeScript'],'cliChecks':checks,'cases':cases,'networkAccess':'NO_NETWORK_OPERATIONS_IN_REPLAYER_OR_CLI','archiveExtraction':False,'scientificExternalAcceptance':'NOT_PERFORMED'}
    args.out.parent.mkdir(parents=True,exist_ok=True);args.out.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf-8');print('V8 AD ARCHIVE PASS: 29 two-way cases, 20 Python tests, 26 local CLI checks');return 0
if __name__=='__main__':
    try:sys.exit(main())
    except (OSError,ValueError,RuntimeError,subprocess.SubprocessError) as e:print('V8 AD ARCHIVE FAIL:',e,file=sys.stderr);sys.exit(1)
