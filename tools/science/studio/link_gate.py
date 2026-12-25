"""Release gate for a municipal decision. No network services or real project files."""
from base64 import b64encode
from copy import deepcopy
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
HERE=Path(__file__).resolve().parent
sys.path[:0]=[str(HERE.parent/'study'),str(HERE.parent/'profile')]
from bounds import ROOT, encode, need
from proposal_gate import read, sha
from city_format import read_history
from city_desk import CityDesk, pack, snapshot, unpack
sys.path.insert(0,str(ROOT/'packages/python/src'))
from openenviro.facility_network import validate_facility_network

KINDS='project engineering operations transport material water mrf ad wte'.split()
TASKS=('blank-city-calendar pointer-connect preview-cancel-confirm keyboard-overflow-preserves-approved '
       'cycle-withheld changed-offer-revokes-consent three-locales-approval undo-redo export-decision reopen-local-copy').split()
REFUSALS=('version forged revision process calendar fractional overCalendar zeroDays unit missing negative exponent '
          'duplicate port unknown extra precision missingSource wrongNode duplicateName excess mode returnOnly noMass '
          'wrongYear target extraResult invalidPrice').split()
SHOTS=['limit.png','review-390.png','review-1280.png']
FILES=['municipal.oecity','decision.txt','reopened.oecity']
CHECKS=['legacy-project-copies','city-history-1-5','cold-restart','invalid-file-atomic',
        'changed-input-stale','rejected-stale-ticket','undo-recomputed','source-unchanged']

def parity(contract):
    need([a['kind'] for a in contract['archive']]==KINDS and
         [a['version'] for a in contract['archive']]==list(range(1,10)), 'Project versions')
    need(contract['negative']==REFUSALS and contract['cycle']==dict(
        revision=12,edges=['A-R','R-A'],convergence='UNSUPPORTED'),'Contract cases')
    need([p['days'] for p in contract['paired']]==['1','7','250','300','365','366'],'Calendar vectors')
    for case in [contract,*contract['paired']]:
        days=int(case.get('days',300))
        ledger=validate_facility_network(case['network'])
        need(ledger==case['ledger'],'Daily TS/Python parity')
        received={n['id']:n['receivedKgPerDay']*days/1000 for n in ledger['nodes']}
        for k,tonnes in {'A':days,'B':250,'R':days+200,'end':days+200,'other':50}.items():
            need(abs(received[k]-tonnes)<1e-8,'Independent annual projection')
        need(abs(ledger['terminalKgPerDay']*days/1000-days-250)<1e-8,'No lost mass')

def call(d,op,**values):
    return d.request(dict(op=op,**values),None)

def approve(d,item):
    return call(d,'commit',ticket=item['ticket'],confirm=True)['view']

def reopen(d,raw):
    return approve(d,call(d,'restore-copy',data=b64encode(raw).decode()))

def refuses(fn):
    try:fn()
    except ValueError:return
    raise ValueError('Invalid input accepted')

