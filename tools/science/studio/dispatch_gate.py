"""Validate network evidence and independently replay every exported annual row."""
import os
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path[:0]=[str(HERE.parent/'profile'),str(HERE.parent/'study')]
from bounds import ROOT, need, encode, parse
from city_desk import CityDesk, snapshot, pack
from city_format import read_history
from network_audit import reference
from network_dispatch import _export
from proposal_gate import read, sha, SHOTS

SCENARIOS = ('city off reactor capacity closed shared-ash partial no-bypass recycle '
             'shared-disposal excluded calendar reopen file').split()
REFUSED = ('wrong-id revision-bool stale basis recovery false numeric injected old-proof format changed '
           'date empty control extra duplicate missing reversed moisture reagent index-True fraction-101 '
           'chlorine-18 chlorine-NaN fossil-True lhv-151').split()
REFUSED += [k+str(i) for k in 'thermal lime minimum ashLimit sideLimit grid heat sorting'.split() for i in range(7)]
REFUSED += 'broken partial oversize unsafe different result'.split()
TASKS = ('approved-city-and-consent invalid-revoked-and-comma years-limits-and-layout annual-and-inputs-only '
         'zero-thermal-and-ad original-file-recomputed-and-unchanged late-response-discarded').split()
FILES = 'original.oecity annual.csv inputs.json off.csv replayed.csv after.oecity'.split()


def verify(folder):
    root=Path(folder)
    audit=read(root/'audit.json')
    need(encode(parse(audit))==encode(dict(checks=SCENARIOS,rejected=REFUSED,years=260,firstBlocked=2048,
         projectWritten=False)), 'Network cases')
    b=root/'browser'
    raw=read(b/'receipt.json')
    r=parse(raw)
    need(r['schemaVersion']==1 and r['status']=='PASS' and r['scope']=='CONNECTED_FACILITIES' and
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
        file='OpenEnviro_City.oecity' if k.endswith('.oecity') else 'OpenEnviro_Network.'+k.split('.')[-1]
        n=len(data[k])
        need(type(x['guid']) is str and x['guid'].strip() and x['guid'] not in ids and
             x['total'] in (0,n) and x==dict(file=k,filename=file,bytes=n,received=n,total=x['total'],
             guid=x['guid'],state='completed',sha256=sha(data[k])), 'Transfer '+k)
        ids.add(x['guid'])
    need(data['original.oecity']==data['after.oecity'],'Network changed recovery bytes')
    selected,=r['selections']
    inputs=data['inputs.json']
    meta=dict(bytes=len(inputs),sha256=sha(inputs))
    attempts=selected['attempts']
    need(selected==dict(label='inputs',attempts=attempts,**meta) and 1<=len(attempts)<=3 and
         attempts[-1]==dict(ok=True,**meta) and all(a==dict(ok=False,error='NotReadableError')
         for a in attempts[:-1]),'Original file selection')
    history=read_history(data['original.oecity'])
    desk=CityDesk()
    def call(**q):
        return desk.request(q,None)
    v=desk.commit(dict(op='commit',ticket=call(op='plant-example')['ticket'],confirm=True))['view']
    key=dict(id=v['doc']['id'],revision=1)
    expected=snapshot(v)
    expected['doc']=dict(expected['doc'],id=history['current']['doc']['id'])
    need(encode(history)==encode(dict(past=[],future=[],current=expected)),'Unexpected example')
    info=call(op='network-context',**key)
    q=dict(op='network-run',**key,confirm=True,recovery=info['recovery'],basis=info['basis'])
    on=dict(info['teaching'],thermal='10.0')
    off=dict(on,thermal='0',ad=dict(on['ad'],share='0'))
    full=call(**q,settings=on)
    reference(full['years'])
    idle=call(**q,settings=off)
    need(data['annual.csv']==data['replayed.csv']==_export(full,'csv') and
         data['off.csv']==_export(idle,'csv') and inputs==_export(full,'json'),'Network replay differs')
    need(info['recovery']==sha(pack(desk.current(key['id'],1))),'Recalculation changed the project')
    return dict(status='PASS',scope='CONNECTED_FACILITIES',scenarios=len(SCENARIOS),refusals=len(REFUSED),
                browserTasks=len(TASKS),layouts=len(layout),downloads=len(data),transport=r['transport'],
                auditSha256=sha(audit),browserSha256=sha(raw),annualRows=60,scenarioYears=260,
                externalAcceptance='NOT_ASSERTED')


if __name__=='__main__':
    from network_audit import audit
    out=Path(sys.argv[1]).resolve()
    need(not out.is_relative_to(ROOT),'Use a private output folder')
    out.mkdir()
    (out/'audit.json').write_bytes(encode(audit()))
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1')
    env.pop('NODE_OPTIONS',None)  # DevTools and the local HTTP server use loopback.
    with (out/'browser.log').open('xb') as log:
        rc=subprocess.run(['node',HERE/'verify_dispatch.mjs',sys.executable,out/'browser'],cwd=ROOT,env=env,
                          stdout=log,stderr=subprocess.STDOUT,timeout=300).returncode
    if rc:
        print((out/'browser.log').read_text(encoding='utf-8',errors='replace')[-2400:],file=sys.stderr)
        raise RuntimeError('Network failed')
    print(encode(verify(out)).decode())
