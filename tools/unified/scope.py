"""Retain V3.1 item identity independently of implementation or external status."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
import json
import re

BASE=Path(__file__).resolve().parents[2]
NAMES='f0f498deb1d1c221e7d73cf615fc2bf8062064285f7063c4bcf0fb811fb2724f'
LEGACY='dfbd2d16365ccf74b9c57340d5d916e84b0294ed97c700a30381b0d0ae465a0e'

def check(ok,msg):
    if not ok:raise ValueError(msg)

def stable(items):return sha256(('\n'.join(sorted(items))+'\n').encode('utf8')).hexdigest()

def inspect_scope(base=BASE):
    d=base/'docs/development'
    contents=(d/'V31_SCOPE.md').read_text(encoding='utf8')
    items=[[cell.strip() for cell in row.split('|')[1:-1]] for row in contents.splitlines() if re.match(r'^\| \d\d\.\d\d ',row)]
    check(len(items)==len({row[0] for row in items})==98 and all(len(r)==10 and all(r) for r in items),'98 complete and unique target records')
    check(stable('|'.join(r[:3]) for r in items)==NAMES,'Changed target, title or package')
    check(Counter(r[4] for r in items)=={'Korunan':21,'Kısmi':54,'Açık':23},'Historical scope drift')
    check({r[2] for r in items}=={'P'+str(i) for i in range(1,8)},'Package coverage')
    legacy=re.findall(r'^- \*\*([A-Z]\d\d\.\d\d)\*\*',(d/'technical-backlog.md').read_text(encoding='utf8'),re.M)
    check(len(legacy)==len(set(legacy))==140 and stable(legacy)==LEGACY,'Legacy identity drift')
    for ident,name,package,origin,baseline,tech,ext,ref,residual,test in items:
        check(re.match(r'^P(0[1-9]|1[0-2]) · ',origin) and tech in ('ACIK','KISMI','TEST_GECTI','UYGULANMAZ')
              and ext in ('GEREKMIYOR','BEKLIYOR','DOGRULANDI','REDDEDILDI'),'Unknown scope state '+ident)
        for work in re.findall(r'[BEFR]\d\d\.\d\d',origin):
            check(work in legacy,'Missing historical reference '+work)
        if ident in ('10.02','10.04'):check(baseline=='Korunan' and 'PR43R' in ref,'Missing Academy regression')
        if ident in ('10.07','11.03','11.04','12.01','12.02','12.07','12.08','12.09'):
            check(ext=='BEKLIYOR','No new external authorization recorded')
        if ident in ('08.05','08.06','01.08','12.03','12.04'):check('PR43S' in ref,'Missing delivery evidence')
        check(len(residual)>20 and len(test)>20 and '](' in ref,'Unexplained goal '+ident)
    for path in re.findall(r'\]\(([^)]+)\)',contents):
        if not path.startswith('https://'):
            check((d/path.split('#')[0]).is_file(),'Broken local evidence link')
    for doc in (base/'AGENTS.md',base/'ROADMAP.md',d/'DELIVERY_12.md',d/'APEX_V2.md'):
        check('V31_SCOPE.md' in doc.read_text(encoding='utf8'),'Scope link missing '+doc.name)
    return {'goals':98,'groups':7,'historical':140,'protected':21,
            'manifest':stable('|'.join(r) for r in items),'status':'PASS'}

if __name__=='__main__': print(json.dumps(inspect_scope(),sort_keys=True))
