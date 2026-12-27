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
TASKS+=('dual-pointer-overflow dual-keyboard-gram dual-trace-revokes dual-locales-approval '
        'dual-undo-download dual-reopen example-from-workspace').split()
TASKS+=['map-layout-pointer-keyboard','map-route-transfer-and-undo','map-draft-resume-revoke']
SHOTS=['limit.png','review-390.png','review-1280.png','dual-limit.png','trace.png','dual-390.png','dual-1280.png']
FILES=['municipal.oecity','decision.txt','reopened.oecity','redo.oecity','dual.oecity','dual.txt','dual-copy.oecity']
CHECKS=['legacy-project-copies','city-history-1-5','cold-restart','invalid-file-atomic',
        'changed-input-stale','rejected-stale-ticket','undo-recomputed','source-unchanged']

MAP_TASKS=('network-retains-legacy-declarations network-move-and-reject network-route-gram-keyboard '
           'network-add-redirect-cycle-delete network-revoke-resume-layout network-confirm-export-history network-reopen').split()
TASKS+=MAP_TASKS
SHOTS+=['network.png']
FILES+=['network.oecity','network-redo.oecity']
MAP_BAD='version forged port material cycle extra duplicate days mass capacity missing name rate'.split()


def map_receipt(data,files):
    from decimal import Decimal
    need(data['invalid']=='version extra forged duplicate badDirection incompatible self unknown fromSink toSource invalidNode edgePrice duplicateId cycle'.split()
         and data['blocked']=='gram rate zero double gap missing duplicateName badDay stale precision evidence partial huge'.split()
         and data['chain']==24 and data['wide']==64,'Map refusal coverage')
    ledger=validate_facility_network(data['network'])
    need(ledger==data['ledger'] and abs(ledger['terminalKgPerDay']*300-550000)<1e-8,'Daily projection parity')
    raw=files['network.oecity']
    hist=read_history(raw)
    future=read_history(files['network-redo.oecity'])
    now=hist['current']
    need(raw.startswith(b'OE-CITY/8\n') and files['network-redo.oecity'].startswith(b'OE-CITY/8\n') and
         future['future']==[now] and 'links' not in future['current'] and
         future['current']['doc']['id']==now['doc']['id'] and 'links' not in hist['past'][-1],'Map history')
    plan=now['links']
    need(set(plan)==set('schema basis year days source origin nodes edges'.split()) and
         plan['schema']=='oe-facility-map/1' and plan['days']=='300' and plan['year']==2031 and
         plan['origin']=='SYNTHETIC' and len(plan['nodes'])==8 and len(plan['edges'])==6,'Map input shape')
    rows={n['id']:n for n in plan['nodes']}
    mass={k:[Decimal(0),Decimal(0)] for k in rows}
    links={('A','H'):300,('H','D'):300,('B','D'):200,('C','G'):50,('D','E'):300,('D','F'):200}
    for e in plan['edges']:
        a,b=e['from'],e['to']
        q=Decimal(e['tonnes'])
        need(e['input']=='in' and e['output']=='out' and q==links.pop((a,b)) and
             rows[a]['material']==rows[b]['material']==('organic' if b=='G' else 'dry'),'Typed transfer')
        mass[a][1]+=q
        mass[b][0]+=q
    total=received=fees=0
    for k,(i,o) in mass.items():
        node=rows[k]
        cap=Decimal(node['value'])*(Decimal('0.3') if k=='A' else 1)
        if k in 'ABC':
            need(not i and o==cap and node['role']=='source' and node['unit']==('kg/d' if k=='A' else 't/y'),'Input')
            total+=o
        elif k in 'DH':
            need(i==o==cap and node['role']=='transfer','Transfer')
        else:
            need(not o and i==cap and node['role']=='receiver','Terminal')
            received+=i
            fees+=i*Decimal(node['rate'])
    need(total==received==550 and fees==21200 and not links,'Independent map totals')
    return dict(current=sha(raw),future=sha(files['network-redo.oecity']),annualTonnes=int(total),feesEUR=int(fees),
                rejected=MAP_BAD,changedCity='STALE',freshReplay=True,staleTicket='REFUSED')


