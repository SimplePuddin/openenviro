"""Verify raw investment evidence against the original linked study."""
import os
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path[:0]=[str(HERE.parent/'profile'),str(HERE.parent/'study')]
from bounds import ROOT, need, encode, parse
from city_desk import CityDesk, snapshot, pack
from city_format import read_history
from capital_audit import fixture, reference
from capital import calculate, context, export, RATES
from proposal_gate import read, sha, SHOTS


SCENARIOS=('whole cost climate holdout reverse budget capacity emissions late no-build zero-discount offer '
           'ties cents hand').split()
REFUSED=[k+str(i) for k in ('discount budget limit module outside build fixed retire local base stress check '
                           'embodied ownFactor otherFactor').split() for i in range(6)]
REFUSED+=('size rate date empty source early late goal currency type unknown gap consent revision basis recovery '
          'network site life result stale foreign answer truncated duplicate oversize edited version').split()
TASKS=('linked-impact-and-consent invalid-and-infeasible three-objectives-and-holdout annual-cash-and-pareto '
       'frozen-choice-and-inputs-only file-recomputed-and-city-unchanged late-response-discarded').split()
FILES='original.oecity rejected.csv plans.csv inputs.json replayed.csv after.oecity'.split()


def verify(folder):
    root=Path(folder)
    audit=read(root/'audit.json')
    need(encode(parse(audit))==encode(dict(checks=SCENARIOS,rejected=REFUSED,plans=396,years=30,rows=900,idleConnection=True,
         projectWritten=False)), 'Investment checks')
    b=root/'browser'
    raw=read(b/'receipt.json')
    r=parse(raw)
    need(r['schemaVersion']==1 and r['status']=='PASS' and r['scope']=='RESIDUAL_INVESTMENT' and
         r['checks']==TASKS and r['exceptions']==r['external']==[] and r['transport'] in ('pipe','websocket'),
         'Browser evidence')
    layout=[dict(phase=phase, language=lang,width=w, fits=True,labels=True,targets=True,
                 single=True,years=30 if phase=='review' else 0)
            for phase in ('form','review') for lang in ('en','de','tr') for w in (320,390,768,1280)]
    need(encode(r['layout'])==encode(layout),'Form or review layout')
    need(r['shots']=={k:sha(read(b/k)) for k in SHOTS} and
         all(read(b/k).startswith(b'\x89PNG\r\n\x1a\n') for k in SHOTS),'Screenshots')
    folder=b/'downloads'
    need(not folder.is_symlink() and {p.name for p in folder.iterdir()}==set(FILES),'Retained files')
    data={k:read(folder/k) for k in FILES}
    ids=set()
    for k,x in zip(FILES,r['downloads'],strict=True):
        file='OpenEnviro_City.oecity' if k.endswith('.oecity') else 'OpenEnviro_Investment.'+k.split('.')[-1]
        n=len(data[k])
        need(type(x['guid']) is str and x['guid'].strip() and x['guid'] not in ids and
             x['total'] in (0,n) and x==dict(file=k,filename=file,bytes=n,received=n,total=x['total'],
             guid=x['guid'],state='completed',sha256=sha(data[k])), 'Transfer '+k)
        ids.add(x['guid'])
    need(data['original.oecity']==data['after.oecity'],'Study changed recovery bytes')
    selected,=r['selections']
    inputs=data['inputs.json']
    meta=dict(bytes=len(inputs),sha256=sha(inputs))
    attempts=selected['attempts']
    need(selected==dict(label='inputs',attempts=attempts,**meta) and 1<=len(attempts)<=3 and
         attempts[-1]==dict(ok=True,**meta) and all(a==dict(ok=False,error='NotReadableError')
         for a in attempts[:-1]),'Original file selection')
    history=read_history(data['original.oecity'])
    desk,v,ident,site,life=fixture()
    expected=snapshot(v)
    expected['doc']=dict(expected['doc'],id=history['current']['doc']['id'])
    need(encode(history)==encode(dict(past=[],future=[],current=expected)),'Unexpected teaching city')
    settings=context(site,life)['example']
    full=calculate(site,life,settings)
    reference(full,[a['required']-a['placed'] for a in site['years']],2031,settings)
    failed=calculate(site,life,dict(settings,rates=dict(RATES,budget='0',discount='4.0')))
    need(full['best']==dict(base='P10',regret='P30',climate='P27') and full['selected']=='P30' and
         full['front']==7 and full['feasible']==27 and failed['selected'] is None and failed['feasible']==0 and
         data['plans.csv']==data['replayed.csv']==export(full,'csv') and inputs==export(full,'json') and
         data['rejected.csv']==export(failed,'csv') and len(data['plans.csv'].splitlines())==901,'Plan replay differs')
    need(ident['recovery']==sha(pack(desk.current(ident['id'],1))),'Recalculation changed the project')
    return dict(status='PASS',scope='RESIDUAL_INVESTMENT',scenarios=len(SCENARIOS),refusals=len(REFUSED),
                browserTasks=len(TASKS),layouts=len(layout),downloads=len(data),transport=r['transport'],
                auditSha256=sha(audit),browserSha256=sha(raw),annualYears=30,benchmarkPlans=396,annualRows=900,idleConnection=True,
                externalAcceptance='NOT_ASSERTED')


if __name__=='__main__':
    from capital_audit import audit
    out=Path(sys.argv[1]).resolve()
    need(not out.is_relative_to(ROOT),'Use a private output folder')
    out.mkdir()
    (out/'audit.json').write_bytes(encode(audit()))
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1')
    env.pop('NODE_OPTIONS',None)  # DevTools and the local HTTP server use loopback.
    with (out/'browser.log').open('xb') as log:
        rc=subprocess.run(['node',HERE/'verify_capital.mjs',sys.executable,out/'browser'],cwd=ROOT,env=env,
                          stdout=log,stderr=subprocess.STDOUT,timeout=300).returncode
    if rc:
        print((out/'browser.log').read_text(encoding='utf-8',errors='replace')[-2400:],file=sys.stderr)
        raise RuntimeError('Investment browser failed')
    print(encode(verify(out)).decode())
