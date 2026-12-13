#!/usr/bin/env python3
"""Exact-source independent compost and joint biological screening acceptance."""
import argparse
from copy import deepcopy
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from owned_compost import inspect_owned_compost, preview_owned_compost, preview_owned_biological, digest, shared
from material_routing import material, inspect_routing
from connected_material import inspect_connected
from terminal_intake import inspect_intake
from owned_ad import inspect_owned_ad
from verify_network import clean_source_identity, compare
from verify_material_routing import require, near, run

ROOT = Path(__file__).resolve().parents[2]
NAMES = ('material-analytic.openenviro','routing-analytic.plan.json','connected-mrf-analytic.plan.json','intake-analytic.plan.json','owned-ad-analytic.plan.json','owned-compost-analytic.plan.json')
FIXTURES = tuple(ROOT/'data/material'/n for n in NAMES)
NODE = ['node','--experimental-strip-types','--import','./tools/connect/deny_net.mjs','tools/facility/owned_compost.mjs']
PYTHON = [sys.executable,'-B','tools/facility/owned_compost.py']


def put(path, data):
    with path.open('xb') as f:
        f.write(data)


def chemistry(f):
    c,h,o,n = .5625*f/12.01, .075*f/1.008, .475*f/16, .0375*f/14.01
    return 32*(c+(h-3*n)/4-o/2), c*44.01, n*17.034, (h-3*n)/2*18.016, 1.25-1.15*f


def scope(r, kind):
    require(r['status']=='PREVIEW' and r['scope']=='PROJECT_BOUND_OWNED_'+kind+'_DESIGN_DAY' and r['annual'] is None and r['application']=='NOT_APPLIED' and r['authenticity']=='NOT_ESTABLISHED','Read-only design-day scope')


def oracle(r, fraction=.2, water=.25, share=1, feed_scale=1):
    scope(r,'COMPOST')
    wet,dry,free = 2.5*feed_scale,1.25*feed_scale,1.25*feed_scale+water
    oxygen,co2,nh3,reaction_water,residual = (x*feed_scale for x in chemistry(fraction))
    mix,q,l,s = r['mix'],r['reaction'],r['reactionLedger'],r['selectedBoundary']
    for k,v in dict(totalWetMass=wet+water,totalWaterMass=free,totalDryMass=dry,totalCarbonMass=.5625*feed_scale,totalNitrogenMass=.0375*feed_scale).items():near(mix[k],v)
    if wet+water:near(mix['moistureFraction'],free/(wet+water))
    else:require(mix['moistureFraction'] is None,'Empty moisture undefined')
    if feed_scale:near(mix['carbonNitrogenRatio'],15)
    else:require(mix['carbonNitrogenRatio'] is None,'Empty C/N undefined')
    for k,v in dict(oxidizedDryMassProxy=dry*fraction,oxidizedCHONMass=1.15*fraction*feed_scale,oxygenDemand=oxygen,carbonDioxide=co2,ammonia=nh3,netReactionWater=reaction_water).items():near(q[k],v)
    for k,v in dict(remainingDryTonnesPerDay=residual,freeWaterTonnesPerDay=free+reaction_water,carbonDioxideTonnesPerDay=co2,ammoniaEquivalentTonnesPerDay=nh3).items():near(l['outputs'][k],v)
    near(l['inputTonnesPerDay'],wet+water+oxygen);near(l['outputTonnesPerDay'],wet+water+oxygen);near(sum(l['outputs'].values()),l['outputTonnesPerDay']);near(l['massResidualTonnesPerDay'],0)
    for e in 'CHONSP':near(l['elementInputTonnesPerDay'][e],l['elementOutputTonnesPerDay'][e])
    for e in 'SP':near(r['remainingByComponent'][1]['remainingDryElements'][e],.00625*feed_scale)
    near(r['remainingByComponent'][1]['uncharacterizedDryTonnesPerDay'],.0875*feed_scale)
    near(s['selectedWetTonnesPerDay'],100*share);near(s['outsideSelectionWetTonnesPerDay'],100*(1-share));near(s['otherUnprocessedWetTonnesPerDay'],100*share-wet);near(s['residualTonnesPerDay'],0)
    require(r['destination']['id']=='compost' and all(x['id']!='compost' for x in r['otherUnprocessed']),'Unique owned feed')


