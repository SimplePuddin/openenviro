"""Fresh local proposal checks and read-only replay of the retained receipts."""
from hashlib import sha256
import os
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent/'study'))
from bounds import ROOT, need, encode, parse
from city_format import read_history
from routing_evidence import verify_routing

SCENARIOS = ('five-history-versions strict-units-and-inputs zero-equality-and-manual-days '
             'growth-and-upward-rounding three-languages consent-and-cancel approval-and-stale-refusal '
             'fresh-session-redo injected-and-truncated-history unknown-remains-open linked-results-expire').split()
REFUSED = ('no-route blank-source source-control bad-date date-type unit range-command external-command both '
           'partial new-output wrong-language fake-lang revision-bool wrong-project future plan-edit fractional-people '
           'grouping mixed negative underflow percent missing nan injected wrong-mode days0 days367 days-bool '
           'days-decimal unknown-gate manual-source power-unit missing-unit limit-bool unrepresentable tiny '
           'negative-limit too-large out-of-domain cancelled ordinary-commit false numeric unbound different-plan '
           'different-id new-value other-revision different-history reuse stale-review old-export rehash-result '
           'corrupt unresolved-automatic obsolete-report obsolete-decision obsolete-process').split()
TASKS = ('approved-teaching-city keyboard-and-invalid-question two-gaps-twenty-years-and-layouts '
         'revoked-and-cancelled-byte-identical one-limit-and-revoked-edit atomic-revision-and-annual-export '
         'undo-redo-and-new-revisions original-file-reopens-and-recomputes late-response-discarded').split()
FILES = ('original.oecity cancel.oecity applied.oecity annual.csv undo.oecity redo.oecity reopened.oecity replayed.csv').split()
SHOTS = ['%s-%d.png'%(phase,w) for phase in ('form','review') for w in (320,1280)]


def read(p):
    need(p.is_file() and not p.is_symlink() and 0 < p.stat().st_size <= 2**20, 'Invalid file '+p.name)
    return p.read_bytes()


def sha(b):
    return sha256(b).hexdigest()


def verify(folder):
    root=Path(folder)
    audit=read(root/'audit.json')
    need(parse(audit)==dict(checks=SCENARIOS,rejected=REFUSED,legacy=[1,2,3,4,5],growthRows=20,years=20),
         'Incomplete revision tests')
    b=root/'browser'
    raw=read(b/'receipt.json')
    r=parse(raw)
    need(r['schemaVersion']==1 and r['status']=='PASS' and r['scope']=='PROJECT_CAPACITY_REVIEW' and
         r['checks']==TASKS and r['exceptions']==r['external']==[] and r['transport'] in ('pipe','websocket'),
         'Browser evidence')
    layout=[dict(phase=phase, language=lang,width=w, fits=True,labels=True,targets=True,
                 single=True,years=20 if phase=='review' else 0)
            for phase in ('form','review') for lang in ('en','de','tr') for w in (320,390,768,1280)]
    need(encode(r['layout'])==encode(layout),'Form or review layout')
    need(r['shots']=={k:sha(read(b/k)) for k in SHOTS} and
         all(read(b/k).startswith(b'\x89PNG\r\n\x1a\n') for k in SHOTS),'Screenshots')
    folder=b/'downloads'
    need(not folder.is_symlink() and {p.name for p in folder.iterdir()}==set(FILES),'Retained files')
    data={k:read(folder/k) for k in FILES}
    ids=set()
    for k,x in zip(FILES,r['downloads'],strict=True):
        file='OpenEnviro_City.oecity' if k.endswith('.oecity') else 'OpenEnviro_Routing.csv'
        n=len(data[k])
        need(type(x['guid']) is str and x['guid'].strip() and x['guid'] not in ids and
             x['total'] in (0,n) and x==dict(file=k,filename=file,bytes=n,received=n,total=x['total'],
             guid=x['guid'],state='completed',sha256=sha(data[k])), 'Transfer '+k)
        ids.add(x['guid'])
    need(data['original.oecity']==data['cancel.oecity'],'Cancel changed recovery bytes')
    selected,=r['selections']
    undo=data['undo.oecity']
    meta=dict(bytes=len(undo),sha256=sha(undo))
    attempts=selected['attempts']
    need(selected==dict(label='undo',attempts=attempts,**meta) and 1<=len(attempts)<=3 and
         attempts[-1]==dict(ok=True,**meta) and all(a==dict(ok=False,error='NotReadableError')
         for a in attempts[:-1]),'Original file selection')
    histories=[read_history(data[k+'.oecity']) for k in ('original','applied','undo','redo','reopened')]
    before,applied,undone,redo,reopened=histories
    inputs=before['current']
    approved=applied['current']
    need(before['past']==before['future']==applied['future']==[] and applied['past']==[inputs] and
         undone['future']==[approved] and undone['past']==[] and redo['past']==[undone['current']] and
         redo['future']==reopened['future']==[], 'Invalid revision stacks')
    need([x['current']['doc']['revision'] for x in histories]==[1,2,3,4,4],'Revision order')
    need(inputs['doc']['parameters']['basePopulation']['value']==100000 and
         approved['doc']['parameters']['basePopulation']['value']==110000 and
         [x['capacity'] for x in approved['routing']['sites']]==['60','40','22'] and
         approved['routing']['capacity']=='81.4' and approved['routing']['source']=='2030-02-28 · Teaching case',
         'Changed teaching inputs')
    need(undone['current']=={**inputs,'doc':{**inputs['doc'],'revision':3}} and
         redo['current']=={**approved,'doc':{**approved['doc'],'revision':4}},'Restored inputs')
    key=reopened['current']['doc']['id']
    need(key!=inputs['doc']['id'] and reopened['current']=={**redo['current'],'doc':{**redo['current']['doc'],'id':key}}
         and reopened['past']==[{**undone['current'],'doc':{**undone['current']['doc'],'id':key}}], 'Reopened history')
    for city,csv,revision in [('applied.oecity','annual.csv',2),('reopened.oecity','replayed.csv',4)]:
        result=verify_routing(data[city],data[csv])
        need(result['revision']==revision and result['rows']==80 and result['firstLimit'] is None,'Annual replay')
    return dict(status='PASS',scope='PROJECT_CAPACITY_REVIEW',scenarios=len(SCENARIOS),refusals=len(REFUSED),
                legacy=[1,2,3,4,5],browserTasks=len(TASKS),layouts=len(layout),downloads=len(data),
                transport=r['transport'],auditSha256=sha(audit),browserSha256=sha(raw),annualRows=160,
                externalAcceptance='NOT_ASSERTED')


if __name__=='__main__':
    from capacity_audit import audit
    out=Path(sys.argv[1]).resolve()
    need(not out.is_relative_to(ROOT),'Use a private output folder')
    out.mkdir()
    (out/'audit.json').write_bytes(encode(audit()))
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1')
    env.pop('NODE_OPTIONS',None)  # DevTools and the local HTTP server use loopback.
    with (out/'browser.log').open('xb') as log:
        rc=subprocess.run(['node',HERE/'verify_capacity.mjs',sys.executable,out/'browser'],cwd=ROOT,env=env,
                          stdout=log,stderr=subprocess.STDOUT,timeout=300).returncode
    if rc:
        print((out/'browser.log').read_text(encoding='utf-8',errors='replace')[-2400:],file=sys.stderr)
        raise RuntimeError('Capacity review failed')
    print(encode(verify(out)).decode())
