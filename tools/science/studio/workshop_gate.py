"""Reproduce the fixed exercises independently, including all withheld years and retained replies."""
from fractions import Fraction as F
from pathlib import Path
import json
import os
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent/'profile'), str(HERE.parent/'study')]
from bounds import ROOT, encode, need, parse
from proposal_gate import read, sha
from workshop import lessons, page, download

TASKS = ('synthetic-only-download offline-and-labelled unanswered-and-wrong-unit overflow-and-missing-sales '
         'preview-cancel-stale-consent apply-and-undo reserve-and-exhaustion outside-authority-refused '
         'three-cases-nine-exercises export-and-reopen refuse-edited-and-stale-progress replace-regrade-identical').split()
FILES = ['workshop.html','progress.json','replayed.json']
SHOTS = ['lesson-320.png','lesson-1280.png','review-320.png','review-1280.png']
NEGATIVE = 'empty oversize malformed encoding array duplicate extra version edition digest noncanonical injected '
NEGATIVE = (NEGATIVE+'case task value year unit type arity limit').split()


def reference():
    """Half-tonne product units and exact rational arithmetic, no application engine."""
    def number(v):
        return int(v) if int(v) == v else float(v)

    result = []
    gross = F(4500, 2) * (1-F(40,100)*F(3,4)) / F(60,100)
    rejects = gross / 10
    product = gross - rejects
    need((gross,product,rejects)==(2625,F(4725,2),F(525,2)), 'Dry mass or screen split')
    for size,rate,fee,first,last in ((100,2200,20,2031,2050),(400,2200,15,2031,2050),(350,3000,31,2033,2042)):
        def timeline(contract):
            rows = []
            stock = F(0)
            exported = F(0)
            for index in range(1,21):
                year = index + 2030
                opening = stock
                pickup = rate if contract and first <= year <= last else 0
                sold = min(pickup, opening+product)
                exported += sold
                stock = min(size, product+opening-sold)
                # Cumulative mass minus all pickups and the stock left. Includes rejects once.
                cumulative = index*gross-exported-stock
                returned = cumulative-(index-1)*gross+(exported-sold)+opening
                occupied = (23240+returned)*F(11,8)
                physical = (index*23240+cumulative)*F(11,8)
                remaining = 500000-physical
                design = 500000-physical*F(11,10)
                net = 1027175+22*returned-fee*sold
                need(0 <= stock <= size and returned >= rejects and
                     sold+stock+returned==opening+gross, 'Stock conservation')
                entry = dict(opening=opening, sold=sold, closing=stock, overflow=returned-rejects,
                             returned=returned, occupied=occupied, remaining=remaining, designMargin=design)
                rows.append(dict(**{k:number(x) for k,x in entry.items()}, net=number(net) if remaining>=0 else None))
            return rows
        rows=[]
        for year,(a,b) in enumerate(zip(timeline(True),timeline(False),strict=True),2031):
            delta = F(b['returned'])-F(a['returned'])
            change = None if None in (a['net'],b['net']) else number(F(b['net'])-F(a['net']))
            rows.append(dict(year=year,before=a,after=b,lostRevenue=number(F(a['sold'])*fee),
                             extraHaul=number(delta*2),extraDisposal=number(delta*20),change=change))
        result.append(dict(store=size,limit=rate,price=fee,start=first,end=last,rows=rows))
    return result


def expected(series):
    rows=series[0]['rows']
    need(rows[0]['after']['closing']==100 and rows[0]['after']['returned']==2525 and
         [rows[0][k] for k in ('lostRevenue','extraHaul','extraDisposal','change')]==[44000,4400,44000,92400]
         and rows[12]['after']['designMargin']<0<rows[12]['after']['remaining'] and
         rows[14]['change'] is None, 'Reference example')
    attempts = [[0,0,2525000,1],[0,0,2262.5,0],[0,1,44000,0],[0,2,2043,1]]
    for i,c in enumerate(series):
        first=c['rows'][c['start']-2031]
        blocked=next(r['year'] for r in c['rows'] if r['change'] is None)
        for j,value in enumerate((first['after']['returned'],first['change'],blocked)):
            attempts.append([i,j,value,0])
    def dump(d):return json.dumps(d,separators=(',',':')).encode()
    record = dict(format='oe-compost-progress/1', edition=sha(encode(series)), attempts=attempts)
    return dump(dict(**record,sha256=sha(dump(record))))+b'\n'