def rehearsal(vectors,contract,download):
    rows=[]
    for i,item in enumerate(contract['archive'],1):
        path=vectors/('v%d.openenviro'%i)
        raw=path.read_bytes()
        d=CityDesk()
        v=approve(d,call(d,'import',data=b64encode(raw).decode()))
        book=d.books[v['doc']['id']]
        saved=pack(book)
        back=reopen(CityDesk(),saved)
        need(v['origin']==item['kind'] and back['doc']==v['doc'] and back['series']==v['series']
             and sha(raw)==item['sha256'] and raw==path.read_bytes(),'Legacy import changed')
        rows.append(dict(kind=v['origin'],version=i,annual=v['row']['annualGenerated'],sha256=sha(raw)))
    # Each legacy header must still select its original, strict input shape.
    base=snapshot(call(CityDesk(),'plant-example')['view'])
    headers=[]
    for i in range(1,6):
        sample={k:base[k] for k in ['doc','facility','routing','flow','tail','plant'][:i+1]}
        raw=pack(dict(current=sample,past=[],future=[]))
        d=CityDesk()
        v=reopen(d,raw)
        need(raw.startswith(('OE-CITY/%d\n'%i).encode()) and pack(d.books[v['doc']['id']])==raw,'Legacy history drift')
        headers.append(i)
    # Destroy and reconstruct the actual desk from the browser bytes. Verify atomicity on failure.
    d=CityDesk()
    v=reopen(d,download)
    k=v['doc']['id']
    key=dict(id=k,revision=v['doc']['revision'])
    need(pack(d.books[k])==download and v['linkReport']['assigned']==500 and v['linkReport']['costs']==
         dict(selection=22000,alternative=33000),'Cold start')
    for bad in [download[:-1],download.replace(b'CITY/6',b'CITY/5'),download.replace(b'CITY/6',b'CITY/7')]:
        refuses(lambda:reopen(d,bad))
    for scope in ['current','history']:
        for edit in ['schema','duplicate','forged','version','port']:
            x=read_history(download)
            a=(x['current'] if scope=='current' else x['past'][-1])['links']
            if edit=='schema':a['schema']='oe-shared-receiver/2'
            if edit=='duplicate':a['edges'].append(a['edges'][0])
            if edit=='forged':a['converged']=True
            if edit=='version':a['outputs'][0]['process']='unknown/2'
            if edit=='port':a['edges'][0]['input']='out'
            data=encode(x)
            refuses(lambda:reopen(d,b'OE-CITY/6\n'+sha(data).encode()+b'\n'+data))
    need(len(d.books)==1 and pack(d.books[k])==download,'Rejected copy changed the project')
    plan=deepcopy(v['links']);plan['outputs'][1]['offer']='250'
    refuses(lambda:call(d,'link-preview',**key,plan=plan))
    need(pack(d.books[k])==download,'Overflow mutated project')
    plan['outputs'][1]['offer']='199'
    pending=call(d,'link-preview',**key,plan=plan)
    change=call(d,'edit',**key,fields={**v['fields'],'basePopulation':'101000'},note='Synthetic revision')
    updated=approve(d,change)
    need(updated['linkReport']=={'revision':key['revision']+1,'reason':'stale'},'Stale result exposed')
    refuses(lambda:approve(d,pending))
    prior=call(d,'undo',id=k,revision=updated['doc']['revision'])['view']
    need(prior['linkReport']['assigned']==500 and prior['linkReport']['revision']==key['revision']+2,'Revision replay')
    # An unlinked snapshot from before the first edit is recoverable without V6 fields.
    while d.books[k]['current'].get('links'):
        current=d.books[k]['current']
        call(d,'undo',id=k,revision=current['doc']['revision'])
    clean=pack(dict(current=d.books[k]['current'],past=[],future=[]))
    original=read_history(download)['past'][0]
    restored=unpack(clean)['current']
    need(restored['doc']['revision']>original['doc']['revision'],'Revision must advance on undo')
    original['doc']['revision']=restored['doc']['revision']
    need(clean.startswith(b'OE-CITY/1\n') and restored==original,
         'Legacy projection differs')
    return {'checks':CHECKS,'historical':rows,'legacyHeaders':headers,'negativeImports':13,
            'recoverySha256':sha(download),'originalProjectionSha256':sha(clean)}

