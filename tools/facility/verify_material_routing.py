#!/usr/bin/env python3
"""Exact-source V5 material routing parity and independent analytic acceptance."""
import argparse
from copy import deepcopy
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from material_routing import inspect_routing, preview_routing, digest, shared, material
from verify_network import clean_source_identity, compare

ROOT = Path(__file__).resolve().parents[2]
READY = ('analytic','medium','bound-municipal-residual','bound-municipal-compostAllocated','bound-municipal-directLandfill','bound-municipal-landfill','share-0','all-water','all-dry','all-unknown','no-biodegradable','all-biodegradable','unicode-names','maximum','zero-city')
REFUSALS = ('bound-fleet-transferLoad','zero-transfer','missing-city','invalid-composition-sum','invalid-transport')
NODE = ['node','--experimental-strip-types','tools/facility/material_routing.mjs']
PYTHON = [sys.executable,'-B','tools/facility/material_routing.py']

def require(ok, message):
    if not ok: raise RuntimeError(message)

def run(args, success=True):
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE='1', PYTHONUTF8='1')
    env.pop('NODE_OPTIONS',None); env.pop('NODE_PATH',None)
    p = subprocess.run(list(map(str,args)),cwd=ROOT,env=env,capture_output=True,timeout=90)
    require((p.returncode==0)==success, f'Unexpected exit {p.returncode}: {args}\n{p.stderr.decode("utf-8","replace")[-2000:]}')
    return p.stdout

def explicit_plan(archive):
    p=inspect_routing(archive)['planTemplate']
    p['destinations']=[dict(id='inlet',disposition='FACILITY_INLET'),dict(id='disposal',disposition='DISPOSAL'),dict(id='unknown',disposition='UNRESOLVED')]
    for i,row in enumerate(p['allocations']):
        a=(i%5+1)/8
        row['shares']=[dict(destinationId='inlet',fraction=a),dict(destinationId='disposal',fraction=.25),dict(destinationId='unknown',fraction=.75-a)]
    return p

def near(actual, expected):
    require(math.isclose(actual,expected,abs_tol=1e-9,rel_tol=1e-12),f'Independent oracle: {actual} != {expected}')

def oracle(report):
    expect=[(65,19,46,18.9,6.82,25.5),(25,8,17,7.05,2.39,9.75),(10,5,5,2.25,.35,3.75)]
    require(len(report['destinations'])==3,'Oracle destination count')
    for d,expected in zip(report['destinations'],expect):
        v=d['vector']
        for actual,target in zip((v['wetMass'],v['waterMass'],v['dryMass'],v['elementMasses']['C'],v['uncharacterizedDryMass'],v['biodegradableDryMass']),expected): near(actual,target)
    total=report['closure']['allocated']
    for key,n in {'wetMass':100,'waterMass':32,'dryMass':68,'biodegradableDryMass':39,'remainingDryMass':29,'uncharacterizedDryMass':9.56}.items(): near(total[key],n)
    for key,n in {'C':28.2,'H':4.08,'O':24.4,'N':1.08,'S':.34,'P':.34}.items(): near(total['elementMasses'][key],n)
    near(report['closure']['unresolvedWetMass'],10)
    require(report['application']=='NOT_APPLIED','Preview must never apply')