def verify(folder):
    folder=Path(folder)
    data = reference()
    audit = read(folder/'audit.json')
    need(audit==encode(data),'Independent benchmark differs')
    b=folder/'browser'
    receipt=read(b/'receipt.json')
    r=parse(receipt)
    need(r['status']=='PASS' and r['scope']=='COMPOST_WORKSHOP' and r['schemaVersion']==1 and
         r['checks']==TASKS and r['exceptions']==r['external']==[] and r['transport'] in ('pipe','websocket')
         and r['refused']==NEGATIVE,'Workshop browser evidence')
    layouts=[dict(phase=phase,language=lang,width=w,fits=True,labels=True,targets=True,contrast=mode)
             for phase in ('lesson','review') for lang in ('tr','en','de')
             for w in (320,390,768,1280) for mode in ('light','dark')]
    need(encode(r['layout'])==encode(layouts),'Lesson layout')
    need(r['shots']=={k:sha(read(b/k)) for k in SHOTS} and
         all(read(b/k).startswith(b'\x89PNG\r\n\x1a\n') for k in SHOTS),'Lesson screenshots')
    folder=b/'downloads'
    need(not folder.is_symlink() and {p.name for p in folder.iterdir()}==set(FILES),'Retained files')
    raw={k:read(folder/k) for k in FILES}
    ids=set()
    for k,x in zip(FILES,r['downloads'],strict=True):
        filename='OpenEnviro_Compost.html' if k.endswith('html') else 'OpenEnviro_Compost_Progress.json'
        n=len(raw[k])
        need(type(x['guid']) is str and x['guid'].strip() and x['guid'] not in ids and
             x['total'] in (0,n) and x==dict(file=k,filename=filename,bytes=n,received=n,total=x['total'],
             guid=x['guid'],state='completed',sha256=sha(raw[k])), 'Transfer '+k)
        ids.add(x['guid'])
    need(raw['workshop.html']==page('tr',data).encode(),'Exercise bytes')
    need(raw['progress.json']==raw['replayed.json']==expected(data),'Attempt replay')
    altered=read(b/'changed.json')
    need(altered==raw['progress.json'].replace(b'2262.5',b'2262.6',1) and altered!=raw['progress.json'],'Altered record')
    for selected,label in zip(r['selections'],('changed','stale','cancel','replace'),strict=True):
        body=altered if label=='changed' else raw['progress.json']
        meta=dict(bytes=len(body),sha256=sha(body))
        attempts=selected['attempts']
        need(selected==dict(label=label,attempts=attempts,**meta) and 1<=len(attempts)<=3 and
             attempts[-1]==dict(ok=True,**meta) and all(a==dict(ok=False,error='NotReadableError')
             for a in attempts[:-1]),'Original file selection')
    return dict(status='PASS',scope='COMPOST_WORKSHOP',contracts=3,annualPairs=60,exercises=9,attempts=13,
                layouts=len(layouts),browserTasks=len(TASKS),refusals=len(NEGATIVE),downloads=3,
                externalReview='NOT_SUPPLIED',participants='NOT_SUPPLIED',transport=r['transport'],
                auditSha256=sha(audit),browserSha256=sha(receipt),workshopSha256=sha(raw['workshop.html']))


if __name__=='__main__':
    out=Path(sys.argv[1]).resolve()
    need(not out.is_relative_to(ROOT),'Use a private output folder')
    out.mkdir()
    actual=lessons()
    need(encode(actual)==encode(reference()),'Teaching engine diverged from reference')
    (out/'audit.json').write_bytes(encode(actual))
    for q in [dict(op='workshop',language=x) for x in ('',None,'fr','<script>',False)] + [
        dict(op='workshop',language='en',id='real'),dict(op='workshop',language='tr',confirm=True),
        dict(op='workshop'),dict(op='write',language='de')]:
        try: download(q)
        except ValueError: pass
        else: raise ValueError('Unexpected exercise input accepted')
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1')
    env.pop('NODE_OPTIONS',None)
    with (out/'browser.log').open('xb') as stream:
        rc=subprocess.run(['node',HERE/'verify_workshop.mjs',sys.executable,out/'browser'],cwd=ROOT,env=env,
                          stdout=stream,stderr=subprocess.STDOUT,timeout=255).returncode
    if rc:
        print((out/'browser.log').read_text(encoding='utf-8',errors='replace')[-1800:],file=sys.stderr)
        raise RuntimeError('Workshop browser failed')
    print(encode(verify(out)).decode())