def joint_oracle(r, share=1, feed_scale=1):
    scope(r,'BIOLOGICAL')
    oxygen=chemistry(.2)[0]*feed_scale
    s=r['selectedBoundary'];outs=s['outputs']
    near(s['selectedWetTonnesPerDay'],100*share);near(s['outsideSelectionWetTonnesPerDay'],100*(1-share));near(s['externalWaterTonnesPerDay'],.35);near(s['externalConsumedOxygenTonnesPerDay'],oxygen)
    near(outs['adReactorTonnesPerDay'],2.5*feed_scale+.1);near(outs['compostReactionTonnesPerDay'],2.5*feed_scale+.25+oxygen);near(outs['pendingTonnesPerDay'],100*share-5*feed_scale)
    near(s['inputTonnesPerDay'],100*share+.35+oxygen);near(s['outputTonnesPerDay'],s['inputTonnesPerDay']);near(s['massResidualTonnesPerDay'],0);near(sum(outs.values()),s['inputTonnesPerDay'])
    for e in 'CHONSP':near(s['elementInputTonnesPerDay'][e],s['elementOutputTonnesPerDay'][e])
    require(r['ad']['destinationId']=='digester' and r['compost']['destinationId']=='compost' and len(r['otherUnprocessed'])==4 and all(x['id'] not in ('digester','compost') for x in r['otherUnprocessed']),'Two unique consumed destinations')
    near(r['ad']['methaneNm3PerDay'],125*feed_scale/180.156*3*22.414)