def verify():
    numeric=0; positive=[]; rejected=[]; cli_checks=0
    with tempfile.TemporaryDirectory(prefix='oe material routing ') as td:
        folder=Path(td);fixtures=folder/'fixtures'
        generated=json.loads(run(['node','--experimental-strip-types','tools/projects/material_fixtures.mjs','generate',fixtures]))
        require(generated=={'status':'PASS','cases':46},'Unexpected V5 vector inventory')
        analytic=ROOT/'data/material/material-analytic.openenviro'; teaching=ROOT/'data/material/routing-analytic.plan.json'
        initial_hash=digest(analytic.read_bytes());initial_plan_hash=digest(teaching.read_bytes())
        fixture_paths=[(name,fixtures/(name+'.openenviro')) for name in READY]
        repacked=folder/'python-written.openenviro';repacked.write_bytes(material.pack_project(material.inspect_archive(analytic.read_bytes())['document']))
        fixture_paths.extend([('python-written',repacked),('committed-analytic',analytic)])
        for name,archive_path in fixture_paths:
            archive=archive_path.read_bytes();plan=folder/(name+'.plan.json')
            plan.write_bytes(teaching.read_bytes() if name=='committed-analytic' else shared.json_bytes(explicit_plan(archive)))
            expected=preview_routing(archive,plan.read_bytes());got=json.loads(run(NODE+['preview',archive_path,plan]));numeric+=compare(expected,got)
            require(expected['basis']['archiveSha256']==digest(archive) and expected['planSha256']==digest(plan.read_bytes()),'Identity not tied to original bytes')
            if name=='committed-analytic': oracle(expected); oracle(got)
            if name in ('share-0','zero-city'): near(expected['source']['vector']['wetMass'],0)
            if name=='all-water': near(expected['source']['vector']['dryMass'],0)
            if name=='all-dry': near(expected['source']['vector']['waterMass'],0)
            if name=='all-unknown': near(expected['source']['vector']['uncharacterizedDryMass'],expected['source']['vector']['dryMass'])
            if name=='no-biodegradable': near(expected['source']['vector']['biodegradableDryMass'],0)
            if name=='all-biodegradable': near(expected['source']['vector']['remainingDryMass'],0)
            if name=='maximum': require(len(expected['source']['components'])==30,'Maximum component coverage missing')
            require(archive==archive_path.read_bytes(),'Archive mutated');positive.append(name)
        for i,cli in enumerate((NODE,PYTHON)):
            inspect=folder/f'inspect-{i}.json'; template=folder/f'template-{i}.json'; preview=folder/f'preview-{i}.json'
            run(cli+['inspect',analytic,'--out',inspect]);numeric+=compare(inspect_routing(analytic.read_bytes()),json.loads(inspect.read_bytes()));cli_checks+=1
            run(cli+['template',analytic,'--out',template]);numeric+=compare(inspect_routing(analytic.read_bytes())['planTemplate'],json.loads(template.read_bytes()));cli_checks+=1
            run(cli+['preview',analytic,teaching,'--out',preview]);oracle(json.loads(preview.read_bytes()));cli_checks+=1
            old=preview.read_bytes();run(cli+['preview',analytic,teaching,'--out',preview],False);require(preview.read_bytes()==old,'Existing output overwritten');cli_checks+=1
            run(cli+['preview',analytic,teaching,'--out',analytic],False);require(digest(analytic.read_bytes())==initial_hash,'Input archive overwritten');cli_checks+=1
        original=shared.read_json(teaching.read_bytes())
        def refuse(name,archive,raw=None):
            bad=folder/'bad.plan.json';out=folder/'should-not-exist.json'
            command=['inspect',archive] if raw is None else ['preview',archive,bad]
            if raw is not None: bad.write_bytes(raw)
            for cli in (NODE,PYTHON):
                run(cli+command+['--out',out],False);require(not out.exists(),'Failed plan wrote a result')
            rejected.append(name)
        for name in REFUSALS: refuse(name,fixtures/(name+'.openenviro'))
        refuse('wrong-archive-version',ROOT/'data/projects/synthetic-medium.openenviro')
        broken=folder/'corrupt.openenviro';b=bytearray(analytic.read_bytes());b[100]^=1;broken.write_bytes(b);refuse('corrupt-archive',broken)
        refuse('stale-archive',fixtures/'medium.openenviro',teaching.read_bytes())
        if repacked.read_bytes()!=analytic.read_bytes(): refuse('stale-byte-identity',repacked,teaching.read_bytes())
        else:
            d=material.inspect_archive(analytic.read_bytes())['document'];d['physical']['components'][0]['moistureFraction']=.3
            altered=folder/'same-revision-changed-composition.openenviro';altered.write_bytes(material.pack_project(d));refuse('stale-byte-identity',altered,teaching.read_bytes())
        edits={
          'wrong-schema':lambda p:p.update(schema='wrong'),
          'stale-revision':lambda p:p['basis'].update(projectRevision=99),
          'wrong-year':lambda p:p['basis'].update(designYear=2099),
          'wrong-unit':lambda p:p['basis'].update(unit='kg/day'),
          'wrong-stream':lambda p:p['basis'].update(sourceStream='municipal.landfill'),
          'bool-numeric':lambda p:p['basis'].update(selectedShare=True),
          'extra-field':lambda p:p.update(ready=True),
          'missing-component':lambda p:p['allocations'].pop(),
          'wrong-name':lambda p:p['allocations'][0].update(componentName='Other'),
          'wrong-index':lambda p:p['allocations'][0].update(componentIndex=1),
          'bool-index':lambda p:p['allocations'][0].update(componentIndex=False),
          'no-destinations':lambda p:p.update(destinations=[]),
          'duplicate-destinations':lambda p:p['destinations'].append(p['destinations'][0]),
          'invalid-disposition':lambda p:p['destinations'][0].update(disposition='RECOVERED'),
          'invalid-id':lambda p:p['destinations'][0].update(id='sorting-inlet\n'),
          'unknown-destination':lambda p:p['allocations'][0]['shares'][0].update(destinationId='missing'),
          'duplicate-share':lambda p:p['allocations'][0]['shares'].append(p['allocations'][0]['shares'][0]),
          'under-allocation':lambda p:p['allocations'][0]['shares'][0].update(fraction=.5),
          'over-allocation':lambda p:p['allocations'][0]['shares'][0].update(fraction=.9),
          'negative-share':lambda p:p['allocations'][0]['shares'][0].update(fraction=-.1),
          'string-share':lambda p:p['allocations'][0]['shares'][0].update(fraction='0.75'),
          'boolean-share':lambda p:p['allocations'][0]['shares'][0].update(fraction=True),
          'zero-mass-no-classification':lambda p:p['allocations'][0].update(shares=[]),
        }
        for name,edit in edits.items():
            p=deepcopy(original);archive=analytic
            if name=='zero-mass-no-classification':
                archive=fixtures/'share-0.openenviro';p=explicit_plan(archive.read_bytes())
            edit(p);refuse(name,archive,shared.json_bytes(p))
        refuse('duplicate-json-key',analytic,b'{"schema":"x","schema":"y"}')
        refuse('nonfinite-json',analytic,b'{"x":1e999}')
        refuse('malformed-utf8',analytic,b'\xff')
        refuse('oversized-plan',analytic,b' '*(shared.MAX_PART+1))
        require(digest(analytic.read_bytes())==initial_hash and digest(teaching.read_bytes())==initial_plan_hash,'Teaching input changed')
    return dict(cases=len(positive),caseNames=positive,rejections=len(rejected),rejectionNames=rejected,cliChecks=cli_checks,numericFields=numeric,analyticOracle='PASS',inputPreservation='PASS')

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',type=Path,required=True);a=p.parse_args()
    require(not a.out.resolve().is_relative_to(ROOT),'Report must be outside repository')
    commit,tree=clean_source_identity();results=verify();require(clean_source_identity()==(commit,tree),'Source changed during verification')
    report=dict(status='PASS',scope='PROJECT_BOUND_MATERIAL_ROUTING_PARITY',commit=commit,tree=tree,externalAcceptance='NOT_ESTABLISHED',**results)
    a.out.parent.mkdir(parents=True,exist_ok=True)
    with a.out.open('xb') as f:f.write((json.dumps(report,indent=2,sort_keys=True,allow_nan=False)+'\n').encode())
    print(json.dumps(report))
if __name__=='__main__':main()
