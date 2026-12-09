#!/usr/bin/env python3
"""Actual independent AD TS/Python checks, CLI checks and two-way replay."""
from __future__ import annotations
import argparse, copy, hashlib, json, math, os, random, re, subprocess, sys
from pathlib import Path


def require(test, message):
    if not test:raise RuntimeError(message)


def canonical(data):return json.dumps(data,ensure_ascii=True,allow_nan=False,separators=(',',':'))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,required=True);parser.add_argument('--out',type=Path,required=True)
    args=parser.parse_args();root=args.root.resolve(strict=True);out=args.out.resolve()
    require(not out.is_relative_to(root),'Evidence directory must be outside source root')
    out.mkdir(parents=True,exist_ok=False)
    sys.path.insert(0,str(root/'packages/python/src'))
    from openenviro.ad_record import make_ad_record,replay_ad_record,compare_ad_values
    from openenviro.ad_identity import AD_SOURCE_MAP,AD_SOURCE_FINGERPRINT
    from openenviro.errors import ValidationError
    pins={name:hashlib.sha256((root/name).read_bytes().replace(b'\r\n',b'\n')).hexdigest() for name in AD_SOURCE_MAP}
    require(pins==AD_SOURCE_MAP,'AD source identity changed')
    require(AD_SOURCE_FINGERPRINT=='sha256:'+hashlib.sha256(json.dumps(dict(sorted(pins.items())),separators=(',',':')).encode()).hexdigest(),'AD fingerprint changed')
    refs=json.loads((root/'docs/models/ad-reference-vectors.json').read_text(encoding='utf-8'))['vectors'];a=refs[0]['input'];b=refs[1]['input'];link=refs[2]['input']
    cases=[]
    def add(id,op,inp,valid=True):cases.append({'id':id,'operation':op,'input':copy.deepcopy(inp),'valid':valid})
    for v in refs:add(v['id'],v['operation'],v['input'])
    rng=random.Random(314159265)
    for i in range(96):
        x=copy.deepcopy(a);x['feeds']=[]
        for j in range(1+i%5):
            f=copy.deepcopy((a,b)[(i+j)%2]['feeds'][0]);f['id']=f'feed {j}';f['wetKgPerDay']=rng.uniform(0,500000);f['totalSolidsFraction']=rng.uniform(.01,.4);f['volatileFractionOfSolids']=rng.uniform(0,1);f['degradableFractionOfVs']=rng.uniform(0,1);f['conversionFraction']=rng.uniform(0,1);x['feeds'].append(f)
        x.update(addedWaterKgPerDay=rng.uniform(0,100000),slurryDensityKgPerM3=rng.uniform(900,1300),minHrtDays=rng.uniform(10,120),maxOlrKgVsPerM3Day=rng.uniform(.5,8),workingVolumeFraction=rng.uniform(.5,1),gasCaptureFraction=rng.random(),chpFractionOfCaptured=rng.uniform(0,.8),flareFractionOfCaptured=rng.uniform(0,.2),chpElectricEfficiency=rng.uniform(.1,.45),chpHeatEfficiency=rng.uniform(.1,.45),cakeSolidsFraction=rng.random(),cakeWaterFraction=rng.random(),cakeSolutesFraction=rng.random(),ammoniaRetainedFraction=rng.random(),sulfideRetainedFraction=rng.random())
        if i%2:x.update(regime='THERMOPHILIC',reactorTempC=55)
        add(f'varied-{i:03}','calculate',x)
    for i in range(20):
        x=copy.deepcopy(link);x['declarations'][0]['routeFraction']=i/19;x['process']['stages'][0]['products'][0]['allocations'][0]['fraction']=rng.uniform(0,.95);x['process']['stages'][0]['capacityTonnesPerHour']=rng.uniform(0,10);add(f'link-{i:02}','mrf-link',x)
    for name,value in [('wetKgPerDay',0),('conversionFraction',0),('conversionFraction',1),('degradableFractionOfVs',0),('volatileFractionOfSolids',0)]:
        x=copy.deepcopy(a);x['feeds'][0][name]=value;add(f'edge-{name}-{value}','calculate',x)
    for key,val in [('addedWaterKgPerDay',-1),('minHrtDays',0),('minHrtDays',None),('maxOlrKgVsPerM3Day',0),('slurryDensityKgPerM3',0),('workingVolumeFraction',0),('workingVolumeFraction',1.1),('regime','UNKNOWN'),('reactorTempC',60),('gasCaptureFraction',True),('gasCaptureFraction','0.9'),('gasCaptureFraction',2),('chpFractionOfCaptured',.99),('chpHeatEfficiency',.99),('chpDestructionFraction',-.1),('flareDestructionFraction',2),('auxElectricKwhPerDay',-1),('heatLossKwhPerDay',-1),('cakeWaterFraction',1.1),('ammoniaRetainedFraction',-1),('source',{'kind':'MEASURED','citation':''}),('extra',0),('feeds',[])]:
        x=copy.deepcopy(a);x[key]=val;add('bad-'+key+'-'+str(val),'calculate',x,False)
    for key,val in [('wetKgPerDay',-1),('wetKgPerDay',1e-100),('wetKgPerDay',1e12),('totalSolidsFraction',1.1),('volatileFractionOfSolids',-.1),('conversionFraction',1.1),('degradableFractionOfVs',2),('id',''),('substrate',{'C':0,'H':0,'O':1,'N':0,'S':0}),('substrate',{'C':.01,'H':.99,'O':0,'N':0,'S':0}),('substrate',{'C':.4,'H':.1,'O':.4,'N':0,'S':0})]:
        x=copy.deepcopy(a);x['feeds'][0][key]=val;add('bad-feed-'+key+'-'+str(val),'calculate',x,False)
    x=copy.deepcopy(a);x['feeds'].append(copy.deepcopy(x['feeds'][0]));add('duplicate-id','calculate',x,False)
    x=copy.deepcopy(a);del x['minHrtDays'];add('missing','calculate',x,False)
    for key,val in [('id','wrong'),('routeFraction',-.1),('routeFraction',1.01),('volatileFractionOfSolids',None),('substrate',{'C':.55,'H':.08,'O':.37,'N':0,'S':0})]:
        x=copy.deepcopy(link);x['declarations'][0][key]=val;add('bad-link-'+key,'mrf-link',x,False)
    x=copy.deepcopy(link);x['streamKey']='unknown';add('unknown-stream','mrf-link',x,False)
    x=copy.deepcopy(link);x['process']['components'][0]['biodegradableDryMass']=0;x['process']['components'][0]['remainingDryMass']=x['process']['components'][0]['dryMass'];add('biodegradable-inventory','mrf-link',x,False)
    for index,c in enumerate(cases):c['id']=f"{index:03}-"+c['id']
    require(len({c['id'] for c in cases})==len(cases),'Duplicate case ID')
    env=os.environ.copy();env.update(PYTHONPATH=str(root/'packages/python/src'),PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1');env.pop('NODE_OPTIONS',None)
    version=subprocess.check_output(['node','-p','process.versions.node'],text=True).strip();node=['node']+(['--experimental-strip-types'] if int(version.split('.')[0])<24 else [])
    def run(argv,data,expected=0,log=None):
        p=subprocess.run(argv,input=data,cwd=root,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=180)
        if log:(out/log).write_bytes(p.stdout+b'\n--- STDERR ---\n'+p.stderr)
        require(p.returncode==expected,f'{argv[-1]} returned {p.returncode}: {p.stderr[-2000:]}')
        return p.stdout
    def batch(cases,name):return json.loads(run([*node,str(root/'tools/ad/ad_vectors.mjs')],canonical(cases).encode(),log=name))
    js=batch(cases,'typescript-vectors.log');require(len(js)==len(cases),'Missing TS cases')
    scalars=0;valid=0;invalid=0;cross=[];py_records=[];independent_checks=0
    def count_num(value):
        if type(value) in (int,float):return 1
        if type(value) is dict:return sum(count_num(v) for v in value.values())
        if type(value) is list:return sum(count_num(v) for v in value)
        return 0
    for c,j in zip(cases,js):
        require(c['id']==j['id'],'Case order drift')
        try:py=make_ad_record(c['operation'],c['input'])
        except (ValidationError,ValueError):py=None
        require((py is not None)==c['valid'] and (j['status']=='PASS')==c['valid'],'Acceptance mismatch '+c['id'])
        if not c['valid']:invalid+=1;continue
        valid+=1;compare_ad_values(j['value'],py);scalars+=count_num(py['result']);replay_ad_record(j['value']);cross.append({'id':c['id'],'action':'replay','input':py});py_records.append(py)
        r=py['result'] if c['operation']=='calculate' else py['result']['result'];t=r['feedTotals'];g=r['gas'];d=r['digestate'];m=r['methaneManagement'];e=r['energy'];v=r['reactor']
        vals=[(t['slurryKgPerDay'],d['wetKgPerDay']+g['methaneKgPerDay']+g['carbonDioxideKgPerDay']+d['separateAmmoniaEquivalentKgPerDay']+d['separateSulfideEquivalentKgPerDay']), (t['freeWaterKgPerDay']-g['reactionWaterKgPerDay'],d['freeWaterKgPerDay']), (d['wetKgPerDay'],d['cake']['wetKgPerDay']+d['liquid']['wetKgPerDay']),(g['methaneNm3PerDay'],m['emittedNm3PerDay']+m['chpOxidizedNm3PerDay']+m['flareOxidizedNm3PerDay']+m['otherCapturedNm3PerDay']), (e['chpFuelKwhPerDay'],e['grossElectricKwhPerDay']+e['grossHeatKwhPerDay']+e['unrecoveredChpKwhPerDay']), (v['workingVolumeM3'],max(v['hrtVolumeM3'],v['olrVolumeM3']))]
        for left,right in vals:require(math.isclose(left,right,rel_tol=1e-8,abs_tol=1e-7),'Independent conservation '+c['id']);independent_checks+=1
    replay=batch(cross,'typescript-replay.log');require(len(replay)==valid,'Missing cross replay')
    for c,j,py in zip(cross,replay,py_records):require(c['id']==j['id'] and j['status']=='PASS' and j['value']['status']=='REPLAY_VERIFIED','Python->TS replay failed');compare_ad_values(j['value']['record'],py)
    # Actual independent CLI processes, not function-only mocks.
    cli_checks=0
    for v in refs:
        raw=canonical(v['input']).encode();np=[*node,str(root/'tools/ad/ad_cli.mjs')];pp=[sys.executable,'-B',str(root/'tools/ad/ad_cli.py')]
        nr=run([*np,v['operation']],raw);pr=run([*pp,v['operation']],raw);compare_ad_values(json.loads(nr),json.loads(pr));cli_checks+=2
        for command,record in [(np,pr),(pp,nr)]:require(json.loads(run([*command,'replay'],record))['status']=='REPLAY_VERIFIED','CLI replay');cli_checks+=1
    for raw in [b'{}',b'{"x":1,"x":2}',b'\xff',b' '*524289]:
        for command in ([*node,str(root/'tools/ad/ad_cli.mjs')],[sys.executable,'-B',str(root/'tools/ad/ad_cli.py')]):require(run([*command,'calculate'],raw,expected=2)==b'','Invalid CLI produced results');cli_checks+=1
    report={'status':'PASS','scope':'AD_STANDALONE_CORE_MRF_LINK_CROSS_LANGUAGE_REPLAY','sourceFingerprint':AD_SOURCE_FINGERPRINT,'sourcePins':pins,'node':version,'python':sys.version.split()[0],'validCases':valid,'matchingRejections':invalid,'numericFields':scalars,'twoWayReplayCases':valid,'independentConservationChecks':independent_checks,'cliChecks':cli_checks,'referenceCases':len(refs),'nativeFullProductAcceptance':'NOT_TESTED_BY_THIS_TOOL','externalScientificValidation':'NOT_PERFORMED'}
    (out/'report.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8');print(json.dumps(report,ensure_ascii=False),flush=True)

if __name__=='__main__':main()
