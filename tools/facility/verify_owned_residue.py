#!/usr/bin/env python3
"""Independent molecular, capacity and exact-source secondary storage checks."""
import argparse
from copy import deepcopy
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from owned_residue import inspect_owned_residue, preview_owned_residue, digest, shared
from verify_network import clean_source_identity, compare
from verify_material_routing import require, near, run

ROOT=Path(__file__).resolve().parents[2]
NAMES=('material-analytic.openenviro','routing-analytic.plan.json','connected-mrf-analytic.plan.json','intake-analytic.plan.json','owned-disposal-analytic.plan.json','owned-ad-analytic.plan.json','owned-compost-analytic.plan.json','owned-residue-analytic.plan.json')
FIXTURES=tuple(ROOT/'data/material'/n for n in NAMES)
NODE=['node','--experimental-strip-types','--import','./tools/connect/deny_net.mjs','tools/facility/owned_residue.mjs']
PYTHON=[sys.executable,'-B','tools/facility/owned_residue.py']


def write(path,data):
    with path.open('xb') as f:f.write(data)


def independent(report):
    require(report['status']=='PREVIEW' and report['application']=='NOT_APPLIED' and report['authenticity']=='NOT_ESTABLISHED' and report['annualProcess'] is None,'No applied or scientific acceptance')
    r=report;inputs=r['boundary']['input'];outputs=r['boundary']['output'];near(inputs['wetTonnesPerDay'],outputs['wetTonnesPerDay']);near(r['boundary']['massResidualTonnesPerDay'],0)
    for e in 'CHONSP':near(inputs['elementsTonnesPerDay'][e],outputs['elementsTonnesPerDay'][e])
    for row in r['rows']:
        near(row['available']['wetTonnesPerDay'],row['stored']['wetTonnesPerDay']+row['remaining']['wetTonnesPerDay']);near(row['stored']['wetTonnesPerDay'],row['available']['wetTonnesPerDay']*row['storagePartsPerMillion']/1000000)
        for e in 'CHONSP':near(row['available']['elementsTonnesPerDay'][e],row['stored']['elementsTonnesPerDay'][e]+row['remaining']['elementsTonnesPerDay'][e])
    near(r['landfill']['wetTonnesPerDay'],r['direct']['wetTonnesPerDay']+sum(x['stored']['wetTonnesPerDay'] for x in r['rows']))
    near(outputs['wetTonnesPerDay'],r['landfill']['wetTonnesPerDay']+r['remaining']['wetTonnesPerDay']+sum(x['wetTonnesPerDay'] for x in r['other']))
    require([x['id'] for x in r['rows']]==['digestate','compost-reaction-remainder','bottom-ash','captured-ash'] and 'stack-dust' in [x['id'] for x in r['other']],'Physical output identity')
    cap=r['receiving']['capacityWetTonnesPerDay'];require(r['receiving']['intakeStatus']==('UNKNOWN' if cap is None else 'WITHIN_DECLARED_LIMIT' if cap>=r['landfill']['wetTonnesPerDay'] else 'EXCEEDS_DECLARED_LIMIT'),'Receiving capacity')


