#!/usr/bin/env python3
"""Exact-source detached engineering contracts. No provider calls or product deployment."""
from __future__ import annotations
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from time import monotonic

ROOT = Path(__file__).resolve().parents[2]
VERSIONS = {'numpy':'2.3.5', 'scipy':'1.17.0'}
SCOPE = 'DETACHED_UNIFIED_CONTRACTS_NOT_LIVE_PRODUCT'
INVENTORY = json.loads(Path(__file__).with_name('gate-inventory.json').read_bytes())
GROUPS = INVENTORY['groups']
PYTHON_NAMES = INVENTORY['pythonNames']
COUNT = 42
LOGS = {'scope.json','scope.json.stderr','links.json','links.json.stderr','workshop.json','workshop.json.stderr','folio.json','folio.json.stderr','regional.json','regional.json.stderr','capital.json','capital.json.stderr','life.json','life.json.stderr','landfill.json','landfill.json.stderr','dispatch.json','dispatch.json.stderr','capacity-review.json','capacity-review.json.stderr','types.log','versions.json','optimization.json','optimization.json.stderr','milp.json','ownership.json','sdk.json','planner.json','science.json','science.json.stderr','science-example.zip','profile.json','profile.json.stderr','profile-example.zip','studio.json','studio.json.stderr',*(name+'.tap' for name in GROUPS)}


def need(ok, message):
    if not ok:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def git(*args):
    return subprocess.check_output(['git', *args],cwd=ROOT,timeout=30).decode('utf-8').strip()


def identity():
    need(not git('status','--porcelain=v1','--untracked-files=all'),'Source is not clean')
    commit,tree=git('rev-parse','HEAD'),git('write-tree')
    need(tree==git('rev-parse','HEAD^{tree}') and re.fullmatch('[a-f0-9]{64}',commit) and re.fullmatch('[a-f0-9]{64}',tree),'Git identity')
    return {'commit':commit,'tree':tree}


def tap_names(raw, expected):
    text=raw.decode('utf-8','strict').replace('\r\n','\n')
    n=len(expected)
    need(n>0 and len(set(expected))==n,'Invalid pinned names')
    need(re.findall(r'^1\.\.(\d+)[ \t]*$',text,re.M)==[str(n)],'Missing exact TAP plan')
    for key,val in [('tests',n),('suites',0),('pass',n),('fail',0),('cancelled',0),('skipped',0),('todo',0)]:
        need(re.findall(r'^# '+key+r' (\d+)[ \t]*$',text,re.M)==[str(val)],'TAP summary '+key)
    rows=re.findall(r'^ok (\d+) - ([^\r\n]+)$',text,re.M)
    need([int(i) for i,_ in rows]==list(range(1,n+1)) and Counter(x for _,x in rows)==Counter(expected),'TAP test identities differ')
    need(not re.search(r'^(?:\s*not ok\b|\s*Bail out!|ok \d+ - .* # (?:SKIP|TODO)\b)',text,re.M|re.I),'Failed or skipped TAP result')
    return n


def optimizer_identities(raw, expected):
    """Require every pinned test to start and pass once; all other outcomes fail closed."""
    def unique_pairs(pairs):
        result={}
        for key,value in pairs:
            need(key not in result,'Duplicate Python evidence field '+key)
            result[key]=value
        return result
    row=json.loads(raw.decode('utf-8','strict'),object_pairs_hook=unique_pairs)
    n=len(expected)
    need(n>0 and len(set(expected))==n and all(isinstance(x,str) and x for x in expected),'Invalid pinned Python identities')
    keys={'schema','status','discovered','testsRun','started','passed','counts','stopped'}
    need(isinstance(row,dict) and set(row)==keys and row['schema']=='oe-python-unittest-result/1' and row['status']=='PASS','Incomplete Python optimizer receipt')
    need(row['stopped'] is False and all(type(row[k]) is int and row[k]==n for k in ('discovered','testsRun')),'Python test counts differ')
    expected_counts={'failures','errors','skipped','expectedFailures','unexpectedSuccesses'}
    counts=row['counts']
    need(isinstance(counts,dict) and set(counts)==expected_counts and all(type(v) is int and v==0 for v in counts.values()),'Python optimizer did not pass every test')
    for field in ('started','passed'):
        ids=row[field]
        need(isinstance(ids,list) and all(isinstance(x,str) for x in ids) and Counter(ids)==Counter(expected),'Python optimizer identities differ: '+field)
    need(row['started']==row['passed'],'Python optimizer event order differs')
    return n


