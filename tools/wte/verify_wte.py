#!/usr/bin/env python3
"""Offline cross-language WtE validation and independent conservation audit."""
from pathlib import Path
import argparse, json, math, os, subprocess, sys, tempfile
sys.dont_write_bytecode=True
from source_identity import fingerprint
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'packages/python/src'))
from openenviro.wte_record import make_wte_record,replay_wte_record
from openenviro.wte_identity import WTE_SOURCE_FINGERPRINT
from openenviro.waste_to_energy import calculate_waste_to_energy

def need(value,message):
    if not value: raise RuntimeError(message)

def close(a,b,label):
    need(type(a) in (int,float) and type(b) in (int,float) and math.isfinite(a) and math.isfinite(b) and abs(a-b)<=1e-7+1e-10*max(abs(a),abs(b)),f'{label}: {a} != {b}')

def compare(a,b,path=''):
    if type(a) in (int,float): close(a,b,path);return 1
    if type(a) is dict:
        need(type(b) is dict and a.keys()==b.keys(),path+' fields');return sum(compare(a[k],b[k],path+'/'+k) for k in a)
    if type(a) is list:
        need(type(b) is list and len(a)==len(b),path+' list');return sum(compare(x,y,path+'/'+str(i)) for i,(x,y) in enumerate(zip(a,b)))
    need(type(a) is type(b) and a==b,path+' value');return 0

def conservation(i,r):
    t,e,c,g=(r[k] for k in ('throughput','energy','combustion','cleaning')); raw=c['rawGas']; stack=g['stackGas']; rows=r['feeds'];all_rows=rows+([r['auxiliaryFuel']] if r['auxiliaryFuel'] else [])
    feed=i['feeds']+([i['auxiliaryFuel']] if i['auxiliaryFuel'] else [])
    dry=[x['processedWetKgPerDay']*(1-y['moistureFraction']) for x,y in zip(all_rows,feed)]
    elem=lambda key:sum(d*y['dry'][key] for d,y in zip(dry,feed))
    carbon=elem('C');fossil=sum(d*y['dry']['C']*y['fossilCarbonFraction'] for d,y in zip(dry,feed)); H=elem('H'); O=elem('O'); Cl=elem('Cl');S=elem('S'); N=elem('N'); ash=elem('ash')
    # Independent elemental equations, not the returned error fields.
    hcl_removed=(raw['hclKgPerDay']-stack['hclKgPerDay'])/36.458
    so2_removed=(raw['so2KgPerDay']-stack['so2KgPerDay'])/64.06
    water=sum(x['processedWetKgPerDay']*y['moistureFraction'] for x,y in zip(all_rows,feed))
    oxygen_air=c['theoreticalOxygenKgPerDay']*i['excessAirRatio']
    n_air=c['dryAirKgPerDay']-oxygen_air
    checks=[
      (t['processedWetKgPerDay'],min(sum(x['wetKgPerDay'] for x in i['feeds']),i['capacityKgPerHour']*i['scheduledHoursPerDay']*i['availabilityFraction']),'capacity'),
      (t['requestedWetKgPerDay'],t['processedWetKgPerDay']+t['unprocessedWetKgPerDay'],'feed partition'),
      (carbon,raw['co2KgPerDay']*12.01/44.01,'C mass'),
      (fossil,c['fossilCo2KgPerDay']*12.01/44.01,'fossil C'),
      (carbon-fossil,c['biogenicCo2KgPerDay']*12.01/44.01,'biogenic C'),
      (H,(raw['waterVaporKgPerDay']-water)*2.016/18.016+raw['hclKgPerDay']*1.008/36.458,'H mass'),
      (O+oxygen_air,raw['co2KgPerDay']*32/44.01+(raw['waterVaporKgPerDay']-water)*16/18.016+raw['so2KgPerDay']*32/64.06+raw['oxygenKgPerDay'],'O mass'),
      (N+n_air,raw['nitrogenKgPerDay'],'N mass'),
      (Cl,raw['hclKgPerDay']*35.45/36.458,'Cl mass'),
      (S,raw['so2KgPerDay']*32.06/64.06,'S mass'),
      (ash,g['bottomAshKgPerDay']+g['flyAshKgPerDay'],'ash partition'),
      (g['flyAshKgPerDay'],g['capturedFlyAshKgPerDay']+g['stackDustKgPerDay'],'fly ash partition'),
      (hcl_removed,g['calciumChlorideKgPerDay']*2/110.978,'chloride atoms'),
      (so2_removed,g['calciumSulfiteKgPerDay']/120.138,'sulfite atoms'),
      (g['reactionWaterKgPerDay'],(hcl_removed+so2_removed)*18.016,'cleaning water'),
      (i['calciumHydroxideKgPerDay'],g['calciumHydroxideUsedKgPerDay']+g['calciumHydroxideUnusedKgPerDay'],'reagent partition'),
      (t['requestedWetKgPerDay']+t['auxiliaryFuelWetKgPerDay']+c['dryAirKgPerDay']+i['calciumHydroxideKgPerDay'],t['unprocessedWetKgPerDay']+g['bottomAshKgPerDay']+g['dryCleaningResidueKgPerDay']+g['stackGasKgPerDay']+g['stackDustKgPerDay'],'plant mass'),
      (max(0,e['signedChemicalKwhPerDay']),e['grossElectricKwhPerDay']+e['usefulHeatKwhPerDay']+e['unrecoveredOrUnusedKwhPerDay'],'heat accounting'),
      (e['netElectricKwhPerDay'],e['grossElectricKwhPerDay']-i['auxElectricKwhPerDay'],'net power'),
      (e['signedChemicalKwhPerDay'],e['wasteKwhPerDay']+e['auxFuelKwhPerDay'],'energy source partition')]
    for a,b,label in checks:close(a,b,label)
    return len(checks)