def verify(out):
    raw=read(out/'contracts.json')
    contract=json.loads(raw)
    parity(contract)
    browser=out/'browser'
    receipt=read(browser/'receipt.json');r=json.loads(receipt)
    need(r['status']=='PASS' and r['scope']=='LINKED_CITY' and r['schemaVersion']==1 and r['checks']==TASKS
         and not r['exceptions'] and not r['external'] and r['transport'] in ('pipe','websocket'),'Browser tasks')
    need(r['layout']==[dict(lang=l,width=w,fits=True,targets=True,labels=True,value='200') for l in ('tr','en','de')
         for w in (320,390,768,1024,1280)],'Responsive evidence')
    need(r['shots']=={n:sha(read(browser/n)) for n in SHOTS} and
         all(read(browser/n).startswith(b'\x89PNG\r\n\x1a\n') for n in SHOTS),'Screenshots')
    files={k:read(browser/'downloads'/k) for k in FILES}
    guids=set()
    for n,e in zip(FILES,r['downloads'],strict=True):
        name='OpenEnviro_Decision.txt' if n.endswith('txt') else 'OpenEnviro_City.oecity'
        size=len(files[n])
        need(e==dict(file=n,guid=e['guid'],filename=name,state='completed',total=e['total'],received=size,
            bytes=size,sha256=sha(files[n])) and e['total'] in (0,size) and e['guid'] and e['guid'] not in guids,'Download')
        guids.add(e['guid'])
    original=files[FILES[0]]
    selected,=r['selections']
    attempts=selected['attempts'];meta=dict(bytes=len(original),sha256=sha(original))
    need(selected==dict(label='municipal',attempts=attempts,**meta) and 1<=len(attempts)<=3 and
         attempts[-1]==dict(ok=True,**meta) and all(a==dict(ok=False,error='NotReadableError') for a in attempts[:-1]),'File choice')
    before,after=read_history(original),read_history(files[FILES[2]])
    first=before['current'];doc=first['doc'];plan=first['links']
    need(doc['revision']==6 and plan['year']==2031 and plan['capacity']=='500' and plan['days']=='300'
        and [e['offer'] for e in plan['outputs']]==['300','200'] and len(plan['edges'])==2 and
        [x['id'] for x in plan['edges']]==['A-R','B-R'] and len(before['past'])==2 and
        before['past'][-1]['links']['edges']==[plan['edges'][0]] and
        doc['parameters']['basePopulation']['value']==100000,'Municipal inputs')
    need(after['current']['doc']['id']!=doc['id'],'Original overwritten')
    for row in [after['current'],*after['past'],*after['future']]:row['doc']['id']=doc['id']
    need(encode(before)==encode(after),'Reopened inputs differ')
    note=files['decision.txt'].decode('utf8')
    need(all(s in note for s in (doc['id'],plan['basis'],'OE · S1','36.500 t/yıl','500 / 500','50 t/yıl',
         '33.000 EUR','22.000 EUR','11.000 EUR')),'Report source, balance or comparison')
    rec=read(out/'recovery.json');x=json.loads(rec)
    need(x['checks']==CHECKS and x['legacyHeaders']==[1,2,3,4,5] and x['negativeImports']==13 and
         x['recoverySha256']==sha(original) and x['historical']==[{**e,'annual':105775.22408798938 if e['version']<=6 else 36500}
         for e in contract['archive']],'Migration evidence')
    return dict(status='PASS',scope='CITY_SHARED_RECEIVER',contract=sha(raw),browser=sha(receipt),
        recovery=sha(rec),layouts=15,scenarios=len(TASKS),refusals=len(REFUSALS),downloads=3,legacyProjects=9,
        cityVersions=6,parityCalendars=6,externalAcceptance='NOT_ASSERTED')

if __name__=='__main__':
    out=Path(sys.argv[1]).resolve()
    need(not out.is_relative_to(ROOT),'Private folder required')
    out.mkdir()
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1')
    env.pop('NODE_OPTIONS',None)
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        command=['node','--import','./tools/connect/deny_net.mjs',HERE/'link_contract.mjs',tmp]
        evidence=subprocess.check_output(command,cwd=ROOT,env=env,timeout=90)
        contract=json.loads(evidence);parity(contract)
        (out/'contracts.json').write_bytes(encode(contract))
        with (out/'browser.log').open('xb') as stream:
            proc=subprocess.run(['node',HERE/'verify_links.mjs',sys.executable,out/'browser'],cwd=ROOT,
                 env=env,stdout=stream,stderr=subprocess.STDOUT,timeout=270)
        need(proc.returncode==0,'Connections browser failed, inspect browser.log')
        result=rehearsal(Path(tmp),contract,read(out/'browser/downloads/municipal.oecity'))
        (out/'recovery.json').write_bytes(encode(result))
    print(encode(verify(out)).decode())