def map_recovery(data,files):
    receipt=map_receipt(data,files)
    raw=files['network.oecity']
    d=CityDesk()
    current=reopen(d,raw)
    key=current['doc']['id']
    ref=dict(id=key,revision=current['doc']['revision'])
    need(pack(d.books[key])==raw and current['linkReport']['cents']==2120000,'Cold replay')
    for issue in MAP_BAD:
        hist=read_history(raw)
        plan=hist['current']['links']
        if issue=='version':plan['schema']='oe-facility-map/2'
        if issue=='forged':plan['cents']=1
        if issue=='port':plan['edges'][0]['output']='in'
        if issue=='material':plan['nodes'][0]['material']='organic'
        if issue=='cycle':plan['edges'].append(dict(plan['edges'][0],**{'from':'D','to':'H'}))
        if issue=='extra':plan['nodes'][0]['x']=1
        if issue=='duplicate':plan['edges'].append(plan['edges'][0])
        if issue=='days':plan['days']='366'
        if issue=='mass':plan['edges'][0]['tonnes']='300.000001'
        if issue=='capacity':plan['nodes'][3]['value']='499.999999'
        if issue=='missing':plan['edges'].pop()
        if issue=='name':plan['nodes'][1]['name']=plan['nodes'][0]['name']
        if issue=='rate':plan['nodes'][4]['rate']=''
        body=encode(hist)
        refuses(lambda:reopen(d,b'OE-CITY/8\n'+sha(body).encode()+b'\n'+body))
        need(list(d.books)==[key] and pack(d.books[key])==raw and not d.pending,'Atomic map import')
    change=deepcopy(current['links'])
    change['nodes'][4]['rate']='39'
    pending=call(d,'link-preview',**ref,plan=change)
    need(pending['view']['linkReport']['cents']==2150000,'Tariff update')
    stale=approve(d,call(d,'edit',**ref,fields={**current['fields'],'basePopulation':'100001'},note='Synthetic change'))
    refuses(lambda:approve(d,pending))
    need(stale['linkReport']==dict(revision=ref['revision']+1,reason='stale'),'Old network total visible')
    backup=pack(d.books[key])
    need(reopen(CityDesk(),backup)['linkReport']==stale['linkReport'],'Stale on restore')
    restored=call(d,'undo',id=key,revision=ref['revision']+1)['view']
    need(restored['linkReport']['cents']==2120000,'Recompute after undo')
    return receipt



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

PROCESS_BAD='header downgrade wrongPort wrongKind missingOutput fee duplicateRoute hiddenResult gram compensation calendar staleFeed'.split()


def separation_receipt(case):
    from decimal import Decimal
    expected='wrongVersion forged zero missing direction unknown relabel reorder duplicate empty extra fraction cross capacity over unrouted stale wrongFeed repeatedFeed compensate'
    need(case['negative']==expected.split() and case['geometry']==dict(nodes=24,routes=64,manual=True,cardIntersections=0),
         'Separation coverage')
    for trial,receipt in [('network','ledger'),('second','secondLedger')]:
        ledger=validate_facility_network(case[trial])
        need(ledger==case[receipt] and abs(ledger['terminalKgPerDay']*300-550000)<1e-7,'Multi-outlet daily parity')
    p=case['plan']
    need(p['schema']=='oe-facility-map/2' and p['days']=='300' and len(p['nodes'])==7 and len(p['edges'])==6,'Separation input')
    mass={o['id']:Decimal(o['tonnes']) for o in p['nodes'][3]['outputs']}
    need(mass==dict(dry=300,organic=150,residual=50),'Declared ports')
    terminals={n['id']:n for n in p['nodes'] if n['role']=='receiver'}
    fees=received=0
    for edge in p['edges']:
        q=Decimal(edge['tonnes'])
        if edge['from']=='D':
            mass[edge['output']]-=q
            need(terminals[edge['to']]['material']==edge['output'],'Output material')
        if edge['to'] in terminals:
            received+=q
            fees+=q*Decimal(terminals[edge['to']]['rate'])
    need(not any(mass.values()) and received==550 and fees==23300,'Independent receiver sum')
    return dict(ports=3,secondStagePorts=2,tonnes=550,feesEUR=23300,cityHeader=9,staleStudy='BLOCKED',
                rejected=PROCESS_BAD,negative=len(case['negative']),geometry=case['geometry'])


