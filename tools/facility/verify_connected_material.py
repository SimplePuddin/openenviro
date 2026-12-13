#!/usr/bin/env python3
"""Independent design-day network arithmetic, cross-language CLI and refusal checks."""
import argparse
import base64
import os
import subprocess
from copy import deepcopy
import json
from pathlib import Path
import sys
import tempfile
from connected_material import inspect_connected, preview_connected, digest, shared
from verify_network import clean_source_identity, compare
from verify_material_routing import run, require, near

ROOT=Path(__file__).resolve().parents[2]
ARCHIVE=ROOT/'data/material/material-analytic.openenviro'
ROUTING=ROOT/'data/material/routing-analytic.plan.json'
PLAN=ROOT/'data/material/connected-mrf-analytic.plan.json'
NODE=['node','--experimental-strip-types','--import','./tools/connect/deny_net.mjs','tools/facility/connected_material.mjs']
PYTHON=[sys.executable,'-B','tools/facility/connected_material.py']

def oracle(report, feeds, terminal):
    require(report['application']=='NOT_APPLIED' and report['authenticity']=='NOT_ESTABLISHED','Preview cannot authorize application')
    require(len(report['facilities'])==len(feeds),'Facility count')
    for f,w in zip(report['facilities'],feeds): near(f['feed']['wetMass'],w)
    for key,w in terminal.items(): near(report['closure']['byDisposition'][key]['wetMass'],w)
    total=report['closure']['terminal']
    for k,n in dict(wetMass=100,waterMass=32,dryMass=68,uncharacterizedDryMass=9.56,biodegradableDryMass=39,remainingDryMass=29).items(): near(total[k],n)
    for k,n in dict(C=28.2,H=4.08,O=24.4,N=1.08,S=.34,P=.34).items(): near(total['elementMasses'][k],n)
    for c,w,h in zip(report['closure']['terminalComponents'],(60,40),(12,20)):
        near(c['wetMass'],w);near(c['waterMass'],h)
    require(len({json.dumps(l['origin'],sort_keys=True) for l in report['links']})==len(report['links']),'Duplicate source ownership')

def target(kind,name): return dict(kind=kind,id=name)
def set_target(f,kind,t):
    for out in f['outputs']:
        if json.loads(out['streamKey'])[0]==kind:
            out['target']=t
            return
    raise RuntimeError('Fixture stream missing')
def full_reject(f):
    f['stages'][0]['capacityTonnesPerHour']=10
    for a in f['stages'][0]['products'][0]['allocations']: a['fraction']=0
    return f

