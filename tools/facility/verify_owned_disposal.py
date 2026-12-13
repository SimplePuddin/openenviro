#!/usr/bin/env python3
"""Cross-language exact-input WtE/direct storage and four-process screening evidence."""
import argparse
from copy import deepcopy
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from owned_disposal import inspect_owned_disposal, preview_owned_disposal, digest, shared
from verify_network import clean_source_identity, compare
from verify_material_routing import require, near, run

ROOT=Path(__file__).resolve().parents[2]
NAMES=('material-analytic.openenviro','routing-analytic.plan.json','connected-mrf-analytic.plan.json','intake-analytic.plan.json','owned-disposal-analytic.plan.json','owned-ad-analytic.plan.json','owned-compost-analytic.plan.json')
FIXTURES=tuple(ROOT/'data/material'/n for n in NAMES)
NODE=['node','--experimental-strip-types','--import','./tools/connect/deny_net.mjs','tools/facility/owned_disposal.mjs']
PYTHON=[sys.executable,'-B','tools/facility/owned_disposal.py']
OXYGEN=32*(3.69/12.01+.516/1.008/4+.043/32.06-3.16/32)
AIR=OXYGEN*1.5*(1+79/21*28.02/32)
ENERGY=(8600*16-5900*2.442)/3.6
COMPOST_OXYGEN=32*(.5625*.2/12.01+(.075*.2/1.008-3*.0375*.2/14.01)/4-.475*.2/32)


def put(p,b):
    with p.open('xb') as f:f.write(b)


def oracle(r,joint=False,lhv=16,available=20000,cover=.15,reserve=.1,annual=True):
    require(r['status']=='PREVIEW' and r['application']=='NOT_APPLIED' and r['authenticity']=='NOT_ESTABLISHED' and r['annualProcess'] is None,'Preview scope')
    require(r['scope']==('PROJECT_BOUND_OWNED_FOUR_PROCESS_DESIGN_DAY' if joint else 'PROJECT_BOUND_OWNED_DISPOSAL_DESIGN_DAY'),'Joint scope')
    t,l,s=r['thermal'],r['landfill'],r['selectedBoundary'];q=t['ledger'];w=t['result'];energy=(8600*lhv-5900*2.442)/3.6
    for a,b in [(t['feed']['wetKgPerDay'],14500),(w['throughput']['processedWetKgPerDay'],14500),(w['combustion']['theoreticalOxygenKgPerDay'],OXYGEN*1000),(q['externalDryAirTonnesPerDay'],AIR),(q['inertAshTonnesPerDay'],1.005),(q['phosphorusInAshTonnesPerDay'],.043),(q['outputs']['bottomAshTonnesPerDay'],.804),(q['outputs']['capturedDryAshTonnesPerDay'],.1809),(q['outputs']['stackDustTonnesPerDay'],.0201),(w['energy']['wasteKwhPerDay'],energy),(w['energy']['netElectricKwhPerDay'],max(energy,0)*.8*.3-100),(w['energy']['usefulHeatKwhPerDay'],max(energy,0)*.8*.5*.8),(q['outputTonnesPerDay'],14.5+AIR),(l['directStoredDaily']['wetMass'],34.5),(s['outputs']['pendingTonnesPerDay'],46 if joint else 51),(s['inputTonnesPerDay'],100+AIR+(.35+COMPOST_OXYGEN if joint else 0)),(s['outputTonnesPerDay'],s['inputTonnesPerDay']),(s['massResidualTonnesPerDay'],0)]:near(a,b)
    if annual:
        d=l['annualAirspace'];m=34.5*365;v=m/.8;occ=v*(1+cover);target=occ*(1+reserve)
        for a,b in [(d['totalLandfillMass'],m),(d['wasteVolume'],v),(d['occupiedVolume'],occ),(d['targetAirspace'],target)]:near(a,b)
        require(d['capacityAdequate']==(None if available is None else available>=occ) and d['targetAdequate']==(None if available is None else available>=target),'Airspace threshold')
    else:require(l['annualAirspace'] is None and l['annualAirspaceStatus']=='REPEAT_ASSUMPTION_REQUIRED','No implicit annual estimate')
    for e in 'CHONSP':
        near(q['elementInputTonnesPerDay'][e],q['elementOutputTonnesPerDay'][e]);near(s['elementInputTonnesPerDay'][e],s['elementOutputTonnesPerDay'][e])
    require(len(r['otherUnprocessed'])==(2 if joint else 4),'Unique destination consumption')
    if joint:
        near(s['outputs']['adReactorTonnesPerDay'],2.6);near(s['outputs']['compostReactionTonnesPerDay'],2.75+COMPOST_OXYGEN)
    else:require(r['biological'] is None,'No phantom biological processing')


