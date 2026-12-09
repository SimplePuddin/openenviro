#!/usr/bin/env python3
"""V9 gate: independently replayed archives, exact source identity and real local file CLI."""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
import wte_archive as wte
import project_archive as shared
ROOT=Path(__file__).resolve().parents[2]
EXPECTED={
 **dict.fromkeys('manual-v7 manual-v8 manual-v8-linked-ad manual-water manual-annual linked-v7 shared-ad-wte exact-full-split capacity-limited zero-wte-capacity zero-wte-route fresh-period-v7 different-terminal sold-zero-route unsold-product inert-provenance declared-chlorine-ash two-components'.split(),'READY'),
 **dict.fromkeys('missing-wte missing-base missing-ad-base'.split(),'MISSING_INPUT'),
 **dict.fromkeys('invalid-base unknown-terminal double-allocation wrong-component bad-fraction bool-fraction bad-carbon-inventory unaccounted-chlorine missing-lhv forged-feed-list bad-energy invalid-manual sold-product landfill-conflict phosphorus-must-remain-inert component-order'.split(),'INVALID')}

def sha(data):return hashlib.sha256(data).hexdigest()
def verify_identity():
    pins=wte.CONTRACT['sourcePins'];shared.require(len(pins)==10,'Unexpected V9 source scope')
    for name,h in pins.items():shared.require(sha((ROOT/name).read_bytes().replace(b'\r\n',b'\n'))==h,'V9 source pin mismatch: '+name)
    shared.require(wte.MODEL['fingerprint']=='sha256:'+sha(json.dumps(pins,sort_keys=True,separators=(',',':')).encode('utf-8')),'V9 fingerprint mismatch')
    return wte.MODEL['fingerprint']

def run(args,env,expected=0):
    p=subprocess.run(list(map(str,args)),cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=240)
    shared.require(p.returncode==expected,'Unexpected CLI exit: '+repr(args)+' '+p.stderr.decode('utf-8',errors='replace')[-2500:]);return p.stdout

