"""Cross-language CLI records and independently evaluated mass/energy checks."""
import argparse
import copy
import hashlib
import json
import math
import os
from pathlib import Path
import subprocess
import sys
from source_identity import ROOT, verify

E=('C','H','O','N','S','Cl','ash')
M=dict(CO=28.01,H2=2.016,CO2=44.01,CH4=16.042,N2=28.02,H2O=18.016,H2S=34.076,NH3=17.034,HCl=36.458,O2=32)


def require(ok,label):
    if not ok:raise ValueError(label)


def close(a,b,label):
    require(type(a) in (float,int) and type(b) in (float,int) and math.isfinite(a) and math.isfinite(b) and abs(a-b)<=1e-7+1e-10*max(abs(a),abs(b)),f'{label}: {a!r} != {b!r}')


def compare(a,b,path=''):
    if type(a) in (int,float):close(a,b,path);return 1
    if type(a) is dict:
        require(type(b) is dict and set(a)==set(b),path+' fields');return sum(compare(a[k],b[k],path+'/'+k) for k in a)
    if type(a) is list:
        require(type(b) is list and len(a)==len(b),path+' length');return sum(compare(x,y,path+'/'+str(i)) for i,(x,y) in enumerate(zip(a,b)))
    require(type(a) is type(b) and a==b,path+' value');return 0


def encode(value):return json.dumps(value,ensure_ascii=True,allow_nan=False,separators=(',',':')).encode('utf-8')


def cases():
    vectors=json.loads((ROOT/'docs/models/thermal-reference-vectors.json').read_text(encoding='utf-8'))['vectors']
    valid=copy.deepcopy(vectors)
    for v in vectors:
        for ix,q,c,a in ((0,0,1,1),(1,.125,5,.25),(2,10000,10,.65),(3,1e9,1e9,1)):
            i=copy.deepcopy(v['input']);i['feed']['requestedWetKgPerDay']=q;i['operation']['capacityWetKgPerHour']=c;i['operation']['availabilityFraction']=a
            valid.append(dict(id=v['id']+'-scale-'+str(ix),operation=v['operation'],input=i,expected={}))
    invalid=[]
    changes=[(0,'feed.requestedWetKgPerDay',-1),(0,'feed.requestedWetKgPerDay',True),(0,'feed.moistureFraction',1.1),(0,'feed.dry.C',.6),(0,'yieldSource.citation',''),(0,'operation.scheduledHoursPerDay',25),(0,'operation.availabilityFraction','1'),(0,'products.char.elementsKgPerKgWetFeed.Cl',0),(0,'products.char.elementsKgPerKgWetFeed.ash',.1),(0,'products.char.chemicalEnergyMjPerKgWetFeed',100),(0,'agent',{}),(3,'agent.steamKgPerKgWetFeed',0),(3,'agent.oxygenKgPerKgWetFeed',32/12.01),(3,'agent.oxygenKgPerKgWetFeed',4),(3,'products.rawGas.speciesKgPerKgWetFeed.C2H6',1),(3,'products.rawGas.speciesKgPerKgWetFeed.CO',.1),(3,'products.solidResidue.elementsKgPerKgWetFeed.Cl',1e-12),(3,'agent.source.citation','\n'),(3,'products.rawGas.chemicalEnergyMjPerKgWetFeed',300),(3,'agent.oxygenKgPerKgWetFeed','0')]
    for j,(idx,path,value) in enumerate(changes):
        v=vectors[idx];x=copy.deepcopy(v['input']);d=x;parts=path.split('.')
        for key in parts[:-1]:d=d[key]
        d[parts[-1]]=value
        invalid.append((f'invalid-{j:02d}',v['operation'],x))
    return vectors,valid,invalid