def verify():
    original=shared.read_json(PLAN.read_bytes()); routing=shared.read_json(ROUTING.read_bytes())
    hashes={x:digest(x.read_bytes()) for x in (ARCHIVE,ROUTING,PLAN)}
    numeric=0;cases=[];rejections=[];cli_checks=0;requests=[];expected_rows=[]
    def queue(name,archive,routing,raw,expected):
        requests.append(dict(name=name,archive=base64.b64encode(archive).decode(),routing=base64.b64encode(routing).decode(),plan=base64.b64encode(raw).decode()))
        expected_rows.append(expected)
    with tempfile.TemporaryDirectory(prefix='oe connected material ') as td:
        d=Path(td);p=d/'plan.json';rp=d/'routing.json';out=d/'no-output.json'
        def positive(name,plan,feeds,terminal,route_path=ROUTING):
            nonlocal numeric
            if isinstance(plan,Path): path=plan
            else: p.write_bytes(shared.json_bytes(plan));path=p
            actual=preview_connected(ARCHIVE.read_bytes(),route_path.read_bytes(),path.read_bytes());oracle(actual,feeds,terminal)
            queue(name,ARCHIVE.read_bytes(),route_path.read_bytes(),path.read_bytes(),actual)
            require(actual['connectedPlanSha256']==digest(path.read_bytes()) and actual['basis']['routingPlanSha256']==digest(route_path.read_bytes()) and actual['basis']['archiveSha256']==hashes[ARCHIVE],'Exact plan identity')
            cases.append(name);return actual
        a=positive('analytic-two-facilities',PLAN,[65,29],dict(DISPOSAL=34.5,OTHER_BOUNDARY=41,UNRESOLVED=24.5))
        for k,v in dict(DISPOSAL=11.4,OTHER_BOUNDARY=9.7,UNRESOLVED=10.9).items():near(a['closure']['byDisposition'][k]['waterMass'],v)
        near(a['facilities'][0]['productWetMass'],36);near(a['facilities'][1]['capacityBypassWetMass'],14.5);near(a['facilities'][1]['productWetMass'],5)
        alt=deepcopy(original);alt['facilities'][1]['stages'][0]['capacityTonnesPerHour']=2.9
        raised=positive('study-polish-capacity-2.9',alt,[65,29],dict(DISPOSAL=44,OTHER_BOUNDARY=46,UNRESOLVED=10))
        near(raised['facilities'][1]['capacityBypassWetMass'],0)
        z=deepcopy(original);z['facilities'][0]['stages'][0]['capacityTonnesPerHour']=0
        positive('zero-capacity-and-zero-downstream-feed',z,[65,0],dict(DISPOSAL=25,OTHER_BOUNDARY=0,UNRESOLVED=75))
        m=deepcopy(original);set_target(m['facilities'][0],'product',target('FACILITY','polish'));full_reject(m['facilities'][1])
        positive('merge-two-upstream-outputs',m,[65,65],dict(DISPOSAL=90,OTHER_BOUNDARY=0,UNRESOLVED=10))
        f=deepcopy(original);primary=f['facilities'][0];set_target(primary,'product',target('FACILITY','left'));set_target(primary,'final-reject',target('FACILITY','right'))
        left=full_reject(deepcopy(original['facilities'][1]));left['id']='left';right=deepcopy(left);right['id']='right'
        for node in (left,right):set_target(node,'final-reject',target('FACILITY','merged'))
        merged=full_reject(deepcopy(original['facilities'][1]));merged['id']='merged';f['facilities']=[primary,left,right,merged]
        positive('fork-merge-four-facilities',f,[65,36,29,65],dict(DISPOSAL=90,OTHER_BOUNDARY=0,UNRESOLVED=10))
        multi=deepcopy(routing);multi['destinations'].append(dict(id='organics-inlet',disposition='FACILITY_INLET'))
        multi['allocations'][1]['shares'][0]['destinationId']='organics-inlet';rp.write_bytes(shared.json_bytes(multi))
        v=deepcopy(original);v['basis']=inspect_connected(ARCHIVE.read_bytes(),rp.read_bytes())['basis'];v['entryRoutes'].append(dict(destinationId='organics-inlet',facilityId='polish'))
        positive('two-explicit-project-inlets',v,[45,29],dict(DISPOSAL=34.5,OTHER_BOUNDARY=41,UNRESOLVED=24.5),rp)
        s=deepcopy(original);a,b=s['facilities'];a['stages']+=b['stages'];a['outputs']=[x for x in a['outputs'] if json.loads(x['streamKey'])[0]!='final-reject']+b['outputs'];s['facilities']=[a]
        positive('two-internal-serial-stages',s,[65],dict(DISPOSAL=34.5,OTHER_BOUNDARY=41,UNRESOLVED=24.5))
        for cli in (NODE,PYTHON):
            inspection=d/'inspect.json';run(cli+['inspect',ARCHIVE,ROUTING,'--out',inspection]);numeric+=compare(inspect_connected(ARCHIVE.read_bytes(),ROUTING.read_bytes()),json.loads(inspection.read_bytes()));inspection.unlink();cli_checks+=1
            result=d/'result.json';run(cli+['preview',ARCHIVE,ROUTING,PLAN,'--out',result]);oracle(json.loads(result.read_bytes()),[65,29],dict(DISPOSAL=34.5,OTHER_BOUNDARY=41,UNRESOLVED=24.5));before=result.read_bytes();cli_checks+=1
            run(cli+['preview',ARCHIVE,ROUTING,PLAN,'--out',result],False);require(result.read_bytes()==before,'Output overwritten');result.unlink();cli_checks+=1
            run(cli+['preview',ARCHIVE,ROUTING,PLAN,'--out',PLAN],False);require(digest(PLAN.read_bytes())==hashes[PLAN],'Plan overwritten');cli_checks+=1
        def refuse(name,raw,routing_path=ROUTING,archive_path=ARCHIVE):
            nonlocal cli_checks
            p.write_bytes(raw)
            try: preview_connected(archive_path.read_bytes(),routing_path.read_bytes(),raw)
            except (ValueError,OverflowError,TypeError,KeyError): pass
            else: raise RuntimeError('Python accepted invalid plan: '+name)
            queue(name,archive_path.read_bytes(),routing_path.read_bytes(),raw,None)
            if name in ('duplicate-entry','duplicate-json-key','corrupt-archive'):
                for cli in (NODE,PYTHON):
                    run(cli+['preview',archive_path,routing_path,p,'--out',out],False);require(not out.exists(),'Rejected plan wrote a result');cli_checks+=1
            rejections.append(name)
        changes={
            'missing-entry':lambda p:p.update(entryRoutes=[]),
            'duplicate-entry':lambda p:p['entryRoutes'].append(deepcopy(p['entryRoutes'][0])),
            'non-inlet-ownership':lambda p:p['entryRoutes'][0].update(destinationId='disposal'),
            'unknown-owner':lambda p:p['entryRoutes'][0].update(facilityId='missing'),
            'wrong-archive-hash':lambda p:p['basis'].update(archiveSha256='0'*64),
            'wrong-routing-hash':lambda p:p['basis'].update(routingPlanSha256='0'*64),
            'wrong-model':lambda p:p['basis'].update(mrfProjectFingerprint='wrong'),
            'wrong-unit':lambda p:p['basis'].update(unit='t/year'),
            'wrong-period':lambda p:p['basis'].update(periodDays=365),
            'bool-period':lambda p:p['basis'].update(periodDays=True),
            'wrong-schema':lambda p:p.update(schema='wrong'),
            'fabricated-feed':lambda p:p['facilities'][0].update(components=[]),
            'duplicate-facility':lambda p:p['facilities'][1].update(id='sort'),
            'no-facilities':lambda p:p.update(facilities=[]),
            'orphan-facility':lambda p:set_target(p['facilities'][0],'final-reject',target('DISPOSAL','orphan-reject')),
            'self-cycle':lambda p:set_target(p['facilities'][0],'final-reject',target('FACILITY','sort')),
            'back-edge':lambda p:set_target(p['facilities'][1],'final-reject',target('FACILITY','sort')),
            'unknown-downstream':lambda p:set_target(p['facilities'][0],'final-reject',target('FACILITY','missing')),
            'missing-zero-output':lambda p:p['facilities'][0]['outputs'].pop(1),
            'duplicate-output':lambda p:p['facilities'][0]['outputs'].append(deepcopy(p['facilities'][0]['outputs'][0])),
            'forged-output':lambda p:p['facilities'][0]['outputs'][0].update(streamKey='forged'),
            'unverified-recovery-class':lambda p:set_target(p['facilities'][0],'product',target('RECOVERED','fibre')),
            'negative-capacity':lambda p:p['facilities'][0]['stages'][0].update(capacityTonnesPerHour=-1),
            'invalid-hours':lambda p:p['facilities'][0]['stages'][0].update(operatingHours=25),
            'duplicate-alias':lambda p:p['facilities'][0]['stages'][0].update(operating_hours=0),
            'wrong-component-order':lambda p:p['facilities'][0]['stages'][0]['products'][0]['allocations'].reverse(),
            'over-allocation':lambda p:p['facilities'][0]['stages'][0]['otherOutflow']['allocations'][0].update(fraction=.5),
            'missing-source':lambda p:p['facilities'][0]['provenance'].update(citation=' '),
            'bad-id':lambda p:p['facilities'][0].update(id='sort\n'),
            'too-many-stages':lambda p:p['facilities'][0].update(stages=p['facilities'][0]['stages']*8),
        }
        for name,edit in changes.items():
            broken=deepcopy(original);edit(broken);refuse(name,shared.json_bytes(broken))
        refuse('duplicate-json-key',b'{"schema":"a","schema":"b"}')
        refuse('oversized-connected-plan',b' '*(shared.MAX_PART+1))
        refuse('nonfinite-json',b'{"x":1e999}')
        underflow=shared.json_bytes(original).replace(b'1.45',b'1e-400',1)
        require(underflow!=shared.json_bytes(original),'Underflow fixture did not modify plan')
        refuse('capacity-underflow',underflow)
        refuse('stale-routing-bytes',PLAN.read_bytes(),rp)
        damaged=d/'damaged.openenviro';raw=bytearray(ARCHIVE.read_bytes());raw[100]^=1;damaged.write_bytes(raw);refuse('corrupt-archive',PLAN.read_bytes(),archive_path=damaged)
    # One process for the full JS case inventory; each request still performs a fresh
    # archive/routing replay and full solver invocation. The CLI paths above use real files.
    js = """import {previewConnected} from './tools/facility/connected_material.mjs';
let raw=''; for await (const chunk of process.stdin) raw+=chunk;
const requests=JSON.parse(raw),rows=[];
for(const r of requests){try{const report=await previewConnected(Buffer.from(r.archive,'base64'),Buffer.from(r.routing,'base64'),Buffer.from(r.plan,'base64'));rows.push({name:r.name,ok:true,report});}catch(e){rows.push({name:r.name,ok:false,error:String(e.message)});}}
console.log(JSON.stringify(rows));"""
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1');env.pop('NODE_OPTIONS',None);env.pop('NODE_PATH',None)
    proc=subprocess.run(['node','--experimental-strip-types','--import','./tools/connect/deny_net.mjs','--input-type=module','-e',js],cwd=ROOT,input=json.dumps(requests).encode(),capture_output=True,env=env,timeout=120,check=True)
    results=json.loads(proc.stdout);require(len(results)==len(requests),'Incomplete JS result inventory')
    for req,expected,actual in zip(requests,expected_rows,results):
        require(actual['name']==req['name'] and actual['ok']==(expected is not None),'JS result mismatch: '+req['name']+': '+str(actual.get('error','')))
        if expected is not None:numeric+=compare(expected,actual['report'])
        else:require('report' not in actual,'Rejected request exposed report')
    require(all(digest(x.read_bytes())==v for x,v in hashes.items()),'Source inputs mutated')
    return dict(cases=len(cases),caseNames=cases,rejections=len(rejections),rejectionNames=rejections,cliChecks=cli_checks,numericFields=numeric,analyticOracle='PASS',inputPreservation='PASS')

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',required=True,type=Path);a=p.parse_args()
    require(not a.out.resolve().is_relative_to(ROOT),'Report must be outside repository')
    c,t=clean_source_identity();result=verify();require(clean_source_identity()==(c,t),'Source changed during verification')
    report=dict(status='PASS',scope='PROJECT_BOUND_CONNECTED_MATERIAL_PARITY',commit=c,tree=t,externalAcceptance='NOT_ESTABLISHED',**result)
    a.out.parent.mkdir(parents=True,exist_ok=True)
    with a.out.open('xb') as f:f.write((json.dumps(report,sort_keys=True,indent=2,allow_nan=False)+'\n').encode())
    print(json.dumps(report))
if __name__=='__main__':main()
