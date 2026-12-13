#!/usr/bin/env python3
"""Exact-source independent reactor oracle, both CLIs, rejection and input integrity."""
import argparse
from copy import deepcopy
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from owned_ad import inspect_owned_ad, preview_owned_ad, digest, shared
from material_routing import material, inspect_routing
from connected_material import inspect_connected
from terminal_intake import inspect_intake
from verify_network import clean_source_identity, compare
from verify_material_routing import require, near, run

ROOT = Path(__file__).resolve().parents[2]
NAMES = ('material-analytic.openenviro', 'routing-analytic.plan.json', 'connected-mrf-analytic.plan.json', 'intake-analytic.plan.json', 'owned-ad-analytic.plan.json')
FIXTURES = tuple(ROOT/'data/material'/x for x in NAMES)
NODE = ['node', '--experimental-strip-types', '--import', './tools/connect/deny_net.mjs', 'tools/facility/owned_ad.mjs']
PYTHON = [sys.executable, '-B', 'tools/facility/owned_ad.py']


def put(path, data):
    with path.open('xb') as f:
        f.write(data)


def closure(r):
    require(r['status']=='PREVIEW' and r['scope']=='PROJECT_BOUND_OWNED_AD_DESIGN_DAY' and r['application']=='NOT_APPLIED' and r['authenticity']=='NOT_ESTABLISHED' and r['annual'] is None, 'Design-day read-only scope')
    l, b = r['reactorLedger'], r['selectedBoundary']
    near(l['inputKgPerDay'], l['outputKgPerDay']);near(l['massResidualKgPerDay'], 0);near(b['residualKgPerDay'], 0)
    near(sum(l['outputs'].values()),l['inputKgPerDay'])
    for e in 'CHONSP':near(l['elementInputKgPerDay'][e],l['elementOutputKgPerDay'][e])
    require(r['destination']['id']=='digester' and all(x['id']!='digester' for x in r['otherUnprocessed']), 'Do not spend selected feed twice')


def glucose(r, share=1, feed_scale=1):
    closure(r)
    f,g,z = r['result']['feedTotals'],r['result']['gas'],r['result']['digestate']
    for k,v in dict(wetKgPerDay=2500*feed_scale,structuralSolidsKgPerDay=1250*feed_scale,eligibleVsKgPerDay=250*feed_scale,convertedVsKgPerDay=125*feed_scale,addedWaterKgPerDay=100,slurryKgPerDay=2500*feed_scale+100).items():near(f[k],v)
    near(g['methaneNm3PerDay'],125*feed_scale/180.156*3*22.414);near(g['carbonDioxideNm3PerDay'],g['methaneNm3PerDay']);near(g['reactionWaterKgPerDay'],0)
    near(z['wetKgPerDay'],2375*feed_scale+100);near(r['residualByComponent'][1]['residualStructuralElementKgPerDay']['P'],6.25*feed_scale)
    near(r['selectedBoundary']['selectedWetKgPerDay'],100000*share);near(r['selectedBoundary']['outsideSelectionWetKgPerDay'],100000*(1-share));near(r['selectedBoundary']['otherUnprocessedWetKgPerDay'],100000*share-2500*feed_scale)