def independent_checks(result,i):
    t=result['throughput'];m=result['mass'];e=result['energy'];q=min(i['feed']['requestedWetKgPerDay'],i['operation']['capacityWetKgPerHour']*i['operation']['scheduledHoursPerDay']*i['operation']['availabilityFraction']);w=i['feed']['moistureFraction'];d=i['feed']['dry'];a=i.get('agent');count=0
    def eq(x,y,label):
        nonlocal count
        close(x,y,label);count+=1
    agent=0 if a is None else sum(a[k] for k in ('oxygenKgPerKgWetFeed','nitrogenKgPerKgWetFeed','steamKgPerKgWetFeed'))
    eq(q,t['processedWetKgPerDay'],'processed');eq(i['feed']['requestedWetKgPerDay'],q+t['bypassWetKgPerDay'],'bypass');eq(q*(1-w),t['dryFeedKgPerDay'],'dry feed');eq(q*w,t['feedWaterKgPerDay'],'feed water');eq(q*agent,t['agentKgPerDay'],'agent mass');eq(q*(1+agent),m['inputKgPerDay'],'input mass');eq(m['inputKgPerDay'],sum(z['massKgPerDay'] for z in result['products'].values()),'outlet mass')
    for k in E:
        water=(w+(a['steamKgPerKgWetFeed'] if a else 0));added=(water*2.016/18.016 if k=='H' else water*16/18.016+(a['oxygenKgPerKgWetFeed'] if a else 0) if k=='O' else a['nitrogenKgPerKgWetFeed'] if k=='N' and a else 0)
        expected=q*(d[k]*(1-w)+added)
        eq(expected,m['inputElementsKgPerDay'][k],k+' input');eq(expected,sum(z['elementsKgPerDay'][k] for z in result['products'].values()),k+' output')
    eq(q*(1-w)*i['feed']['dryLhvMjPerKg']/3.6,e['feedChemicalKwhPerDay'],'feed energy');eq(q*i['operation']['deliveredHeatMjPerKgWetFeed']/3.6,e['deliveredHeatKwhPerDay'],'heat');eq(q*i['operation']['auxElectricKwhPerKgWetFeed'],e['importedElectricKwhPerDay'],'electricity');eq(q*sum(z['chemicalEnergyMjPerKgWetFeed'] for z in i['products'].values())/3.6,e['productChemicalKwhPerDay'],'declared energy');eq(e['feedChemicalKwhPerDay']+e['deliveredHeatKwhPerDay'],e['productChemicalKwhPerDay']+e['unallocatedLhvLedgerKwhPerDay'],'ledger energy')
    if a:
        g=result['gasification'];sp=i['products']['rawGas']['speciesKgPerKgWetFeed'];dry=sum(sp[k]/M[k] for k in M if k!='H2O');eq(q*dry,g['dryGasKmolPerDay'],'dry gas amount')
        for k in M:eq(q*sp[k],g['rawGasSpeciesKgPerDay'][k],k+' gas mass')
        if q:
            eq(1,sum(g['dryGasMoleFractions'].values()),'gas mole closure');eq((sp['CO']/28.01+sp['H2']/2.016)/dry,g['coPlusH2DryMoleFraction'],'CO + H2')
            for k in M:
                if k!='H2O':eq(sp[k]/M[k]/dry,g['dryGasMoleFractions'][k],k+' dry mole fraction')
        else:require(g['dryGasMoleFractions'] is None and g['oxygenEquivalenceRatio'] is None,'idle gas ratios')
    return count