def separation_recovery(case):
    report=separation_receipt(case)
    d=CityDesk()
    v=approve(d,call(d,'tail-example'))
    key=v['doc']['id']
    ref=lambda n:dict(id=key,revision=n)
    p=deepcopy(case['plan'])
    p['basis']=v['linkContext']['studyBasis']
    original=approve(d,call(d,'link-preview',**ref(1),plan=p))
    raw=pack(d.books[key])
    need(raw.startswith(b'OE-CITY/9\n') and original['linkReport']['cents']==2330000,'Approval')
    saved=reopen(CityDesk(),raw)
    need(saved['links']==p and saved['linkReport']==original['linkReport'],'Fresh replay')
    for test in PROCESS_BAD:
        data=read_history(raw)
        q=data['current']['links']
        if test=='downgrade':q['schema']='oe-facility-map/1'
        if test=='wrongPort':q['edges'][2]['output']='out'
        if test=='wrongKind':q['nodes'][3]['material']='organic'
        if test=='missingOutput':q['nodes'][3]['outputs'].pop()
        if test=='fee':q['nodes'][3]['outputs'][1]['rate']='3'
        if test=='duplicateRoute':q['edges'].append(q['edges'][-1])
        if test=='hiddenResult':q['ledger']={}
        if test=='gram':q['nodes'][3]['outputs'][2]['tonnes']='50.000001'
        if test=='compensation':
            q['edges'][2]['tonnes']='299.999999'
            q['edges'][3]['tonnes']='150.000001'
            q['nodes'][6]['value']='201'
        if test=='calendar':q['days']='0'
        if test=='staleFeed':q['nodes'][1]['feedRef']='flow.feed'
        body=encode(data)
        token=b'OE-CITY/8\n' if test=='header' else b'OE-CITY/9\n'
        refuses(lambda:reopen(d,token+sha(body).encode()+b'\n'+body))
        need(pack(d.books[key])==raw and not d.pending and len(d.books)==1,'Atomic separation import')
    draft=deepcopy(p);draft['nodes'][4]['rate']='39'
    pending=call(d,'link-preview',**ref(2),plan=draft)
    stale=approve(d,call(d,'flow',**ref(2),next=dict(original['flow'],fee='5')))
    refuses(lambda:approve(d,pending))
    need(stale['linkReport']==dict(reason='stale',revision=3),'Changed study still active')
    need(reopen(CityDesk(),pack(d.books[key]))['linkReport']==stale['linkReport'],'Stale study replay')
    need(call(d,'undo',**ref(3))['view']['linkReport']['cents']==2330000,'Study undo')
    call(d,'undo',**ref(4))
    raw=pack(d.books[key])
    need(raw.startswith(b'OE-CITY/9\n') and 'links' not in read_history(raw)['current'],'Future header')
    need(call(d,'redo',**ref(5))['view']['links']==p,'Future replay')
    earlier=deepcopy(case['plan'])
    earlier['schema']='oe-facility-map/1';earlier['basis']=v['linkContext']['basis']
    earlier['nodes'][3].pop('outputs');earlier['nodes'][3]['role']='transfer'
    for n in earlier['nodes']:n['material']='mixed'
    for edge in earlier['edges']:edge['output']='out'
    approve(d,call(d,'link-preview',**ref(6),plan=earlier))
    past=pack(d.books[key])
    need(past.startswith(b'OE-CITY/9\n') and reopen(CityDesk(),past)['links']==earlier,'Past header')
    return report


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


SPLIT_NEGATIVE=('excessGram duplicateS leftOver missingS falseId falsePort extraOffer missingOffer '
    'negativeOffer zeroOffer wrongUnit fakeResult alias negativeRate nullRate precisionS zeroLimit '
    'sourceOverlap noLinkS wrongS notS').split()