def verify(example_path):
    original=tuple(x.read_bytes() for x in FIXTURES);a,r,c,i,p=original;template=shared.read_json(p)
    positives=[];rejections=[];numeric=0;cli_checks=0;batch=[]
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1');env.pop('NODE_OPTIONS',None);env.pop('NODE_PATH',None)
    with tempfile.TemporaryDirectory(prefix='oe owned ad ') as td:
        folder=Path(td)
        def case_files(name,data):
            paths=[]
            for j,b in enumerate(data):
                path=folder/f'{name}-{j}.json';put(path,b);paths.append(path)
            return paths
        def check_identity(report,data):
            b=report['basis'];require([b['archiveSha256'],b['routingPlanSha256'],b['connectedPlanSha256'],b['intakePlanSha256'],report['adPlanSha256']]==[digest(x) for x in data],'Exact five input digests')
        def positive(name,data,oracle):
            nonlocal numeric
            paths=case_files(name,data);expected=preview_owned_ad(*data);oracle(expected);check_identity(expected,data)
            batch.append(dict(name=name,files=list(map(str,paths)),expected=expected,oracle=oracle,digests=list(map(digest,data))))
            require(all(x.read_bytes()==b for x,b in zip(paths,data)),'Inputs changed');positives.append(name);print('OWNED AD CASE PASS:',name,flush=True);return expected
        example=positive('glucose-owned-design-day',original,glucose)
        cp=deepcopy(template);d=cp['declarations'][1];d.update(volatileFractionOfSolids=.02,degradableFractionOfVs=.4,substrate=dict(C=36.03/121.156,H=7.056/121.156,O=32/121.156,N=14.01/121.156,S=32.06/121.156));cp['settings'].update(ammoniaRetainedFraction=.7,sulfideRetainedFraction=.25)
        def cysteine(v):
            closure(v);g=v['result']['gas'];z=v['result']['digestate'];k=5/121.156
            near(v['result']['feedTotals']['convertedVsKgPerDay'],5);near(g['methaneNm3PerDay'],1.25*k*22.414);near(g['carbonDioxideNm3PerDay'],1.75*k*22.414);near(g['reactionWaterKgPerDay'],1.5*k*18.016);near(g['ammoniaEquivalentKgPerDay'],k*17.034);near(g['sulfideEquivalentKgPerDay'],k*34.076);near(z['separateAmmoniaEquivalentKgPerDay'],k*17.034*.3);near(z['separateSulfideEquivalentKgPerDay'],k*34.076*.75)
        positive('cysteine-n-s-reaction-water',(*original[:4],shared.json_bytes(cp)),cysteine)
        zp=deepcopy(template);zp['declarations'][1]['conversionFraction']=0
        def zero(v):
            closure(v);near(v['result']['gas']['methaneNm3PerDay'],0);near(v['result']['digestate']['wetKgPerDay'],2600)
        positive('zero-conversion',(*original[:4],shared.json_bytes(zp)),zero)
        daily=shared.read_json(i);daily.update(annualization='DESIGN_DAY_ONLY',repeatAssumption=None);daily['destinations'][0]['capacityWetTonnesPerDay']=None;di=shared.json_bytes(daily);dp=deepcopy(template);dp['basis']=inspect_owned_ad(a,r,c,di,'digester')['basis']
        def unknown(v):
            glucose(v);require(v['destination']['capacityStatus']=='NOT_DECLARED','Do not infer capacity')
        positive('daily-only-missing-capacity',(a,r,c,di,shared.json_bytes(dp)),unknown)
        def repack(share):
            doc=material.inspect_archive(a)['document'];doc['physical']['load']['share']=share;doc['transport']['operations']['engineering']['project']['parameters']['daysInYear']['value']=366
            aa=material.pack_project(doc);rp=shared.read_json(r);rp['basis']=inspect_routing(aa)['basis'];rr=shared.json_bytes(rp);cp=shared.read_json(c);cp['basis']=inspect_connected(aa,rr)['basis'];cc=shared.json_bytes(cp);ip=shared.read_json(i);ip['basis']=inspect_intake(aa,rr,cc)['basis'];ip['repeatAssumption']='Synthetic 366 represented-day repeat; reactor remains design-day only.';ii=shared.json_bytes(ip);pp=deepcopy(template);pp['basis']=inspect_owned_ad(aa,rr,cc,ii,'digester')['basis'];return aa,rr,cc,ii,shared.json_bytes(pp)
        # At half selection primary reject is 4.5 + 10 = 14.5 t/day;
        # it exactly fits the secondary capacity, hence 5 t/day organic output
        # and still 2.5 t/day to AD. Capacity-limited networks are nonlinear.
        positive('half-selected-366-days',repack(.5),lambda v:glucose(v,.5,1))
        positive('zero-selected-source',repack(0),lambda v:glucose(v,0,0))
        def refuse(name,data):
            paths=case_files('bad-'+name,data)
            try:preview_owned_ad(*data)
            except (ValueError,OverflowError,TypeError,KeyError):pass
            else:raise ValueError('Python accepted '+name)
            batch.append(dict(name=name,files=list(map(str,paths)),expected=None,oracle=None,digests=list(map(digest,data))))
            require(all(x.read_bytes()==b for x,b in zip(paths,data)),'Refusal changed input');rejections.append(name);print('OWNED AD REFUSAL PASS:',name,flush=True)
        edits={
          'non-ad-destination':lambda p:p.update(destinationId='compost'),
          'fabricated-wet-feed':lambda p:p['declarations'][1].update(wetKgPerDay=100),
          'second-route-fraction':lambda p:p['declarations'][1].update(routeFraction=.8),
          'missing-component':lambda p:p['declarations'].pop(),
          'component-order':lambda p:p['declarations'].reverse(),
          'excess-biodegradable':lambda p:p['declarations'][1].update(volatileFractionOfSolids=1,degradableFractionOfVs=1),
          'excess-sulfur':lambda p:p['declarations'][1].update(substrate=dict(C=.4,H=.05,O=.15,N=0,S=.4)),
          'phosphorus-substrate':lambda p:p['declarations'][1]['substrate'].update(P=.01),
          'bad-substrate-sum':lambda p:p['declarations'][1]['substrate'].update(C=.5),
          'boolean-fraction':lambda p:p['declarations'][1].update(conversionFraction=True),
          'negative-water':lambda p:p['settings'].update(addedWaterKgPerDay=-1),
          'fabricated-feeds':lambda p:p['settings'].update(feeds=[]),
          'missing-provenance':lambda p:p['declarations'][1].update(source=None),
          'wrong-model':lambda p:p['basis'].update(adModelFingerprint='sha256:'+'0'*64),
          'wrong-year':lambda p:p['basis'].update(designYear=2028),
          'annual-override':lambda p:p.update(annualization='REPEAT_DESIGN_DAY'),
        }
        for name,edit in edits.items():
            bad=deepcopy(template);edit(bad);refuse(name,(*original[:4],shared.json_bytes(bad)))
        refuse('changed-intake-bytes',(a,r,c,i+b'\n',p));refuse('changed-connected-bytes',(a,r,c+b'\n',i,p))
        refuse('duplicate-key',(*original[:4],b'{"schema":"a","schema":"b"}'));refuse('underflow',(*original[:4],b'{"x":1e-999}'));refuse('nonfinite',(*original[:4],b'{"x":1e999}'));refuse('oversized',(*original[:4],b' '*(524288+1)))
        # One bounded Node process independently runs all exact input files.
        # CLI behavior is tested separately below; no test-result cache.
        script = """import {readFileSync} from 'node:fs';
import {previewOwnedAd} from './tools/facility/owned_ad.mjs';
const rows=JSON.parse(readFileSync(0,'utf8')),out=[];
for(const row of rows){try{out.push({name:row.name,accepted:true,report:await previewOwnedAd(...row.files.map(f=>readFileSync(f)))});}catch(error){out.push({name:row.name,accepted:false,message:String(error.message)});}}
console.log(JSON.stringify(out));"""
        payload=json.dumps([dict(name=x['name'],files=x['files']) for x in batch])
        q=subprocess.run(['node','--experimental-strip-types','--import','./tools/connect/deny_net.mjs','--input-type=module','-e',script],cwd=ROOT,env=env,input=payload,encoding='utf-8',capture_output=True,timeout=90,check=True)
        actual=json.loads(q.stdout);require(len(actual)==len(batch),'Incomplete batch evidence')
        for row,out in zip(batch,actual):
            require(out['name']==row['name'] and out['accepted']==(row['expected'] is not None),'Unexpected TS disposition: '+row['name'])
            if row['expected'] is not None:
                row['oracle'](out['report']);check_identity(out['report'],[Path(x).read_bytes() for x in row['files']]);numeric+=compare(row['expected'],out['report'])
        # Both CLIs must fail without output for a representative semantic and
        # lexical refusal in addition to overwrite protection and exact preview.
        for row in (next(x for x in batch if x['name']=='excess-sulfur'),next(x for x in batch if x['name']=='duplicate-key')):
            for k,cmd in enumerate((NODE,PYTHON)):
                target=folder/f"refused-{row['name']}-{k}.json"
                q=subprocess.run([*map(str,cmd),'preview',*row['files'],'--out',str(target)],cwd=ROOT,env=env,capture_output=True,timeout=60)
                require(q.returncode!=0 and not target.exists(),'CLI accepted '+row['name']);cli_checks+=1
        paths=case_files('cli',original)
        for k,cmd in enumerate((NODE,PYTHON)):
            inspected=json.loads(run(cmd+['inspect',*paths[:4],'digester']));require(inspected['status']=='PLAN_REQUIRED' and inspected['planTemplate']['settings'] is None,'Incomplete inspect template');cli_checks+=1
            output=folder/f'cli-preview-{k}.json';run(cmd+['preview',*paths,'--out',output]);actual=json.loads(output.read_bytes());glucose(actual);check_identity(actual,original);compare(example,actual);cli_checks+=1
            for target in (output,paths[0],paths[-1]):
                before=target.read_bytes();q=subprocess.run([*map(str,cmd),'preview',*map(str,paths),'--out',str(target)],cwd=ROOT,env=env,capture_output=True,timeout=60);require(q.returncode!=0 and target.read_bytes()==before,'CLI overwrite');cli_checks+=1
        require(all(x.read_bytes()==b for x,b in zip(paths,original)),'CLI mutated original files')
        require(all([digest(Path(f).read_bytes()) for f in row['files']]==row['digests'] for row in batch),'Batch changed source files')
    require(tuple(x.read_bytes() for x in FIXTURES)==original,'Fixture mutation')
    data=shared.json_bytes(example);put(example_path,data)
    return dict(validCases=len(positives),validCaseNames=positives,rejections=len(rejections),rejectionNames=rejections,numericFields=numeric,cliChecks=cli_checks,fixtureSha256=dict(zip(NAMES,map(digest,original))),exampleSha256=digest(data),analyticOracle='PASS',inputPreservation='PASS')


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',type=Path,required=True);p.add_argument('--example-out',type=Path,required=True);a=p.parse_args()
    paths=[a.out.resolve(),a.example_out.resolve()];require(len(set(paths))==2 and all(not x.is_relative_to(ROOT) and not x.exists() and x.parent.is_dir() for x in paths),'New evidence paths outside source required')
    commit,tree=clean_source_identity();result=verify(paths[1]);require(clean_source_identity()==(commit,tree),'Source changed during verification')
    report=dict(status='PASS',scope='PROJECT_BOUND_OWNED_AD_PARITY',commit=commit,tree=tree,externalAcceptance='NOT_ESTABLISHED',**result);put(paths[0],(json.dumps(report,sort_keys=True,indent=2,allow_nan=False)+'\n').encode());print(json.dumps(report))

if __name__=='__main__':main()
