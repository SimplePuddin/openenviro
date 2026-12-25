"""Verify raw cell report, exchanges and browser evidence against the original linked study."""
import os
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path[:0]=[str(HERE.parent/'profile'),str(HERE.parent/'study')]
from bounds import ROOT, need, encode, parse
from city_desk import snapshot, pack
from city_format import read_history
from folio_audit import parents, reference
from folio import calculate, context
from folio_export import annual, drawing, document
from proposal_gate import read, sha, SHOTS


SCENARIOS=('plane airspace annual order fleet ledger level100 level101 level99 reflected rotated length25 '
           'length125 saddle all-nine-missing no-road-rank three-languages source-escape').split()
REFUSED=['local-html','local-dxf','local-csv']
REFUSED+=[k+str(i) for k,n in [('width',6),('length',6),('allowance',4),('error',4),('focus',4),('floor',4),
                              ('source',4),('datum',4),('origin',3),('asOf',5),('grid',9)] for i in range(n)]
REFUSED+=('extra unknown-format unknown-language release confirm basis revision networkProof siteProof lifeProof '
          'capitalProof regionalProof proof html script truncated duplicate unsafe different-allocation').split()
TASKS=('fresh-approved-plan dimension-date-and-consent missing-height-withholds-earthworks scaled-section-and-both-earthworks '
       'consented-html-csv-and-metre-dxf changed-report-rejected three-originals-and-byte-identical-replay '
       'unchanged-city late-response-discarded offline-three-languages-and-a4').split()
FILES='original.oecity en.html de.html tr.html annual.csv metres.dxf replayed.html after.oecity'.split()
LANGS=('en','de','tr')


def verify(folder):
    root=Path(folder)
    audit=read(root/'audit.json')
    need(encode(parse(audit))==encode(dict(checks=SCENARIOS,rejected=REFUSED,years=30,faces=8,
         projectWritten=False)), 'Report checks')
    b=root/'browser'
    raw=read(b/'receipt.json')
    r=parse(raw)
    need(r['schemaVersion']==1 and r['status']=='PASS' and r['scope']=='CELL_REPORT' and
         r['checks']==TASKS and r['exceptions']==r['external']==[] and r['transport'] in ('pipe','websocket'),
         'Browser evidence')
    layout=[dict(phase=phase, language=lang,width=w, fits=True,labels=True,targets=True,
                 single=True,years=31 if phase=='form' else 0)
            for phase in ('form','review') for lang in LANGS for w in (320,390,768,1280)]
    need(encode(r['layout'])==encode(layout),'Form or review layout')
    printed=[dict(lang=lang,width=w,fits=True,sections=4,safe=True,tables=5,rows=[30,30],
                  figures=6,sources=6,proof=True,focus=True) for lang in LANGS for w in (320,390,768,1280)]
    need(encode(r['print'])==encode(printed),'Offline report')
    for tag in LANGS:
        pdf=read(b/(tag+'.pdf'))
        need(len(pdf)>15000 and pdf.startswith(b'%PDF-') and pdf.rstrip().endswith(b'%%EOF') and
             r['papers'][tag]==sha(pdf),'Print '+tag)
    need(r['shots']=={k:sha(read(b/k)) for k in SHOTS} and
         all(read(b/k).startswith(b'\x89PNG\r\n\x1a\n') for k in SHOTS),'Screenshots')
    folder=b/'downloads'
    need(not folder.is_symlink() and {p.name for p in folder.iterdir()}==set(FILES),'Retained files')
    data={k:read(folder/k) for k in FILES}
    ids=set()
    for k,x in zip(FILES,r['downloads'],strict=True):
        file='OpenEnviro_City.oecity' if k.endswith('.oecity') else 'OpenEnviro_Site_Report.'+k.split('.')[-1]
        n=len(data[k])
        need(type(x['guid']) is str and x['guid'].strip() and x['guid'] not in ids and
             x['total'] in (0,n) and x==dict(file=k,filename=file,bytes=n,received=n,total=x['total'],
             guid=x['guid'],state='completed',sha256=sha(data[k])), 'Transfer '+k)
        ids.add(x['guid'])
    need(data['original.oecity']==data['after.oecity'],'Study changed recovery bytes')
    changed=read(b/'changed.html')
    need(changed==data['tr.html'].replace(b'P30',b'P31',1) and changed!=data['tr.html'],'Changed report')
    for selected,label in zip(r['selections'],['changed',*LANGS],strict=True):
        body=changed if label=='changed' else data[label+'.html']
        meta=dict(bytes=len(body),sha256=sha(body))
        attempts=selected['attempts']
        need(selected==dict(label=label,attempts=attempts,**meta) and 1<=len(attempts)<=3 and
             attempts[-1]==dict(ok=True,**meta) and all(a==dict(ok=False,error='NotReadableError')
             for a in attempts[:-1]),'Original file selection')
    history=read_history(data['original.oecity'])
    desk,v,ident,parent=parents()
    expected=snapshot(v)
    expected['doc']=dict(expected['doc'],id=history['current']['doc']['id'])
    need(encode(history)==encode(dict(past=[],future=[],current=expected)),'Unexpected teaching city')
    full=calculate(parent,context(parent)['example'])
    reference(full)
    for tag in LANGS:
        need(data[tag+'.html']==document(full,tag),'Report differs '+tag)
    need(data['tr.html']==data['replayed.html'],'Reopened report differs')
    csv=data['annual.csv']
    rows=csv.decode('ascii').splitlines()
    need(csv==annual(full) and len(rows)==31 and rows[0].startswith('year,placed_t,blocked_t,local_t,outside_t,liner_m2,')
         and [int(v.split(',')[0]) for v in rows[1:]]==list(range(2031,2061)),'Annual exchange')
    dxf=data['metres.dxf']
    lines=dxf.decode('ascii').splitlines()
    need(dxf==drawing(full) and lines[lines.index('$INSUNITS')+1:][:2]==['70','6'] and
         lines.count('3DFACE')==8 and lines.count('LINE')==14,'Metric drawing')
    need(ident['recovery']==sha(pack(desk.current(ident['id'],1))),'Recalculation changed the project')
    return dict(status='PASS',scope='CELL_REPORT',scenarios=len(SCENARIOS),refusals=len(REFUSED),
                browserTasks=len(TASKS),layouts=len(layout)+len(printed),downloads=len(data),transport=r['transport'],
                auditSha256=sha(audit),browserSha256=sha(raw),annualRows=30,faces=8,
                externalAcceptance='NOT_ASSERTED')


if __name__=='__main__':
    from folio_audit import audit
    out=Path(sys.argv[1]).resolve()
    need(not out.is_relative_to(ROOT),'Use a private output folder')
    out.mkdir()
    (out/'audit.json').write_bytes(encode(audit()))
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1')
    env.pop('NODE_OPTIONS',None)  # DevTools and the local HTTP server use loopback.
    with (out/'browser.log').open('xb') as log:
        rc=subprocess.run(['node',HERE/'verify_folio.mjs',sys.executable,out/'browser'],cwd=ROOT,env=env,
                          stdout=log,stderr=subprocess.STDOUT,timeout=300).returncode
    if rc:
        print((out/'browser.log').read_text(encoding='utf-8',errors='replace')[-2400:],file=sys.stderr)
        raise RuntimeError('Report browser failed')
    print(encode(verify(out)).decode())