def split_parity(splits):
    from decimal import Decimal, ROUND_HALF_UP
    dec=lambda x:Decimal(str(x).replace(',','.'))
    pairs=[('equal',300,300,200,0,50)]
    pairs.extend(('split-'+str(n),n,n-0.5,200,0.5,49.5) for n in (1,7,250,300,365,366))
    pairs.extend([('only-S',300,0,0,300,250),('half-cent',300,300,200,0,0.5),
                  ('one-gram',300,300,200,0,'0.000001')])
    need(splits['refusals']==SPLIT_NEGATIVE,'Receiver refusals')
    for case,(label,days,ra,rb,sa,sb) in zip(splits['cases'],pairs,strict=True):
        p=case['plan'];r=case['result'];s=r['secondary']
        need(case['name']==label and p['days']==str(days) and not r['reason'],'Split calendar')
        mass=[(dec(days),dec(ra),dec(sa)),(dec(250),dec(rb),dec(sb))]
        for i,(total,first,second) in enumerate(mass):
            part=r['parts'][i]
            need(part['id']=='AB'[i] and [dec(part[k]) for k in ('tonnes','assigned','second','other')]==
                 [total,first,second,total-first-second],'Annual allocation')
        total=dec(days+250);first=dec(ra)+dec(rb);second=dec(sa)+dec(sb)
        other=total-first-second
        need([dec(n) for n in [r['assigned'],s['assigned'],r['other'],r['totalOutput']]]==
             [first,second,other,total] and not r['excess'] and not s['excess'],'Annual residual')
        fee,rate,alt=(0,dec('0.01'),0) if label=='half-cent' else (
            (0,dec('44.15'),0) if label=='one-gram' else (38,44,60))
        expected=(first*fee+second*rate+other*alt).quantize(dec('0.01'),rounding=ROUND_HALF_UP)
        need(dec(r['costs']['selection'])==expected and dec(r['costs']['alternative'])==total*alt,'Tariff rounding')
        ledger=validate_facility_network(case['network'])
        need(ledger==case['ledger'],'Split daily TS/Python parity')
        received={n['id']:n['receivedKgPerDay']*days/1000 for n in ledger['nodes']}
        for k,qty in {'A':days,'B':250,'R':first,'S':second,'end':first+second,'other':other}.items():
            need((k in received)==bool(qty) and abs(received.get(k,0)-float(qty))<1e-9,'Daily split '+k)
        need(abs(ledger['terminalKgPerDay']*days/1000-float(total))<1e-9,'Split mass')
        routes={(a['fromNode'],a['toNode']):a['kgPerDay']*days/1000 for a in case['network']['routes']}
        for source,(gross,routed,extra) in zip('AB',mass):
            for dst,qty in [('R',routed),('S',extra),('other',gross-routed-extra)]:
                need(abs(routes.get((source,dst),0)-float(qty))<1e-9,'Misdirected flow')


def split_recovery(files,out):
    raw=files['dual.oecity'];redo=files['redo.oecity']
    d=CityDesk()
    v=reopen(d,raw)
    key=v['doc']['id']
    need(pack(d.books[key])==raw and v['linkReport']['costs']['selection']==21200 and
         v['linkReport']['secondary']['assigned']==50,'Cold split replay')
    f=CityDesk()
    old=reopen(f,redo)
    need(old['linkReport']['costs']['selection']==22000 and pack(f.books[key])==redo,'Redo history')
    restored=call(f,'redo',id=key,revision=old['doc']['revision'])['view']
    need(restored['links']==v['links'] and restored['linkReport']==v['linkReport'],'Redo changed plan')
    # Removing S from the current revision must still preserve the version of the undo stack.
    simpler=deepcopy(old['links'])
    undo=approve(d,call(d,'link-preview',id=key,revision=v['doc']['revision'],plan=simpler))
    saved=pack(d.books[key])
    need(saved.startswith(b'OE-CITY/7\n') and unpack(saved)['past'][-1]['links']==v['links'],'Past downgrade')
    (out/'past.oecity').write_bytes(saved)
    for data in (raw,redo,saved):
        refuses(lambda:reopen(d,data.replace(b'CITY/7',b'CITY/6',1)))
        refuses(lambda:reopen(d,data[:-1]))
        for issue in ('excess','forged','edge','shape','rate'):
            x=read_history(data)
            item=x['current'] if data==raw else x['future'][-1] if data==redo else x['past'][-1]
            p=item['links'];s=p['secondary']
            if issue=='excess':s['offers']['B']='50.000001'
            if issue=='forged':p['costs']={'selection':0}
            if issue=='edge':p['edges'].append(deepcopy(p['edges'][-1]))
            if issue=='shape':p['schema']='oe-shared-receiver/1'
            if issue=='rate':del s['rate']
            body=encode(x)
            refuses(lambda:reopen(d,b'OE-CITY/7\n'+sha(body).encode()+b'\n'+body))
    need(len(d.books)==1 and pack(d.books[key])==saved,'Rejected /7 changed desk')
    back=call(d,'undo',id=key,revision=undo['doc']['revision'])['view']
    need(back['links']==v['links'] and back['linkReport']['costs']['selection']==21200,'Undo lost allocation')
    stale=approve(d,call(d,'edit',id=key,revision=back['doc']['revision'],
        fields={**back['fields'],'basePopulation':'100001'},note='Synthetic upstream edit'))
    need(stale['linkReport']==dict(revision=back['doc']['revision']+1,reason='stale'),'Stale split result')
    return dict(current=sha(raw),future=sha(redo),past=sha(saved),negativeImports=21,staleSuppressed=True)