def cli_checks(folder,env):
    results=[];base7=ROOT/'data/mrf/mrf-teaching.openenviro';base8=ROOT/'data/ad/v8-manual.openenviro';prior={p:p.read_bytes() for p in (base7,base8)}
    manual=shared.read_json((folder/'manual-v7.json').read_bytes());config=folder/'attachment.json';config.write_bytes(shared.json_bytes({k:manual[k] for k in ('wte','provenance')}))
    for language,cli in [('typescript',['node','tools/projects/wte_project_cli.mjs']),('python',[sys.executable,'-B','tools/projects/wte_archive.py'])]:
        def invoke(name,*args,exit=0):
            value=run([*cli,*args],env,exit);results.append(language+':'+name);return value
        out=folder/(language+'-v7-attach.openenviro');invoke('attach-v7','attach',base7,'--settings',config,'--out',out)
        shared.require(shared.results_agree(wte.inspect_archive(out.read_bytes())['document'],manual),'V7 attach changed base or settings')
        before=out.read_bytes();invoke('no-overwrite','attach',base7,'--settings',config,'--out',out,exit=2);shared.require(out.read_bytes()==before,'Existing archive changed')
        out8=folder/(language+'-v8-attach.openenviro');invoke('attach-v8','attach',base8,'--settings',config,'--out',out8)
        loaded8=wte.inspect_archive(out8.read_bytes());shared.require(loaded8['document']['base']['kind']=='ad' and loaded8['replay']['status']=='READY','V8 attach lost AD')
        shared.require(json.loads(invoke('inspect','inspect',out8))['replay']['status']=='READY','Inspection not ready')
        shared.require(json.loads(invoke('replay','replay',out))['status']=='READY','Replay not ready')
        shared.require(json.loads(invoke('validate','validate',folder/'missing-wte.json'))['status']=='MISSING_INPUT','Missing data hidden')
        shared.require(json.loads(invoke('validate-conflict','validate',folder/'double-allocation.json'))['status']=='INVALID','Routing conflict hidden')
        copy=folder/(language+'-pack.openenviro');invoke('pack','pack',folder/'capacity-limited.json','--out',copy);shared.require(wte.inspect_archive(copy.read_bytes())['replay']['status']=='READY','Pack not ready')
        draft=folder/(language+'-draft.openenviro');invoke('reject-implicit-draft','pack',folder/'missing-wte.json','--out',draft,exit=2);shared.require(not draft.exists(),'Implicit draft written')
        invoke('explicit-draft','pack',folder/'missing-wte.json','--allow-draft','--out',draft);shared.require(wte.inspect_archive(draft.read_bytes())['replay']['status']=='MISSING_INPUT','Draft status lost')
        invalid=folder/(language+'-invalid.openenviro');invoke('reject-invalid','pack',folder/'double-allocation.json','--allow-draft','--out',invalid,exit=2);shared.require(not invalid.exists(),'Invalid project written')
        invoke('reject-wrong-extension','pack',folder/'manual-v7.json','--out',folder/(language+'.txt'),exit=2)
        old=ROOT/'data/projects/synthetic-medium.openenviro';shared.require(json.loads(invoke('old-read','inspect',old))['kind']=='project','V1 not readable')
        invoke('reject-old-attach','attach',old,'--settings',config,'--out',invalid,exit=2);shared.require(not invalid.exists(),'Unexpected V1 conversion')
        invoke('reject-v9-attach','attach',out,'--settings',config,'--out',invalid,exit=2);shared.require(not invalid.exists(),'Unexpected nested V9 conversion')
        bad=folder/(language+'-bad.openenviro');damaged=bytearray(before);damaged[100]^=1;bad.write_bytes(damaged);invoke('corrupt-archive','inspect',bad,exit=2)
    shared.require(all(p.read_bytes()==b for p,b in prior.items()),'Original V7/V8 inputs changed')
    return results

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',type=Path,required=True);args=p.parse_args();fingerprint=verify_identity();env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1',PYTHONPATH=str(ROOT/'packages/python/src'))
    proc=subprocess.run([sys.executable,'-B','-m','unittest','discover','-s','tools/projects','-p','test_wte_archive.py'],cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=240)
    text=proc.stdout.decode('utf-8',errors='replace');counts=re.findall(r'^Ran (\d+) tests? in ',text,re.M);shared.require(proc.returncode==0 and counts==['22'] and re.search(r'^OK\s*$',text,re.M),'Missing exact V9 Python tests: '+text[-2500:])
    cases=[];independent=0
    with tempfile.TemporaryDirectory(prefix='openenviro V9 archive ') as temp:
        folder=Path(temp);generated=json.loads(run(['node','tools/projects/wte_project_fixtures.mjs','generate',folder],env));shared.require(generated=={'status':'PASS','cases':len(EXPECTED)},'Missing TS cases')
        for name,status in EXPECTED.items():
            source=(folder/(name+'.openenviro')).read_bytes();checked=wte.inspect_archive(source);shared.require(checked['replay']['status']==status,'V9 status drift: '+name);python=wte.pack_project(checked['document']);(folder/(name+'.python.openenviro')).write_bytes(python)
            # Independently verify each linked component closes in both stored replays, not only their equality.
            for archive_bytes in (source,python):
                replay=shared.read_json(shared.decode_zip(archive_bytes)['results.json']);link=(replay['result'] or {}).get('wte',{}).get('link')
                if link:
                    for row in link['allocations']:
                        available=row['availableWetKgPerDay'];reserved=row['wteReservedWetKgPerDay'];processed=row['wteProcessedWetKgPerDay'];unprocessed=row['wteUnprocessedWetKgPerDay'];ad_mass=row['adReservedWetKgPerDay'];free=row['unassignedWetKgPerDay']
                        for a,b in ((reserved,processed+unprocessed),(available,ad_mass+processed+unprocessed+free),(reserved,available*row['wteRouteFraction']),(ad_mass,available*row['adRouteFraction'])):
                            shared.require(abs(a-b)<=1e-7+1e-10*max(abs(a),abs(b)),'Independent routing closure failed: '+name);independent+=1
            cases.append({'id':name,'status':status,'typescriptSha256':sha(source),'pythonSha256':sha(python),'typescriptBytes':len(source),'pythonBytes':len(python)})
        shared.require(json.loads(run(['node','tools/projects/wte_project_fixtures.mjs','verify',folder],env))==generated,'Missing Python-to-TypeScript verification');checks=cli_checks(folder,env)
    shared.require(len(checks)==32 and len(set(checks))==32,'Incomplete CLI checks')
    report={'status':'PASS','scope':'V9_WTE_MRF_AD_PROJECT_REPLAY','modelFingerprint':fingerprint,'pythonTests':22,'crossLanguageCases':len(cases),'directions':['TypeScript -> Python','Python -> TypeScript'],'cliChecks':checks,'cases':cases,'independentRoutingChecks':independent,'networkAccess':'NO_NETWORK_OPERATIONS_IN_REPLAYER_OR_CLI','archiveExtraction':False,'scientificExternalAcceptance':'NOT_PERFORMED'}
    args.out.parent.mkdir(parents=True,exist_ok=True);args.out.write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf-8');print('V9 WTE ARCHIVE PASS:',len(cases),'two-way cases, 22 Python tests, 32 local CLI checks,',independent,'independent routing checks');return 0
if __name__=='__main__':
    try:sys.exit(main())
    except (OSError,ValueError,RuntimeError,subprocess.SubprocessError) as e:print('V9 WTE ARCHIVE FAIL:',e,file=sys.stderr);sys.exit(1)