def inspect(out):
    data={}
    for name in sorted(LOGS):
        path=out/name
        need(path.is_file() and not path.is_symlink() and path.stat().st_size<=8*1024*1024,'Missing or oversized log '+name)
        data[name]=path.read_bytes()
    count=sum(tap_names(data[name+'.tap'],group['names']) for name,group in GROUPS.items())
    need(count==COUNT,'Changed test inventory')
    versions=json.loads(data['versions.json']);need(versions==VERSIONS,'Solver version differs')
    python_count=optimizer_identities(data['optimization.json'],PYTHON_NAMES)
    need(python_count==9,'Changed Python optimizer inventory')
    cert=json.loads(data['milp.json'])
    need(len(cert)==8 and cert[0]['feasible']==21 and cert[0]['pareto']==14 and cert[-1]['status']=='INFEASIBLE' and 'plan' not in cert[-1],'Independent solver certificate differs')
    need([(r['lots'],r['objective']) for r in cert[1:7]]==[(n,k) for n in (4,400) for k in ('cost','power','ghg')],'Incomplete solver objectives')
    for row in cert[1:7]:
        need(row['status']=='OPTIMAL' and row['maxViolation']<=1e-7 and row['mipGap']<=1e-8 and sum(row['plan']['lots'][0])==row['lots'],'Solver certificate failed')
    ownership=json.loads(data['ownership.json'])
    need(ownership['schema']=='oe-owned-views/2' and ownership['authority']=='READ_ONLY' and re.fullmatch('[a-f0-9]{64}',ownership['viewDigest']),'Ownership scope')
    adapter=json.loads(data['sdk.json'])
    need(adapter['schema']=='oe-run/1' and adapter['document']['id']=='example-medium' and adapter['document']['revision']==1 and adapter['outputs']['cost']['value']['unit']=='EUR','Independent SDK replay scope')
    planner=json.loads(data['planner.json'])
    need(planner['status']=='READY' and planner['daily']==120 and planner['unit']=='t/d' and planner['receipts'][0]['tool']=='calculate_waste','Real offline planner tool smoke')
    # Verify independently of the temporary solver environment, including after sync.
    sys.path.insert(0,str(ROOT/'tools/science/study'))
    from gate_evidence import verify_evidence
    science=verify_evidence(data['science.json'],data['science-example.zip'])
    sys.path.insert(0,str(ROOT/'tools/science/profile'))
    from profile_evidence import verify_evidence as verify_profile
    profile=verify_profile(data['profile.json'],data['profile-example.zip'])
    sys.path.insert(0,str(ROOT/'tools/science/studio'))
    from scientific_studio_evidence import verify as verify_studio
    studio=verify_studio(out/'scientific-studio')
    need(json.loads(data['studio.json'])==studio,'Scientific Studio receipt differs')
    from proposal_gate import verify as verify_proposals
    proposals=verify_proposals(out/'capacity-review')
    need(json.loads(data['capacity-review.json'])==proposals,'Capacity proposal receipt differs')
    from dispatch_gate import verify as verify_network
    network=verify_network(out/'dispatch')
    need(json.loads(data['dispatch.json'])==network,'Connected facilities receipt differs')
    from landfill_gate import verify as verify_site
    site=verify_site(out/'landfill')
    need(json.loads(data['landfill.json'])==site,'Landfill receipt differs')
    from life_gate import verify as verify_life
    life=verify_life(out/'life')
    need(json.loads(data['life.json'])==life,'Life cycle receipt differs')
    from capital_gate import verify as verify_capital
    capital=verify_capital(out/'capital')
    need(json.loads(data['capital.json'])==capital,'Investment receipt differs')
    from regional_gate import verify as verify_regional
    regional=verify_regional(out/'regional')
    need(json.loads(data['regional.json'])==regional,'Regional haul receipt differs')
    from folio_gate import verify as verify_folio
    folio=verify_folio(out/'folio')
    need(json.loads(data['folio.json'])==folio,'Geometry report receipt differs')
    from workshop_gate import verify as verify_workshop
    lesson=verify_workshop(out/'workshop')
    need(json.loads(data['workshop.json'])==lesson,'Workshop receipt differs')
    from link_gate import verify as verify_links
    from scope import inspect_scope
    links=verify_links(out/'links')
    coverage=inspect_scope()
    need(json.loads(data['links.json'])==links and json.loads(data['scope.json'])==coverage,
         'Municipal replay or scope matrix changed')
    return {'links':links,'coverage':coverage,'workshop':lesson,'folio':folio,'regional':regional,'capital':capital,'life':life,'landfill':site,'network':network,'projectCapacity':proposals,'science':science,'profile':profile,'studio':studio,'scope':SCOPE,'nodeTests':count,'pythonTests':python_count,'solverCertificates':6,'solverInfeasible':1,'externalProvider':'NOT_RUN','scientificAcceptance':'NOT_ASSERTED','logSha256':{k:sha(v) for k,v in data.items()}}


