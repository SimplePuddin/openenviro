"""Verify raw investment evidence against the original linked study."""
import os
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path[:0]=[str(HERE.parent/'profile'),str(HERE.parent/'study')]
from bounds import ROOT, need, encode, parse
from city_desk import snapshot, pack
from city_format import read_history
from regional_audit import parents, reference
from regional import calculate, example, export
from proposal_gate import read, sha, SHOTS


SCENARIOS=('benchmark no-return no-outbound shift fleet slope after-demand water settlement boundary '
           'missing-water missing-settlement missing-protected missing-road missing-slope units order short-detour '
           'tie none outside local-only reopen recovery').split()
REFUSED=['local-geojson','local-json','local-csv']
REFUSED+=[k+str(i) for k in ('payload days shift service fleet maxSlope loaded empty price factor hourly maintenance fixed').split()
          for i in range(6)]
REFUSED+=('schema level scope region country crs sourceId issued accessed dataYear licence permission credit provenance '
          'distanceUnit payloadUnit currency priceYear start end resolutionM longitude latitude height geometry endpoint '
          'ring road precision minute direction radius property negative integer zero bad-closure before after formula '
          'duplicate missing-origin missing-sites no-plan consent release proof capital revision foreign edited '
          'duplicate-key truncated oversize format').split()
TASKS=('selected-plan-and-empty-start range-consent-and-fleet-limit closure-changes-site exclusion-detour-and-year '
       'export-with-permission file-recomputed-and-city-unchanged late-response-discarded').split()
FILES='original.oecity blocked.csv routes.csv profile.geojson inputs.json replayed.csv after.oecity'.split()


def verify(folder):
    root=Path(folder)
    audit=read(root/'audit.json')
    need(encode(parse(audit))==encode(dict(checks=SCENARIOS,rejected=REFUSED,years=30,rows=180,paths=16,
         projectWritten=False)), 'Regional checks')
    b=root/'browser'
    raw=read(b/'receipt.json')
    r=parse(raw)
    need(r['schemaVersion']==1 and r['status']=='PASS' and r['scope']=='REGIONAL_HAUL' and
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
        file='OpenEnviro_City.oecity' if k.endswith('.oecity') else 'OpenEnviro_Regional.'+k.split('.')[-1]
        n=len(data[k])
        need(type(x['guid']) is str and x['guid'].strip() and x['guid'] not in ids and
             x['total'] in (0,n) and x==dict(file=k,filename=file,bytes=n,received=n,total=x['total'],
             guid=x['guid'],state='completed',sha256=sha(data[k])), 'Transfer '+k)
        ids.add(x['guid'])
    need(data['original.oecity']==data['after.oecity'],'Study changed recovery bytes')
    for selected,label,key in zip(r['selections'],['profile','inputs'],['profile.geojson','inputs.json'],strict=True):
        meta=dict(bytes=len(data[key]),sha256=sha(data[key]))
        attempts=selected['attempts']
        need(selected==dict(label=label,attempts=attempts,**meta) and 1<=len(attempts)<=3 and
             attempts[-1]==dict(ok=True,**meta) and all(a==dict(ok=False,error='NotReadableError')
             for a in attempts[:-1]),'Original file selection')
    history=read_history(data['original.oecity'])
    desk,v,ident,parent=parents()
    expected=snapshot(v)
    expected['doc']=dict(expected['doc'],id=history['current']['doc']['id'])
    need(encode(history)==encode(dict(past=[],future=[],current=expected)),'Unexpected teaching city')
    settings=example(parent)
    full=calculate(parent,settings)
    reference(full)
    failed=calculate(parent,dict(settings,fleet='0'))
    need(all(x['best'] is None for x in failed['scenarios'].values()) and
         data['routes.csv']==data['replayed.csv']==export(full,'csv') and data['inputs.json']==export(full,'json') and
         data['profile.geojson']==export(full,'geojson') and data['blocked.csv']==export(failed,'csv') and
         len(data['routes.csv'].splitlines())==181,'Annual route replay differs')
    need(ident['recovery']==sha(pack(desk.current(ident['id'],1))),'Recalculation changed the project')
    return dict(status='PASS',scope='REGIONAL_HAUL',scenarios=len(SCENARIOS),refusals=len(REFUSED),
                browserTasks=len(TASKS),layouts=len(layout),downloads=len(data),transport=r['transport'],
                auditSha256=sha(audit),browserSha256=sha(raw),annualYears=30,simplePaths=16,annualRows=180,
                externalAcceptance='NOT_ASSERTED')


if __name__=='__main__':
    from regional_audit import audit
    out=Path(sys.argv[1]).resolve()
    need(not out.is_relative_to(ROOT),'Use a private output folder')
    out.mkdir()
    (out/'audit.json').write_bytes(encode(audit()))
    env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1')
    env.pop('NODE_OPTIONS',None)  # DevTools and the local HTTP server use loopback.
    with (out/'browser.log').open('xb') as log:
        rc=subprocess.run(['node',HERE/'verify_regional.mjs',sys.executable,out/'browser'],cwd=ROOT,env=env,
                          stdout=log,stderr=subprocess.STDOUT,timeout=300).returncode
    if rc:
        print((out/'browser.log').read_text(encoding='utf-8',errors='replace')[-2400:],file=sys.stderr)
        raise RuntimeError('Regional browser failed')
    print(encode(verify(out)).decode())