def run(cmd,data=None,expected=0):
    env=os.environ.copy();env['PYTHONPATH']=str(ROOT/'packages/python/src');env['PYTHONUTF8']='1';env['PYTHONDONTWRITEBYTECODE']='1'
    p=subprocess.run([str(x) for x in cmd],cwd=ROOT,env=env,input=data,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=120)
    need(p.returncode==expected,f'{cmd}: {p.returncode} {p.stderr[-2000:].decode("utf-8","replace")}')
    return json.loads(p.stdout) if expected==0 else json.loads(p.stderr.decode('utf-8','replace').splitlines()[-1])

def main():
    p=argparse.ArgumentParser();p.add_argument('--out',type=Path,required=True);a=p.parse_args()
    need(fingerprint()==WTE_SOURCE_FINGERPRINT,'source fingerprint drift')
    # Local Node 22 needs a flag; native acceptance requires Node 24.
    version=subprocess.check_output(['node','-p','process.versions.node'],text=True).strip()
    node=['node']+(['--experimental-strip-types'] if int(version.split('.')[0])<24 else []);vector_script=ROOT/'tools/wte/wte_vectors.mjs'
    data=run([*node,vector_script,'generate']);numeric=0;checks=0;records=[]
    for v in data['valid']:
        rec=make_wte_record(v['input']);numeric+=compare(rec,v['record'],v['id']);checks+=conservation(v['input'],rec['result']);checks+=conservation(v['input'],v['record']['result']);need(replay_wte_record(v['record'])['status']=='REPLAY_VERIFIED',v['id']);records.append(rec)
    back=run([*node,vector_script,'replay'],json.dumps(records,allow_nan=False).encode());need(back==['REPLAY_VERIFIED']*len(records),'TS replay failure')
    for v in data['invalid']:
        need(v['rejected'],'TS accepted '+v['id'])
        try:calculate_waste_to_energy(v['input'])
        except ValueError:pass
        else:raise RuntimeError('Python accepted '+v['id'])
    refs=json.loads((ROOT/'docs/models/wte-reference-vectors.json').read_text(encoding='utf-8'))['vectors'];
    for v in refs:
        r=calculate_waste_to_energy(v['input'])
        for k,e in v['expected'].items():
            actual=r
            for part in k.split('.'):actual=actual[int(part)] if isinstance(actual,list) else actual[part]
            compare(actual,e,k)
    cli=0
    commands=[[*node,ROOT/'tools/wte/wte_cli.mjs'],[sys.executable,ROOT/'tools/wte/wte_cli.py']]
    for v in refs:
        for idx,cmd in enumerate(commands):
            record=run([*cmd,'calculate'],json.dumps(v['input']).encode());compare(record,make_wte_record(v['input']));cli+=1
            result=run([*commands[1-idx],'replay'],json.dumps(record).encode());need(result['status']=='REPLAY_VERIFIED' and result['authenticity']=='NOT_ESTABLISHED','CLI replay');cli+=1
    for cmd in commands:
        for invalid in [b'{"x":1,"x":2}',b'1e999',b'\xff',b' '*524289,b'{}',b'[1,]',b'['*41+b'0'+b']'*41]:
            need(run([*cmd,'calculate'],invalid,2)['status']=='INVALID','CLI accepted invalid bytes');cli+=1
        tampered=make_wte_record(refs[0]['input']);tampered['result']['energy']['grossElectricKwhPerDay']+=10
        need(run([*cmd,'replay'],json.dumps(tampered).encode(),2)['status']=='INVALID','CLI forged result');cli+=1
    report=dict(status='PASS',scope='CONCEPTUAL_COMPLETE_OXIDATION',fingerprint=WTE_SOURCE_FINGERPRINT,referenceCases=len(refs),validCases=len(records),matchingRejections=len(data['invalid']),numericFields=numeric,independentConservationChecks=checks,twoWayReplayCases=len(records),cliChecks=cli,networkAccess=False,numericTolerance={'absolute':1e-7,'relative':1e-10},externalAcceptance='NOT_ESTABLISHED')
    a.out.parent.mkdir(parents=True,exist_ok=True);a.out.write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8');print('WTE GATE PASS:',json.dumps(report))
if __name__=='__main__':main()