def verify(compost_path, joint_path):
    original=tuple(x.read_bytes() for x in FIXTURES);a,r,c,i,ad,p=original;template=shared.read_json(p);adtemplate=shared.read_json(ad)
    compost_input=(*original[:4],p);positives=[];rejections=[];batch=[];numeric=0;cli_checks=0
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1');env.pop('NODE_OPTIONS',None);env.pop('NODE_PATH',None)
    with tempfile.TemporaryDirectory(prefix='oe owned compost ') as td:
        folder=Path(td)
        def paths_for(name, data):
            paths=[]
            for j,raw in enumerate(data):
                path=folder/f'{name}-{j}.json';put(path,raw);paths.append(path)
            return paths
        def check_identity(report,data):
            b=report['basis'];base=[b['archiveSha256'],b['routingPlanSha256'],b['connectedPlanSha256'],b['intakePlanSha256']]
            require(base==list(map(digest,data[:4])),'Exact four upstream input digests')
            if len(data)==5:require(report['compostPlanSha256']==digest(data[4]),'Compost input digest')
            else:require(report['ad']['planSha256']==digest(data[4]) and report['compost']['planSha256']==digest(data[5]),'Joint two process digests')
        def positive(name, data, check):
            paths=paths_for(name,data);expected=(preview_owned_compost if len(data)==5 else preview_owned_biological)(*data);check(expected);check_identity(expected,data)
            batch.append(dict(name=name,files=list(map(str,paths)),expected=expected,check=check,digests=list(map(digest,data))))
            positives.append(name);print('OWNED COMPOST CASE PASS:',name,flush=True);return expected
        example=positive('owned-compost-chon',compost_input,oracle)
        joint=positive('joint-ad-compost',original,joint_oracle)
        zero=deepcopy(template);zero['oxidation'][1]['fraction']=0
        positive('mix-only',(*original[:4],shared.json_bytes(zero)),lambda v:oracle(v,0))
        high=deepcopy(template);high['oxidation'][1]['fraction']=.75
        positive('biodegradable-proxy-limit',(*original[:4],shared.json_bytes(high)),lambda v:oracle(v,.75))
        water=deepcopy(template);water['water']['addedTonnesPerDay']=0
        positive('no-external-water',(*original[:4],shared.json_bytes(water)),lambda v:oracle(v,.2,0))
        cap=deepcopy(template);cap['water']['addedTonnesPerDay']=1
        def raw_capacity(v):
            oracle(v,.2,1);require(v['destination']['capacityStatus']=='WITHIN_DECLARED_DAILY_LIMIT' and v['mix']['totalWetMass']>v['destination']['capacityWetTonnesPerDay'],'Declared capacity applies to raw intake only')
        positive('raw-capacity-not-conditioned-mass',(*original[:4],shared.json_bytes(cap)),raw_capacity)
        daily=shared.read_json(i);daily.update(annualization='DESIGN_DAY_ONLY',repeatAssumption=None);daily['destinations'][1]['capacityWetTonnesPerDay']=None
        di=shared.json_bytes(daily);dp=deepcopy(template);dp['basis']=inspect_owned_compost(a,r,c,di,'compost')['basis']
        def unknown(v):
            oracle(v);require(v['destination']['capacityStatus']=='NOT_DECLARED' and v['destination']['annual'] is None,'Missing capacity remains unknown')
        positive('daily-only-unknown-capacity',(a,r,c,di,shared.json_bytes(dp)),unknown)
        def repack(share):
            doc=material.inspect_archive(a)['document'];doc['physical']['load']['share']=share;doc['transport']['operations']['engineering']['project']['parameters']['daysInYear']['value']=366
            aa=material.pack_project(doc);rp=shared.read_json(r);rp['basis']=inspect_routing(aa)['basis'];rr=shared.json_bytes(rp)
            cp=shared.read_json(c);cp['basis']=inspect_connected(aa,rr)['basis'];cc=shared.json_bytes(cp)
            ip=shared.read_json(i);ip['basis']=inspect_intake(aa,rr,cc)['basis'];ip['repeatAssumption']='Synthetic represented-day repeat; no annual process output.';ii=shared.json_bytes(ip)
            ap=deepcopy(adtemplate);ap['basis']=inspect_owned_ad(aa,rr,cc,ii,'digester')['basis'];pp=deepcopy(template);pp['basis']=inspect_owned_compost(aa,rr,cc,ii,'compost')['basis']
            return aa,rr,cc,ii,shared.json_bytes(ap),shared.json_bytes(pp)
        positive('joint-half-selection-366-days',repack(.5),lambda v:joint_oracle(v,.5,1))
        empty=repack(0)
        positive('zero-feed-explicit-water',(*empty[:4],empty[-1]),lambda v:oracle(v,.2,.25,0,0))
        positive('joint-zero-feed',empty,lambda v:joint_oracle(v,0,0))
        def refuse(name,data):
            paths=paths_for('bad-'+name,data)
            try:(preview_owned_compost if len(data)==5 else preview_owned_biological)(*data)
            except (ValueError,OverflowError,TypeError,KeyError):pass
            else:raise ValueError('Python accepted '+name)
            batch.append(dict(name=name,files=list(map(str,paths)),expected=None,check=None,digests=list(map(digest,data))));rejections.append(name);print('OWNED COMPOST REFUSAL PASS:',name,flush=True)
        edits={
            'non-compost-destination':lambda p:p.update(destinationId='digester'),
            'fabricated-wet-feed':lambda p:p['oxidation'][1].update(wetMass=100),
            'fabricated-chemistry':lambda p:p['oxidation'][1].update(carbonFraction=.4),
            'second-allocation':lambda p:p['oxidation'][1].update(routeFraction=.8),
            'missing-component':lambda p:p['oxidation'].pop(),
            'reordered-component':lambda p:p['oxidation'].reverse(),
            'excess-biodegradable':lambda p:p['oxidation'][1].update(fraction=1),
            'negative-fraction':lambda p:p['oxidation'][1].update(fraction=-.1),
            'boolean-fraction':lambda p:p['oxidation'][1].update(fraction=True),
            'missing-provenance':lambda p:p['oxidation'][1].update(source=None),
            'blank-source':lambda p:p['water']['source'].update(citation=' '),
            'negative-water':lambda p:p['water'].update(addedTonnesPerDay=-1),
            'unowned-amendment':lambda p:p['water'].update(dryAmendmentMass=1),
            'zero-oxygen-fraction':lambda p:p['air'].update(oxygenMassFraction=0),
            'bad-air-factor':lambda p:p['air'].update(airFactor=.5),
            'wrong-model':lambda p:p['basis'].update(compostModelFingerprint='sha256:'+'0'*64),
            'wrong-revision-type':lambda p:p['basis'].update(projectRevision=True),
            'annual-override':lambda p:p.update(annualization='REPEAT_DESIGN_DAY'),
            'fabricated-product':lambda p:p.update(finishedCompostTonnesPerDay=10),
        }
        for name,edit in edits.items():
            bad=deepcopy(template);edit(bad);refuse(name,(*original[:4],shared.json_bytes(bad)))
        refuse('changed-intake-bytes',(a,r,c,i+b'\n',p));refuse('changed-connected-bytes',(a,r,c+b'\n',i,p))
        for name,raw in [('duplicate-key',b'{"schema":"a","schema":"b"}'),('underflow',b'{"x":1e-999}'),('nonfinite',b'{"x":1e999}'),('oversized',b' '*(524288+1))]:refuse(name,(*original[:4],raw))
        wrong=deepcopy(adtemplate);wrong['basis']['intakePlanSha256']='0'*64
        refuse('joint-stale-ad',(*original[:4],shared.json_bytes(wrong),p));refuse('joint-duplicate-process-plan',(*original[:4],p,p))
        # One isolated JS process, with all exact-input replays and no result caching.
        script="""import {readFileSync} from 'node:fs';
import {previewOwnedCompost,previewOwnedBiological} from './tools/facility/owned_compost.mjs';
const rows=JSON.parse(readFileSync(0,'utf8')),out=[];
for(const row of rows){try{const fn=row.files.length===5?previewOwnedCompost:previewOwnedBiological;out.push({name:row.name,accepted:true,report:await fn(...row.files.map(f=>readFileSync(f)))});}catch(error){out.push({name:row.name,accepted:false,message:String(error.message)});}}
console.log(JSON.stringify(out));"""
        q=subprocess.run(['node','--experimental-strip-types','--import','./tools/connect/deny_net.mjs','--input-type=module','-e',script],cwd=ROOT,env=env,input=json.dumps([dict(name=x['name'],files=x['files']) for x in batch]),encoding='utf-8',capture_output=True,timeout=90,check=True)
        actual=json.loads(q.stdout);require(len(actual)==len(batch),'Incomplete batch evidence')
        for row,out in zip(batch,actual):
            require(out['name']==row['name'] and out['accepted']==(row['expected'] is not None),'Unexpected TS disposition: '+row['name'])
            if row['expected'] is not None:
                row['check'](out['report']);check_identity(out['report'],[Path(x).read_bytes() for x in row['files']]);numeric+=compare(row['expected'],out['report'])
        # Exercise actual CLI inspect, single and joint output, refusal and no overwrite.
        cli=paths_for('cli',original)
        for k,cmd in enumerate((NODE,PYTHON)):
            inspected=json.loads(run(cmd+['inspect',*cli[:4],'compost']));require(inspected['status']=='PLAN_REQUIRED' and inspected['planTemplate']['water'] is None and inspected['planTemplate']['air'] is None,'Incomplete inspect template');compare(inspect_owned_compost(*original[:4],'compost'),inspected);cli_checks+=1
            for label,mode,files,expected,check in [('compost','preview',(*cli[:4],cli[-1]),example,oracle),('joint','joint',cli,joint,joint_oracle)]:
                out=folder/f'{label}-{k}.json';run(cmd+[mode,*files,'--out',out]);value=json.loads(out.read_bytes());check(value);check_identity(value,[x.read_bytes() for x in files]);compare(expected,value);cli_checks+=1
                for target in (out,files[0],files[-1]):
                    before=target.read_bytes();run(cmd+[mode,*files,'--out',target],False);require(target.read_bytes()==before,'CLI overwrite');cli_checks+=1
            for name in ('excess-biodegradable','duplicate-key','joint-stale-ad'):
                row=next(x for x in batch if x['name']==name);mode='preview' if len(row['files'])==5 else 'joint';out=folder/f'refused-{name}-{k}.json';run(cmd+[mode,*row['files'],'--out',out],False);require(not out.exists(),'Refused CLI wrote a report');cli_checks+=1
        require(all([digest(Path(f).read_bytes()) for f in row['files']]==row['digests'] for row in batch),'Batch changed source files')
        require(tuple(x.read_bytes() for x in cli)==original,'CLI mutated original files')
    require(tuple(x.read_bytes() for x in FIXTURES)==original,'Fixture mutation')
    a,b=shared.json_bytes(example),shared.json_bytes(joint);put(compost_path,a);put(joint_path,b)
    return dict(validCases=len(positives),validCaseNames=positives,rejections=len(rejections),rejectionNames=rejections,numericFields=numeric,cliChecks=cli_checks,fixtureSha256=dict(zip(NAMES,map(digest,original))),compostExampleSha256=digest(a),jointExampleSha256=digest(b),analyticOracle='PASS',inputPreservation='PASS')


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for name in ('out','example-out','joint-out'):p.add_argument('--'+name,type=Path,required=True)
    args=p.parse_args();paths=[x.resolve() for x in (args.out,args.example_out,args.joint_out)]
    require(len(set(paths))==3 and all(not x.is_relative_to(ROOT) and not x.exists() and x.parent.is_dir() for x in paths),'New evidence paths outside source required')
    commit,tree=clean_source_identity();result=verify(*paths[1:]);require(clean_source_identity()==(commit,tree),'Source changed during verification')
    report=dict(status='PASS',scope='PROJECT_BOUND_OWNED_BIOLOGICAL_PARITY',commit=commit,tree=tree,externalAcceptance='NOT_ESTABLISHED',**result)
    put(paths[0],(json.dumps(report,sort_keys=True,indent=2,allow_nan=False)+'\n').encode());print(json.dumps(report))

if __name__=='__main__':main()