def hand(report,mode='partial'):
    independent(report);r=report
    for a,b in zip([x['available']['wetTonnesPerDay'] for x in r['rows']],[2.475,1.02+1.6195808096257776,.804,.1809]):near(a,b)
    near(r['rows'][0]['available']['elementsTonnesPerDay']['C'],.5625-.03339189369213348*12.01/16.042-.09160810630786652*12.01/44.01)
    near(r['rows'][1]['available']['elementsTonnesPerDay']['C'],.5625*.8)
    near(r['rows'][2]['available']['elementsTonnesPerDay']['P'],.043*.8);near(r['rows'][3]['available']['elementsTonnesPerDay']['P'],.043*.2*.9);near(next(x for x in r['other'] if x['id']=='stack-dust')['elementsTonnesPerDay']['P'],.043*.2*.1)
    fractions={'partial':[.1,0,.25,0],'none':[0,0,0,0],'all':[1,1,1,1]}[mode]
    masses=[2.475,1.02+1.6195808096257776,.804,.1809];stored=[m*f for m,f in zip(masses,fractions)];near(r['landfill']['wetTonnesPerDay'],34.5+sum(stored));near(r['remaining']['wetTonnesPerDay'],sum(masses)-sum(stored))
    if r['annual'] is not None:
        density=[1,1,1 if mode=='all' else 1.3,1];vol=365*(34.5/.8+sum(m/d for m,d in zip(stored,density)));near(r['annual']['wasteVolume'],vol);near(r['annual']['targetAirspace'],vol*1.15*1.1);near(r['annual']['annualStoredTonnes'],(34.5+sum(stored))*365)