def verify(example_path,joint_path):
    original=tuple(x.read_bytes() for x in FIXTURES);a,r,c,i,p,ad,co=original;template=shared.read_json(p)
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1');env.pop('NODE_OPTIONS',None);env.pop('NODE_PATH',None)
    batch=[];valid=[];invalid=[];numeric=0;cli_checks=0
    with tempfile.TemporaryDirectory(prefix='oe owned disposal ') as td:
        folder=Path(td)
        def paths_for(name,data):
            paths=[]
            for j,raw in enumerate(data):
                path=folder/f'{name}-{j}.json';put(path,raw);paths.append(path)
            return paths
        def identity(report,data):
            b=report['basis'];require([b[k] for k in ('archiveSha256','routingPlanSha256','connectedPlanSha256','intakePlanSha256')]+[report['disposalPlanSha256']]==list(map(digest,data[:5])),'Exact disposal sources')
            if len(data)==7:require([report['biological'][k]['planSha256'] for k in ('ad','compost')]==list(map(digest,data[5:])),'Exact biology sources')
        def accept(name,data,check):
            expected=preview_owned_disposal(*data);check(expected);identity(expected,data);valid.append(name);batch.append(dict(name=name,files=list(map(str,paths_for(name,data))),digests=list(map(digest,data)),expected=expected,check=check));return expected
        def refuse(name,data):
            try:preview_owned_disposal(*data)
            except (ValueError,TypeError,KeyError,OverflowError):pass
            else:raise ValueError('Python accepted invalid case '+name)
            invalid.append(name);batch.append(dict(name=name,files=list(map(str,paths_for(name,data))),digests=list(map(digest,data)),expected=None))
        example=accept('owned-wte-landfill',original[:5],oracle)
        joint=accept('four-process',original,lambda x:oracle(x,True))
        for name,edit,check in [('zero-lhv',lambda p:p['thermal']['heatingValue'].update(mjPerKg=0),lambda x:oracle(x,lhv=0)),('airspace-shortfall',lambda p:p['landfill'].update(availableAirspace=18000),lambda x:oracle(x,available=18000)),('airspace-unknown',lambda p:p['landfill'].update(availableAirspace=None),lambda x:oracle(x,available=None)),('zero-cover-reserve',lambda p:p['landfill'].update(coverFractionOfWasteVolume=0,reserveFraction=0),lambda x:oracle(x,cover=0,reserve=0))]:
            v=deepcopy(template);edit(v);accept(name,(*original[:4],shared.json_bytes(v)),check)
        daily=shared.read_json(i);daily.update(annualization='DESIGN_DAY_ONLY',repeatAssumption=None);daily_raw=shared.json_bytes(daily);v=deepcopy(template);v['basis']['intakePlanSha256']=digest(daily_raw);accept('daily-only',(a,r,c,daily_raw,shared.json_bytes(v)),lambda x:oracle(x,annual=False))
        edits={'wrong-thermal':lambda p:p.update(thermalDestinationId='digester'),'wrong-landfill':lambda p:p.update(landfillDestinationId='thermal'),'stale-model':lambda p:p['basis'].update(disposalModelFingerprint='sha256:'+'0'*64),'boolean-revision':lambda p:p['basis'].update(projectRevision=True),'fabricated-feed':lambda p:p['thermal'].update(wetMass=50),'fabricated-dry':lambda p:p['thermal'].update(dry={'C':1}),'missing-inert-policy':lambda p:p['thermal'].update(ashPolicy=None),'auxiliary-fuel':lambda p:p['thermal']['operation'].update(auxiliaryFuel={}), 'reagent':lambda p:p['thermal']['operation'].update(calciumHydroxideKgPerDay=1),'capacity':lambda p:p['thermal']['operation'].update(capacityKgPerHour=10),'energy-fractions':lambda p:p['thermal']['operation'].update(electricFractionOfRecovered=.9),'fossil-fraction':lambda p:p['thermal'].update(fossilCarbonFraction=2),'missing-source':lambda p:p['thermal'].update(source=None),'blank-source':lambda p:p['landfill']['source'].update(citation=' '),'density':lambda p:p['landfill'].update(compactedDensity=0),'reserve':lambda p:p['landfill'].update(reserveFraction=-1),'fabricated-annual-mass':lambda p:p['landfill'].update(annualLandfill=1000),'ash-reroute':lambda p:p['landfill'].update(includeAsh=True)}
        for name,edit in edits.items():
            v=deepcopy(template);edit(v);refuse(name,(*original[:4],shared.json_bytes(v)))
        refuse('changed-intake-bytes',(a,r,c,i+b'\n',p));refuse('changed-connected-bytes',(a,r,c+b'\n',i,p))
        for name,raw in [('duplicate-key',b'{"schema":"a","schema":"b"}'),('underflow',b'{"x":1e-999}'),('nonfinite',b'{"x":1e999}'),('oversized',b' '*(524288+1))]:refuse(name,(*original[:4],raw))
        v=shared.read_json(ad);v['basis']['intakePlanSha256']='0'*64;refuse('joint-stale-ad',(*original[:5],shared.json_bytes(v),co));refuse('joint-incomplete',original[:6]);refuse('joint-wrong-biology',(*original[:5],co,co))
        script="""import {readFileSync} from 'node:fs';import {previewOwnedDisposal} from './tools/facility/owned_disposal.mjs';const rows=JSON.parse(readFileSync(0,'utf8')),out=[];for(const row of rows){try{out.push({name:row.name,accepted:true,report:await previewOwnedDisposal(...row.files.map(f=>readFileSync(f)))});}catch(error){out.push({name:row.name,accepted:false,message:String(error.message)});}}console.log(JSON.stringify(out));"""
        q=subprocess.run(['node','--experimental-strip-types','--import','./tools/connect/deny_net.mjs','--input-type=module','-e',script],cwd=ROOT,env=env,input=json.dumps([dict(name=x['name'],files=x['files']) for x in batch]),encoding='utf-8',capture_output=True,timeout=90,check=True)
        actual=json.loads(q.stdout);require(len(actual)==len(batch),'Complete batch evidence')
        for row,out in zip(batch,actual):
            require(out['name']==row['name'] and out['accepted']==(row['expected'] is not None),'Unexpected TS disposition '+row['name'])
            if row['expected'] is not None:
                row['check'](out['report']);identity(out['report'],[Path(x).read_bytes() for x in row['files']]);numeric+=compare(row['expected'],out['report'])
        cli=paths_for('cli',original)
        for k,cmd in enumerate((NODE,PYTHON)):
            inspected=json.loads(run(cmd+['inspect',*cli[:4],'thermal','landfill']));compare(inspect_owned_disposal(*original[:4],'thermal','landfill'),inspected);cli_checks+=1
            for mode,files,expected in [('preview',cli[:5],example),('joint',cli,joint)]:
                out=folder/f'{mode}-{k}.json';run(cmd+[mode,*files,'--out',out]);value=json.loads(out.read_bytes());oracle(value,mode=='joint');compare(expected,value);identity(value,[x.read_bytes() for x in files]);cli_checks+=1
                for target in (out,files[0],files[-1]):
                    before=target.read_bytes();run(cmd+[mode,*files,'--out',target],False);require(target.read_bytes()==before,'CLI overwrite');cli_checks+=1
            for name in ('capacity','duplicate-key','joint-stale-ad'):
                row=next(x for x in batch if x['name']==name);mode='preview' if len(row['files'])==5 else 'joint';out=folder/f'refused-{name}-{k}.json';run(cmd+[mode,*row['files'],'--out',out],False);require(not out.exists(),'Refused CLI wrote report');cli_checks+=1
        require(all([digest(Path(f).read_bytes()) for f in row['files']]==row['digests'] for row in batch),'Batch mutated inputs');require(tuple(x.read_bytes() for x in cli)==original,'CLI mutated inputs')
    require(tuple(x.read_bytes() for x in FIXTURES)==original,'Fixture mutation')
    x,y=shared.json_bytes(example),shared.json_bytes(joint);put(example_path,x);put(joint_path,y)
    return dict(validCases=len(valid),validCaseNames=valid,rejections=len(invalid),rejectionNames=invalid,numericFields=numeric,cliChecks=cli_checks,fixtureSha256=dict(zip(NAMES,map(digest,original))),disposalExampleSha256=digest(x),jointExampleSha256=digest(y),analyticOracle='PASS',inputPreservation='PASS')


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ('out','example-out','joint-out'):p.add_argument('--'+name,type=Path,required=True)
    args=p.parse_args();paths=[x.resolve() for x in (args.out,args.example_out,args.joint_out)]
    require(len(set(paths))==3 and all(not x.is_relative_to(ROOT) and not x.exists() and x.parent.is_dir() for x in paths),'New evidence paths outside source required')
    commit,tree=clean_source_identity();result=verify(*paths[1:]);require(clean_source_identity()==(commit,tree),'Source changed during verification');report=dict(status='PASS',scope='PROJECT_BOUND_OWNED_DISPOSAL_PARITY',commit=commit,tree=tree,externalAcceptance='NOT_ESTABLISHED',**result);put(paths[0],(json.dumps(report,sort_keys=True,indent=2,allow_nan=False)+'\n').encode());print(json.dumps(report))

if __name__=='__main__':main()