def verify(out):
    raw=read(out/'contracts.json')
    contract=json.loads(raw)
    parity(contract)
    split_parity(contract["splits"])
    browser=out/'browser'
    receipt=read(browser/'receipt.json');r=json.loads(receipt)
    need(r['status']=='PASS' and r['scope']=='LINKED_CITY' and r['schemaVersion']==1 and r['checks']==TASKS
         and not r['exceptions'] and not r['external'] and r['transport'] in ('pipe','websocket'),'Browser tasks')
    need(r['layout']==[dict(lang=l,width=w,fits=True,targets=True,labels=True,value='200') for l in ('tr','en','de')
         for w in (320,390,768,1024,1280)],'Responsive evidence')
    need(r['dualLayout']==[dict(row,value='50') for row in r['layout']],'Dual layout evidence')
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
    for selected,(label,name) in zip(r['selections'],[('municipal','municipal.oecity'),('dual','dual.oecity'),('network','network.oecity')],strict=True):
        attempts=selected['attempts'];meta=dict(bytes=len(files[name]),sha256=sha(files[name]))
        need(selected==dict(label=label,attempts=attempts,**meta) and 1<=len(attempts)<=3 and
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
    dual,copy,pending=[read_history(files[n]) for n in ('dual.oecity','dual-copy.oecity','redo.oecity')]
    now=dual['current'];orig=now['doc']['id']
    need(copy['current']['doc']['id']!=orig and now['doc']['revision']==9 and
         pending['future'][-1]['links']==now['links'] and pending['current']['links']==plan and
         dual['past'][-1]==pending['current'] and dual['past'][:-1]==pending['past'],'Wrong split history')
    for row in [copy['current'],*copy['past'],*copy['future']]:row['doc']['id']=orig
    expected={**plan,'schema':'oe-shared-receiver/2','secondary':dict(id='S',name='S-01',input='in',
        capacity='50',rate='44',offers=dict(A='',B='50')),
        'edges':[*plan['edges'],dict(id='B-S',input='in',output='out',to='S',**{'from':'B'})]}
    need(dual==copy and now['links']==expected and orig!=doc['id'],'Changed split plan or reopened copy')
    need(all(token in files['dual.txt'].decode('utf8') for token in [orig,plan['basis'],'S-01','50 / 50',
        'B-01 · 250 t/y → R 200 t/yıl · S 50 t/yıl · Diğer 0 t/yıl','44 EUR/t','33.000 EUR','21.200 EUR','11.800 EUR']),
        'Split decision mismatch')
    split=x['split']
    past=read(out/'past.oecity')
    removed=read_history(past)
    need(split==dict(current=sha(files['dual.oecity']),future=sha(files['redo.oecity']),
        past=sha(past),negativeImports=21,staleSuppressed=True) and
        removed['current']['links']==plan and removed['past']==[*dual['past'],now]
        and removed['future']==[],'Split replay evidence')
    need(r['mapLayout']==[dict(lang=l,width=w,fits=True,nodes=8,edges=6,labels=True)
        for l in ('tr','en','de') for w in (320,390,768,1024,1280)],'Map layout evidence')
    need(x['network']==map_receipt(contract['map'],files),'Map verification')
    need(x['separation']==separation_receipt(contract['separation']),'Separation replay evidence')
    need(contract['engineering']==dict(calendarYears=3,upstream=20,downstream=20,acceptedCents=2330000,
         changeCents=15000,invalidDifference=None,staleValue=None,visibleSlots=64),'Engineering workspace projections')
    return dict(status='PASS',scope='CITY_SHARED_RECEIVER',engineering=contract['engineering'],
        separation=x['separation'],contract=sha(raw),browser=sha(receipt),
        recovery=sha(rec),layouts=45,scenarios=len(TASKS),refusals=len(REFUSALS)+len(SPLIT_NEGATIVE),
        downloads=9,legacyProjects=9,splitCases=10,rejectedImports=34+len(MAP_BAD)+len(PROCESS_BAD),
        cityVersions=9,mapCases=len(MAP_TASKS),mapNegative=27,parityCalendars=6,externalAcceptance='NOT_ASSERTED')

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
        result['split']=split_recovery({name:read(out/'browser/downloads'/name) for name in FILES},out)
        result['network']=map_recovery(contract['map'],{n:read(out/'browser/downloads'/n) for n in FILES})
        result['separation']=separation_recovery(contract['separation'])
        (out/'recovery.json').write_bytes(encode(result))
    print(encode(verify(out)).decode())