def verify(example_path,workspace_path):
    original=tuple(x.read_bytes() for x in FIXTURES);base=shared.read_json(original[-1]);batch=[];valid=[];invalid=[];numeric=0;cli_checks=0
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1');env.pop('NODE_OPTIONS',None);env.pop('NODE_PATH',None)
    with tempfile.TemporaryDirectory(prefix='oe owned residue ') as td:
        folder=Path(td)
        def paths_for(name,data):
            paths=[]
            for j,b in enumerate(data):p=folder/f'{name}-{j}.json';write(p,b);paths.append(p)
            return paths
        def identities(r,data):
            keys=('archiveSha256','routingPlanSha256','connectedPlanSha256','intakePlanSha256','disposalPlanSha256','adPlanSha256','compostPlanSha256');require([r['basis'][k] for k in keys]+[r['residuePlanSha256']]==list(map(digest,data)),'Exact upstream and residue identities')
        def accept(name,data,check):
            value=preview_owned_residue(*data);check(value);identities(value,data);valid.append(name);batch.append(dict(name=name,files=list(map(str,paths_for(name,data))),expected=value,check=check));return value
        def reject(name,data):
            try:preview_owned_residue(*data)
            except (ValueError,TypeError,KeyError,OverflowError):pass
            else:raise ValueError('Python accepted invalid residue case '+name)
            invalid.append(name);batch.append(dict(name=name,files=list(map(str,paths_for(name,data))),expected=None))
        def altered(edit):
            p=deepcopy(base);edit(p);return (*original[:-1],shared.json_bytes(p))
        example=accept('partial-transfer',original,hand)
        def fractions(p,n):
            for row in p['allocations']:row.update(storagePartsPerMillion=n,compactedDensity=1 if n else None)
        accept('no-transfer',altered(lambda p:fractions(p,0)),lambda x:hand(x,'none'))
        accept('full-transfer-over-capacity',altered(lambda p:fractions(p,1000000)),lambda x:hand(x,'all'))
        def daily_only(x):hand(x);require(x['annual'] is None,'Daily only must not annualize')
        accept('daily-only',altered(lambda p:p.update(repeatAssumption=None)),daily_only)
        def upstream_rebind(intake_edit=None,disposal_edit=None,ad_edit=None,co_edit=None):
            f=list(original[:-1]);intake=shared.read_json(f[3]);
            if intake_edit:
                intake_edit(intake);f[3]=shared.json_bytes(intake)
            for j,edit in ((4,disposal_edit),(5,ad_edit),(6,co_edit)):
                if intake_edit or edit:
                    p=shared.read_json(f[j]);p['basis']['intakePlanSha256']=digest(f[3]);
                    if edit:edit(p)
                    f[j]=shared.json_bytes(p)
            p=deepcopy(base);p['basis']=inspect_owned_residue(*f)['context']['basis'];return f,p
        def capacity_unknown(x):hand(x);require(x['receiving']['intakeStatus']=='UNKNOWN' and x['annual']['targetMargin'] is None,'Missing capacities remain unknown')
        def unknown_intake(i):next(x for x in i['destinations'] if x['kind']=='LANDFILL')['capacityWetTonnesPerDay']=None
        f,p=upstream_rebind(unknown_intake,lambda d:d['landfill'].update(availableAirspace=None));accept('unknown-receiving-and-airspace',(*f,shared.json_bytes(p)),capacity_unknown)
        f,p=upstream_rebind(lambda i:i.update(annualization='DESIGN_DAY_ONLY',repeatAssumption=None));reject('no-upstream-repeat',(*f,shared.json_bytes(p)));p['repeatAssumption']=None;accept('upstream-daily-only',(*f,shared.json_bytes(p)),daily_only)
        f,p=upstream_rebind(disposal_edit=lambda d:d['thermal']['operation'].update(flyAshFraction=0));p['allocations'][2]['storagePartsPerMillion']=0
        def no_fly(x):independent(x);near(x['rows'][2]['available']['wetTonnesPerDay'],1.005);near(x['rows'][3]['available']['wetTonnesPerDay'],0);near(next(v for v in x['other'] if v['id']=='stack-dust')['wetTonnesPerDay'],0)
        accept('no-fly-ash',(*f,shared.json_bytes(p)),no_fly)
        f,p=upstream_rebind(co_edit=lambda c:[row.update(fraction=0) for row in c['oxidation']]);
        def no_oxidation(x):independent(x);near(x['rows'][1]['available']['wetTonnesPerDay'],2.75)
        accept('zero-compost-oxidation',(*f,shared.json_bytes(p)),no_oxidation)
        edits={'fabricated-mass':lambda p:p['allocations'][0].update(wetTonnesPerDay=10),'wrong-residue':lambda p:p['allocations'][0].update(id='stack-dust'),'duplicate-residue':lambda p:p['allocations'][1].update(id=p['allocations'][0]['id']),'over-allocation':lambda p:p['allocations'][0].update(storagePartsPerMillion=1000001),'negative-allocation':lambda p:p['allocations'][0].update(storagePartsPerMillion=-1),'fractional-ppm':lambda p:p['allocations'][0].update(storagePartsPerMillion=.25),'boolean-ppm':lambda p:p['allocations'][0].update(storagePartsPerMillion=True),'missing-row':lambda p:p['allocations'].pop(),'missing-density':lambda p:p['allocations'][0].update(compactedDensity=None),'zero-density':lambda p:p['allocations'][0].update(compactedDensity=0),'negative-density':lambda p:p['allocations'][0].update(compactedDensity=-1),'too-high-density':lambda p:p['allocations'][0].update(compactedDensity=101),'stale-basis':lambda p:p['basis'].update(archiveSha256='0'*64),'stale-model':lambda p:p['basis'].update(residueModelFingerprint='sha256:'+'0'*64),'stale-ad':lambda p:p['basis'].update(adPlanSha256='0'*64),'boolean-revision':lambda p:p['basis'].update(projectRevision=True),'wrong-destination':lambda p:p.update(receivingDestinationId='other'),'missing-ash-policy':lambda p:p.update(ashPolicy=None),'blank-source':lambda p:p.update(source=' '),'blank-repeat':lambda p:p.update(repeatAssumption=''),'fabricated-volume':lambda p:p.update(annual={'targetAirspace':0})}
        for name,edit in edits.items():reject(name,altered(edit))
        for name,raw in [('duplicate-key',b'{"schema":"a","schema":"b"}'),('underflow',b'{"x":1e-999}'),('nonfinite',b'{"x":1e999}'),('oversized',b' '*(524288+1))]:reject(name,(*original[:-1],raw))
        reject('changed-disposal-bytes',(*original[:4],original[4]+b'\n',*original[5:]));reject('changed-compost-bytes',(*original[:6],original[6]+b'\n',original[7]))
        script="""import {readFileSync} from 'node:fs';import {previewOwnedResidue} from './tools/facility/owned_residue.mjs';const rows=JSON.parse(readFileSync(0,'utf8')),out=[];for(const row of rows){try{out.push({name:row.name,accepted:true,report:await previewOwnedResidue(...row.files.map(f=>readFileSync(f)))});}catch(error){out.push({name:row.name,accepted:false,message:String(error.message)});}}console.log(JSON.stringify(out));"""
        q=subprocess.run(['node','--experimental-strip-types','--import','./tools/connect/deny_net.mjs','--input-type=module','-e',script],cwd=ROOT,env=env,input=json.dumps([dict(name=x['name'],files=x['files']) for x in batch]),encoding='utf-8',capture_output=True,timeout=120,check=True)
        actual=json.loads(q.stdout);require(len(actual)==len(batch),'Complete batch evidence')
        for row,out in zip(batch,actual):
            require(out['name']==row['name'] and out['accepted']==(row['expected'] is not None),'Unexpected TS disposition '+row['name']+': '+out.get('message',''))
            if row['expected'] is not None:row['check'](out['report']);identities(out['report'],[Path(x).read_bytes() for x in row['files']]);numeric+=compare(row['expected'],out['report'])
        cli=paths_for('cli',original)
        for j,cmd in enumerate((NODE,PYTHON)):
            result=json.loads(run(cmd+['inspect',*cli[:-1]]));compare(inspect_owned_residue(*original[:-1]),result);cli_checks+=1
            out=folder/f'preview-{j}.json';run(cmd+['preview',*cli,'--out',out]);r=json.loads(out.read_bytes());compare(example,r);hand(r);cli_checks+=1
            old=out.read_bytes();run(cmd+['preview',*cli,'--out',out],False);require(out.read_bytes()==old,'Existing output overwritten');cli_checks+=1
            run(cmd+['preview',*cli,'--out',cli[0]],False);require(cli[0].read_bytes()==original[0],'Input overwritten');cli_checks+=1
            bad=folder/f'bad-{j}.json';write(bad,b'{"schema":"bad"}');not_created=folder/f'refused-{j}.json';run(cmd+['preview',*cli[:-1],bad,'--out',not_created],False);require(not not_created.exists(),'Refusal produced report');cli_checks+=1
            require(tuple(x.read_bytes() for x in cli)==original,'CLI mutated input');cli_checks+=1
        html=folder/'workspace.html';run(NODE+['workspace',*cli,'--out',html]);raw=html.read_bytes();require(0<len(raw)<=262144 and b'OWNED_RESIDUE' not in raw[:50] and raw.startswith(b'<!doctype html>'),'Workspace bytes');cli_checks+=1
        run(NODE+['workspace',*cli,'--out',html],False);require(html.read_bytes()==raw,'Workspace overwritten');cli_checks+=1
        require(tuple(x.read_bytes() for x in FIXTURES)==original,'Fixtures changed')
        result_bytes=shared.json_bytes(example);write(example_path,result_bytes);write(workspace_path,raw)
    return dict(status='PASS',scope='PROJECT_BOUND_OWNED_RESIDUE_PARITY',validCases=len(valid),validCaseNames=valid,rejections=len(invalid),rejectionNames=invalid,numericFields=numeric,cliChecks=cli_checks,fixtureSha256=dict(zip(NAMES,map(digest,original))),exampleSha256=digest(result_bytes),workspaceSha256=digest(raw),workspaceBytes=len(raw),analyticOracle='PASS',inputPreservation='PASS',externalAcceptance='NOT_ESTABLISHED')


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--out',type=Path,required=True);ap.add_argument('--example-out',type=Path,required=True);ap.add_argument('--workspace-out',type=Path,required=True);args=ap.parse_args();identity=clean_source_identity();report=verify(args.example_out,args.workspace_out);require(clean_source_identity()==identity,'Source changed');report.update(commit=identity[0],tree=identity[1]);write(args.out,shared.json_bytes(report));print(json.dumps(report,ensure_ascii=True));


if __name__=='__main__':main()