def verify_all(out):
    fingerprint=verify();vectors,valid,invalid=cases();numeric=0;checks=0;cli=0;receipts=[];rejects=[]
    commands={'typescript':['node',str(ROOT/'tools/thermal/thermal_cli.mjs')],'python':[sys.executable,'-B',str(ROOT/'tools/thermal/thermal_cli.py')]}
    env=os.environ.copy();env.update(PYTHONDONTWRITEBYTECODE='1',PYTHONUTF8='1',PYTHONIOENCODING='utf-8',NO_COLOR='1',FORCE_COLOR='0')
    def call(lang,args,body,accepted=True):
        nonlocal cli
        p=subprocess.run(commands[lang]+args,input=body,cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=env,timeout=30);cli+=1
        if not accepted:
            require(p.returncode==2 and not p.stdout,lang+' expected controlled rejection: '+p.stderr.decode('utf-8','replace'));return None
        require(p.returncode==0,lang+' '+str(args)+': '+p.stderr.decode('utf-8','replace'));return json.loads(p.stdout)
    sys.path.insert(0,str(ROOT/'packages/python/src'))
    from openenviro.thermal_record import make_thermal_record, replay_thermal_record, parse_thermal_json
    from openenviro.errors import ValidationError
    # One source batch avoids hundreds of process startups; CLI tests below are
    # separate real process checks, not counted as batch cases.
    def batch(body):
        driver="""import {readFileSync} from 'node:fs';
import {makeThermalRecord,replayThermalRecord,parseThermalJson} from './packages/core/src/thermalRecord.ts';
const x=JSON.parse(readFileSync(0,'utf8'));
const out=x.map(v=>{try{const result=v.action==='make'?makeThermalRecord(v.operation,v.input):v.action==='replay'?replayThermalRecord(v.text):parseThermalJson(v.text);return {ok:true,result};}catch(error){if(!(error instanceof RangeError))throw error;return {ok:false};}});
console.log(JSON.stringify(out));"""
        p=subprocess.run(['node','--input-type=module','-e',driver],input=encode(body),cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=env,timeout=45)
        require(p.returncode==0,'TypeScript batch: '+p.stderr.decode('utf-8','replace'));return json.loads(p.stdout)
    rows=batch([dict(action='make',operation=v['operation'],input=v['input']) for v in valid]+[dict(action='make',operation=op,input=i) for _,op,i in invalid]);require(len(rows)==len(valid)+len(invalid),'batch count')
    py_records=[];ts_records=[]
    for v,row in zip(valid,rows):
        require(row['ok'] is True,v['id']+' TypeScript acceptance');ts=row['result'];py=make_thermal_record(v['operation'],v['input']);py_records.append(py);ts_records.append(ts)
        numeric+=compare(ts,py,v['id']);require(ts['modelFingerprint']==py['modelFingerprint']==fingerprint,'fingerprint')
        for record in (ts,py):
            checks+=independent_checks(record['result'],v['input'])
            for path,b in v['expected'].items():
                a=record['result']
                for k in path.split('.'):a=a[k]
                compare(a,b,path)
        receipts.append(dict(id=v['id'],operation=v['operation'],typescriptSha256=hashlib.sha256(encode(ts)).hexdigest(),pythonSha256=hashlib.sha256(encode(py)).hexdigest()))
    for (id,op,i),row in zip(invalid,rows[len(valid):]):
        require(row['ok'] is False,id+' TS rejection');rejected=False
        try:make_thermal_record(op,i)
        except ValidationError:rejected=True
        require(rejected,id+' Python rejection');rejects.append(id)
    replayed=batch([dict(action='replay',text=encode(r).decode()) for r in py_records]);require(len(replayed)==len(valid),'replay batch count')
    for t,p,row in zip(ts_records,py_records,replayed):
        require(row['ok'] is True,'TS replay');a=row['result'];b=replay_thermal_record(encode(t).decode())
        for receipt,record in ((a,p),(b,t)):
            require(receipt['status']=='REPLAY_VERIFIED' and receipt['authenticity']=='NOT_ESTABLISHED','replay status');numeric+=compare(receipt['record'],record,'replayed')
    # Real single-record CLI processes for both technology families, both directions.
    for ix in (0,3):
        v=valid[ix];raw=encode(v['input']);ts=call('typescript',['make',v['operation']],raw);py=call('python',['make',v['operation']],raw)
        compare(ts,ts_records[ix]);compare(py,py_records[ix])
        for lang,record in (('typescript',py),('python',ts)):
            receipt=call(lang,['replay'],encode(record));require(receipt['status']=='REPLAY_VERIFIED','CLI replay');compare(receipt['record'],record)
    # Bounded text and forged-result checks are independently rejected in each language.
    bad_json=[b'{"x":1,"x":2}',b'{"x":1e999}',b'['*42+b'0'+b']'*42,b' '*524289]
    js_bad=batch([dict(action='parse',text=r.decode()) for r in bad_json]);require(all(r['ok'] is False for r in js_bad),'strict JS parser')
    for raw in bad_json:
        rejected=False
        try:parse_thermal_json(raw.decode())
        except ValidationError:rejected=True
        require(rejected,'strict Python parser')
    for lang in commands:
        call(lang,['make','pyrolysis'],b'\xff',False);call(lang,['make','pyrolysis'],bad_json[0],False);call(lang,['make','gasification'],encode(invalid[11][2]),False)
        r=copy.deepcopy(py_records[0]);r['result']['mass']['inputKgPerDay']+=1;call(lang,['replay'],encode(r),False)
    report=dict(status='PASS',scope='DECLARED_YIELD_SCREENING',fingerprint=fingerprint,referenceCases=len(vectors),validCases=len(valid),matchingRejections=len(invalid),strictJsonRejections=2*len(bad_json)+2,tamperedReplayRejections=2,twoWayReplayCases=len(valid),numericFields=numeric,independentBalanceChecks=checks,cliChecks=cli,networkRequired=False,externalAcceptance='NOT_ESTABLISHED',cases=receipts,rejectionIds=rejects)
    out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(report,indent=2,allow_nan=False)+'\n',encoding='utf-8');print('THERMAL GATE PASS:',json.dumps({k:v for k,v in report.items() if k not in ('cases','rejectionIds')}),flush=True)
    return report


if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--out',type=Path,required=True);verify_all(p.parse_args().out)