def verify(out):
    before=identity()
    raw=json.loads((out/'gate.json').read_bytes())
    expected={'status':'PASS',**before,**inspect(out)}
    need(raw==expected,'Detached contract receipt differs')
    need(identity()==before,'Source changed while verifying')
    return raw


def run(out,bootstrap,retain=None):
    before=identity()
    out=out.resolve();need(not out.is_relative_to(ROOT),'Use output outside checkout')
    out.mkdir(parents=True,exist_ok=False)
    if retain is not None:
        retain=retain.resolve()
        need(bootstrap and retain.parent==out.parent and retain.name=='scientific-solver' and not retain.exists(),'Require a new private sibling solver environment')
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1',PYTHONIOENCODING='utf-8')
    for key in list(env):
        if key.upper() in ('PYTHONOPTIMIZE','PYTHONHOME','PYTHONPATH','NODE_OPTIONS','NODE_PATH','OPENAI_API_KEY','ANTHROPIC_API_KEY','GEMINI_API_KEY','AZURE_OPENAI_API_KEY','GITHUB_TOKEN','GH_TOKEN','PIP_INDEX_URL','PIP_EXTRA_INDEX_URL'):
            env.pop(key,None)
    # Test runtime including child Node processes is denied network, not dependency install.
    runtime={**env,'NODE_OPTIONS':'--import='+ (ROOT/'tools/connect/deny_net.mjs').as_uri()}
    def step(name,args,*,input_bytes=None,network=False,timeout=180):
        print('UNIFIED:',name,flush=True)
        start=monotonic()
        # Machine-readable JSON stdout stays separate from stderr diagnostics.
        with (out/name).open('xb') as f, (out/(name+'.stderr')).open('xb') as err:
            p=subprocess.run([str(x) for x in args],cwd=ROOT,env=env if network else runtime,input=input_bytes,stdout=f,stderr=err,timeout=timeout)
        if p.returncode:
            print((out/name).read_bytes()[-4000:].decode('utf-8','replace'),flush=True)
            print((out/(name+'.stderr')).read_bytes()[-4000:].decode('utf-8','replace'),flush=True)
            raise RuntimeError(name+' failed: '+str(p.returncode))
        print('PASS:',name,round(monotonic()-start,2),flush=True)
    with tempfile.TemporaryDirectory(prefix='oe-solver-',dir=out.parent) as tmp:
        py=sys.executable
        if bootstrap:
            venv=retain if retain is not None else Path(tmp)/'venv'
            step('solver-venv.log',[sys.executable,'-B','-m','venv',venv],network=True,timeout=180)
            py=venv/('Scripts/python.exe' if os.name=='nt' else 'bin/python')
            step('solver-install.log',[py,'-B','-m','pip','--disable-pip-version-check','--no-input','install','--only-binary=:all:','--no-deps','numpy==2.3.5','scipy==1.17.0'],network=True,timeout=300)
        runtime['OE_PYTHON']=str(py)
        step('versions.json',[py,'-B','-c','import json,numpy,scipy;print(json.dumps({"numpy":numpy.__version__,"scipy":scipy.__version__}))'])
        need(json.loads((out/'versions.json').read_bytes())==VERSIONS,'Wrong solver environment')
        step('types.log',['node','apps/web/node_modules/typescript/bin/tsc','-p','tools/unified'])
        for name,group in GROUPS.items():
            step(name+'.tap',['node','--test','--test-reporter=tap',*group['files']],timeout=180)
            tap_names((out/(name+'.tap')).read_bytes(),group['names'])
        # Structured identities from unittest's actual result, not its platform-dependent prose.
        step('optimization.json',[py,'-B','tools/unified/optimizer_report.py'])
        optimizer_identities((out/'optimization.json').read_bytes(),PYTHON_NAMES)
        step('milp.json',[py,'-B','tools/decision/certificate.py'])
        step('scope.json',[sys.executable,'-B','tools/unified/scope.py'])
        step('ownership.json',['node','tools/unified/ownership.mjs'])
        step('sdk.json',[py,'-B','tools/unified/adapter.py','data/projects/synthetic-medium.openenviro','tools/unified/example.json'])
        step('planner.json',['node','tools/intelligence/planner.mjs','en','data/projects/synthetic-medium.openenviro','tools/unified/example.json','offline'],input_bytes=b'100000 people, 1.2 kg/person/day\n')
        step('science.json',[py,'-B','tools/science/study/science_gate.py','--out',out/'science-example.zip'],timeout=360)
        step('profile.json',[py,'-B','tools/science/profile/profile_gate.py','--out',out/'profile-example.zip'],timeout=360)
        step('capacity-review.json',[py,'-B','tools/science/studio/proposal_gate.py',out/'capacity-review'],timeout=420)
        step('landfill.json',[py,'-B','tools/science/studio/landfill_gate.py',out/'landfill'],timeout=420)
        step('capital.json',[py,'-B','tools/science/studio/capital_gate.py',out/'capital'],timeout=420)
        step('links.json',[py,'-B','tools/science/studio/link_gate.py',out/'links'],timeout=360)
        step('workshop.json',[py,'-B','tools/science/studio/workshop_gate.py',out/'workshop'],timeout=330)
        step('folio.json',[py,'-B','tools/science/studio/folio_gate.py',out/'folio'],timeout=420)
        step('regional.json',[py,'-B','tools/science/studio/regional_gate.py',out/'regional'],timeout=420)
        step('life.json',[py,'-B','tools/science/studio/life_gate.py',out/'life'],timeout=420)
        step('dispatch.json',[py,'-B','tools/science/studio/dispatch_gate.py',out/'dispatch'],timeout=420)
        step('studio.json',[py,'-B','tools/science/studio/studio_gate.py','--out',out/'scientific-studio'],timeout=420)
    need(identity()==before,'Source changed during unified checks')
    result={'status':'PASS',**before,**inspect(out)}
    (out/'gate.json').write_text(json.dumps(result,indent=2,sort_keys=True)+'\n',encoding='utf-8')
    verify(out)
    print('DETACHED UNIFIED CONTRACTS PASS:',COUNT,'Node, 9 Python, 6 optimal + 1 infeasible certificates; science:',result['science']['pythonTests'],'tests',flush=True)


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',type=Path,required=True);p.add_argument('--bootstrap-solver',action='store_true');p.add_argument('--verify-only',action='store_true');p.add_argument('--retain-solver',type=Path);a=p.parse_args()
    need(not (a.bootstrap_solver and a.verify_only) and (a.retain_solver is None or a.bootstrap_solver),'Conflicting options')
    if a.verify_only:verify(a.out.resolve());print('DETACHED UNIFIED RAW RECEIPT PASS',flush=True)
    else:run(a.out,a.bootstrap_solver,a.retain_solver)


if __name__=='__main__':main()
