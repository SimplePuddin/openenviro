"""Retain V3.1 item identity independently of implementation or external status."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
import json
import re

BASE=Path(__file__).resolve().parents[2]
NAMES='f0f498deb1d1c221e7d73cf615fc2bf8062064285f7063c4bcf0fb811fb2724f'
LEGACY='dfbd2d16365ccf74b9c57340d5d916e84b0294ed97c700a30381b0d0ae465a0e'
HISTORICAL_STATES='97546605e46fdb38cc94580111810ed8cfbc131c97dc4c729d8ffdb2f09c06de'
# Change only with a documented decision and its evidence.
PENDING=set(('10.07 03.05 03.07 04.02 07.01 07.06 06.08 06.09 02.07 02.08 11.01 '
             '11.02 11.03 11.04 11.06 11.07 11.08 12.01 12.02 12.07 12.08 12.09').split())

def check(ok,msg):
    if not ok:raise ValueError(msg)

def stable(items):return sha256(('\n'.join(sorted(items))+'\n').encode('utf8')).hexdigest()

def inspect_scope(base=BASE):
    d=base/'docs/development'
    contents=(d/'V31_SCOPE.md').read_text(encoding='utf8')
    observation=json.loads((d/'P1_2_FIX1_WINDOWS.json').read_text(encoding='utf8'))
    reported=observation['reported']
    package=observation['matchedDevelopmentPackage']
    check(observation['scope']=='LOCAL_PREVIEW_STARTUP_ONLY' and observation['result']=='PASS_REPORTED'
          and observation['evidenceSource']=='MAINTAINER_SUPPLIED_WINDOWS_CONSOLE'
          and reported['browserSignals']==['KAPSAM_READY','STUDIO_READY','AUTO_FIX1_READY']
          and reported['scope']=={'packages':7,'goals':98,'pendingExternal':22}
          and reported['sourceFilesVerified']==1482 and reported['retainedModulesVerified']=='PR43S'
          and reported['example']==dict(origin='SYNTHETIC',language='tr',year=2031,tonnesPerDay=100,tonnesPerYear=36500,receivers=2)
          and reported['commitPrefix']==package['commit'][:12]=='b4ae5b5949b8'
          and package['archiveSha256']=='940faf739452a0ead27a62a9c308009a3f8446b365ce53bc1871b32282293416'
          and package['archiveDigestMeasuredOnWindows'] is False
          and 'P1_2_FIX1_WINDOWS.json' in contents,'FIX1 preview evidence boundary')
    observed=json.loads((d/'P1_3_WINDOWS.json').read_text(encoding='utf8'))
    item=observed['reported']
    ref=observed['matchedDevelopmentPackage']
    check(observed['release']=='P1.3 AUTO' and observed['result']=='PASS_REPORTED'
          and observed['scope']=='LOCAL_PREVIEW_STARTUP_AND_SYNTHETIC_DRAFT_ONLY'
          and observed['evidenceSource']=='MAINTAINER_SUPPLIED_WINDOWS_CONSOLE'
          and item['example']==reported['example'] and item['scope']==reported['scope']
          and item['retainedModulesVerified']=='PR43S' and item['sourceFilesVerified']==1486
          and item['browserSignals']==['KAPSAM_READY','STUDIO_READY','MAP_READY','DRAFT_ONLY','P13_AUTO_READY']
          and item['draft']==dict(source='B',receiver='S',tonnesPerYear=50,initialLimitTonnesPerYear=40,
              initialExcessTonnesPerYear=10,revisedLimitTonnesPerYear=50,costEUR=21200,approved=False)
          and item['draft']['approved'] is False and ref['archiveDigestMeasuredOnWindows'] is False
          and item['commitPrefix']==ref['commit'][:12]=='781ca5360212'
          and ref['commit']=='781ca5360212115b7e7e13175b2072bbc5a678289503d0c1fe7afba3b6ebc765'
          and ref['tree']=='e9fc5f8babe288ff20dca31540cff5dc96fd8cd45999d673d4d6edf11cd993c1'
          and ref['archiveSha256']=='23c29e9c61929b2e8da1ed43a599c04263bd705486e5248e01a33e18dffa8360'
          and set(observed['outsideScope'])==set('MANUAL_WINDOWS_DRAG ALLOCATION_APPROVAL WINDOWS_EXPORT_AND_REOPEN NATIVE_DEPLOYMENT EXTERNAL_PILOT SCIENTIFIC_ACCEPTANCE'.split()),
          'P1.3 Windows preview boundary')
    w14=json.loads((d/'P1_4_WINDOWS.json').read_text(encoding='utf8'))
    check(w14['schema']=='openenviro-local-preview-observation/1' and w14['release']=='P1.4 AUTO'
          and w14['scope']=='LOCAL_PREVIEW_STARTUP_AND_SYNTHETIC_DRAFT_ONLY'
          and w14['result']=='PASS_REPORTED' and w14['evidenceSource']=='MAINTAINER_CONFIRMATION'
          and w14['reported']==dict(browserSignals=['P14_AUTO_READY'],tabsOpened=2,draftOpened=True)
          and w14['reported']['draftOpened'] is True and 'P14_AUTO_READY' in contents
          and w14['matchedDevelopmentPackage']==dict(name='OpenEnviro_P1_4_Studio.zip',
            archiveSha256='2b97ea28db25802ceb2c4cc1372d5fda29a88e8cdc29397bf997e20918edb4a1',
            commit='08edae953c4aa15c5e006ddde435e14258184b9eba95fa50c4d012060ada845c',
            tree='7ab069aac49d6d6665d3d1c774d9f9118d3b9c3734a767e78c1d30a0d8b38954',archiveDigestMeasuredOnWindows=False)
          and w14['matchedDevelopmentPackage']['archiveDigestMeasuredOnWindows'] is False
          and set(w14['outsideScope'])==set(observed['outsideScope'])|{'RAW_CONSOLE','RETAINED_MODULE_IDENTITY'},
          'P1.4 Windows confirmation boundary')
    w15=json.loads((d/'P1_5_WINDOWS.json').read_text(encoding='utf8'))
    check(w15['schema']=='openenviro-local-preview-observation/1' and w15['release']=='P1.5 AUTO'
          and set(w15)==set(w14) and w15['recordedOn']=='2026-12-26' and type(w15['reported']['tabsOpened']) is int
          and w15['scope']=='LOCAL_PREVIEW_STARTUP_AND_SYNTHETIC_DRAFT_ONLY'
          and w15['result']=='PASS_REPORTED' and w15['evidenceSource']=='MAINTAINER_CONFIRMATION'
          and w15['reported']==dict(browserSignals=['P15_AUTO_READY'],tabsOpened=2,draftOpened=True)
          and w15['reported']['draftOpened'] is True and 'P15_AUTO_READY' in contents
          and w15['matchedDevelopmentPackage']==dict(name='OpenEnviro_P1_5_Studio.zip',
            archiveSha256='c5e3d3d473021daeccee0d4e9f6d2415189b7592409070ea1d88fe40a940f9d9',
            commit='60ed28ab1257fc35d869fbf31ac3ba23d276527c0fb49a035b75ef02fdbed3bd',
            tree='8617c236ed57ee3add61ef6e668b32a6c661979543acdfb6d6d85c971b5086f0',archiveDigestMeasuredOnWindows=False)
          and w15['matchedDevelopmentPackage']['archiveDigestMeasuredOnWindows'] is False
          and set(w15['outsideScope'])==set(observed['outsideScope'])|{'RAW_CONSOLE','RETAINED_MODULE_IDENTITY'},
          'P1.5 Windows confirmation boundary')
    w16=json.loads((d/'P1_6_WINDOWS.json').read_text(encoding='utf8'))
    check(sha256(json.dumps(w16,sort_keys=True,ensure_ascii=False).encode('utf8')).hexdigest()==
          'e7e4e5f5dab5d6b368f153cd1d615bcc0fbce368091a3a221e4d5eec9c69b70a' and
          'P16_AUTO_READY' in contents and 'Ctrl+C' in contents,'P1.6 Windows evidence differs')
    w17=json.loads((d/'P1_7_WINDOWS.json').read_text(encoding='utf8'))
    check(sha256(json.dumps(w17,sort_keys=True,ensure_ascii=False).encode('utf8')).hexdigest()=='59cb8c1d9d7d0bf4f5498d1926fd5e75696b8401a82b63a1e70295393bfd2c08'
          and 'P17_AUTO_READY' in contents and 'FLOW_READY' in contents,'P1.7 Windows scope')
    items=[[cell.strip() for cell in row.split('|')[1:-1]] for row in contents.splitlines() if re.match(r'^\| \d\d\.\d\d ',row)]
    check(len(items)==len({row[0] for row in items})==98 and all(len(r)==10 and all(r) for r in items),'98 complete and unique target records')
    check(stable('|'.join(r[:3]) for r in items)==NAMES,'Changed target, title or package')
    check(Counter(r[4] for r in items)=={'Korunan':21,'Kısmi':54,'Açık':23},'Historical scope drift')
    check(stable(r[0]+'|'+r[4] for r in items)==HISTORICAL_STATES,'Historical status moved to a different target')
    check({r[0] for r in items if r[6]=='BEKLIYOR'}==PENDING,'External dependencies changed without review')
    check({r[2] for r in items}=={'P'+str(i) for i in range(1,8)},'Package coverage')
    legacy=re.findall(r'^- \*\*([A-Z]\d\d\.\d\d)\*\*',(d/'technical-backlog.md').read_text(encoding='utf8'),re.M)
    check(len(legacy)==len(set(legacy))==140 and stable(legacy)==LEGACY,'Legacy identity drift')
    # Explicitly reviewed local checks. Historical status and outside dependencies are immutable.
    reviewed=set('08.02 08.03 08.04 08.05 08.06 08.07 08.10 09.05'.split())
    def expected(k):
        return 'TEST_GECTI' if k in reviewed else 'KISMI'
    p1=reviewed|{'08.01','08.08','08.09'}
    p2=set('01.01 01.02 01.03 01.04 01.05 01.06 01.07 01.08 02.01 02.02 02.03 02.04 02.05 02.06 09.01 09.02 09.03 09.04 09.06'.split())
    check({r[0] for r in items if 'P1_7_WINDOWS.json' in r[7]}==set('08.01 08.02 08.05 08.07 08.09 08.10 09.05 01.01 01.03 01.08'.split()),'P1.7 observation placement')
    check(p2=={r[0] for r in items if r[2]=='P2'}=={r[0] for r in items if '[P2](P2.md)' in r[7]} and
          all(r[5]=='TEST_GECTI' and r[8].startswith('P2 ·') for r in items if r[0] in p2),'P2 target evidence')
    reviewed.update(r[0] for r in items if r[0] in p2 and r[4]!='Korunan')
    w2=json.loads((d/'P2_WINDOWS.json').read_bytes())
    check(sha256(json.dumps(w2,sort_keys=True,ensure_ascii=False).encode('utf8')).hexdigest()=='aa55dde7506a7ef42de0cc2c42bd17363b808a095dfa5c6587739c0222ffb9fa'
          and 'P2_AUTO_READY' in contents,'P2 Windows confirmation boundary')
    check({r[0] for r in items if 'P2_WINDOWS.json' in r[7]}==set('01.01 09.02 09.06'.split()),'P2 Windows placement')
    p3={'10.0'+str(i) for i in range(1,8)}
    check(p3=={r[0] for r in items if r[2]=='P3'}=={r[0] for r in items if '[P3](P3.md)' in r[7]} and
          all(r[5]=='TEST_GECTI' and r[8].startswith('P3 ·') for r in items if r[0] in p3),'P3 scope')
    check(any(r[0]=='10.07' and r[6]=='BEKLIYOR' and 'altyapısı' in r[8] for r in items),'No participant acceptance')
    reviewed.update(p3-{'10.02','10.04'})
    w3=json.loads((d/'P3_WINDOWS.json').read_bytes())
    check(sha256(json.dumps(w3,sort_keys=True,ensure_ascii=False).encode('utf8')).hexdigest()=='2bc177a8c5e7682c6619a2c33bc5d3c4a62c61cecefe61643488297e2469b526'
          and 'P3_AUTO_READY' in contents,'P3 Windows confirmation boundary')
    check({r[0] for r in items if 'P3_WINDOWS.json' in r[7]}=={'10.01'},'P3 Windows placement')
    p4=set('03.01 03.02 03.03 03.04 03.05 03.06 03.07 03.08 04.02 07.01 07.02 07.03 07.04 07.05 07.06 07.07 07.08'.split())
    check(p4=={r[0] for r in items if r[2]=='P4'}=={r[0] for r in items if '[P4](P4.md)' in r[7]} and
          all(r[5]=='TEST_GECTI' and r[8].startswith('P4 ·') for r in items if r[0] in p4),'P4 scope')
    reviewed.update(p4-{'03.02','03.04','03.06','07.04','07.05','07.08'})
    observed16=set('08.01 08.02 08.05 08.07 08.09 01.01 01.03 01.08'.split())
    check({r[0] for r in items if 'P1_6_WINDOWS.json' in r[7]}==
          {r[0] for r in items if '[P1.6 Windows](P1_6_WINDOWS.json)' in r[7]}==observed16,'P1.6 placement')
    check({r[0] for r in items if '[P1.7 FINAL](P1_7.md)' in r[7]}==p1 and
          {r[0] for r in items if 'P2_HANDOFF.md' in r[7]}=={'01.01','01.03','01.08','12.03'} and
          {r[0] for r in items if r[5]=='TEST_GECTI' and r[4]!='Korunan'}==reviewed and
          all('P1.7' in r[8] for r in items if r[0] in p1),'P1.7 reviewed coverage')
    work=json.loads((d/'implementation-queue.json').read_text(encoding='utf8'))['development']
    check(work['order']==['P1.7 FINAL','P2','P3','P4','P5','P6','P7'] and work['next']=='Scientific core and process balances before P5' and
          work['track']==work['order'][3] and work['fixPolicy']=='same delivery','Seven delivery order')
    p15=set('08.01 08.02 08.03 08.04 08.05 08.06 08.07 08.09 08.10 09.05 01.01 01.03 01.08 12.03'.split())
    check({r[0] for r in items if 'P1_4_WINDOWS.json' in r[7]}=={'08.02','08.05','08.09'},'P1.4 confirmation placement')
    check({r[0] for r in items if 'P1_5.md' in r[7]}==p15 and all(r[5]==expected(r[0]) for r in items if r[0] in p15),
          'P1.5 coverage or unreviewed closure')
    p16=set('08.01 08.02 08.03 08.04 08.05 08.06 08.07 08.09 08.10 09.05 01.01 01.08 12.03'.split())
    check({r[0] for r in items if '[P1.5 Windows](P1_5_WINDOWS.json)' in r[7]}==
          {r[0] for r in items if 'P1_5_WINDOWS.json' in r[7]}=={'08.02','08.05','08.09'},'P1.5 confirmation placement')
    check({r[0] for r in items if '[P1.6](P1_6.md)' in r[7]}==p16 and
          all(r[5]==expected(r[0]) and 'P1.6' in r[8] for r in items if r[0] in p16),'P1.6 coverage or unreviewed closure')
    for ident,name,package,origin,baseline,tech,ext,ref,residual,test in items:
        check(re.match(r'^P(0[1-9]|1[0-2]) · ',origin) and tech in ('ACIK','KISMI','TEST_GECTI','UYGULANMAZ')
              and ext in ('GEREKMIYOR','BEKLIYOR','DOGRULANDI','REDDEDILDI'),'Unknown scope state '+ident)
        for work in re.findall(r'[BEFR]\d\d\.\d\d',origin):
            check(work in legacy,'Missing historical reference '+work)
        if ident in ('10.02','10.04'):check(baseline=='Korunan' and 'PR43R' in ref,'Missing Academy regression')
        if baseline=='Korunan':check(tech=='TEST_GECTI' and 'Kilit' in residual,'Lost regression '+ident)
        if ident in ('08.01','08.04','08.05','08.06','08.07','09.05','12.03'):
            check('P1_2.md' in ref and tech==expected(ident),'Unreviewed P1 boundary '+ident)
        if ident in ('08.01','08.02','08.03','08.04','08.05','08.06','08.07','08.09','09.05','12.03'):
            check('P1_3.md' in ref and tech==expected(ident),'Missing map evidence or unreviewed closure '+ident)
        if ident in ('08.02','08.05','08.07','08.09'):
            check('P1_3_WINDOWS.json' in ref,'Missing P1.3 Windows observation '+ident)
        if ident in ('08.01','08.02','08.03','08.04','08.05','08.06','08.07','08.09','08.10','09.05','12.03'):
            check('P1_4.md' in ref and tech==expected(ident),'Missing network evidence or unreviewed closure '+ident)
        if ident in ('08.05','08.06','01.08','12.03','12.04'):check('PR43S' in ref,'Missing delivery evidence')
        check(len(residual)>20 and len(test)>20 and '](' in ref,'Unexplained goal '+ident)
    for path in re.findall(r'\]\(([^)]+)\)',contents):
        if not path.startswith('https://'):
            check((d/path.split('#')[0]).is_file(),'Broken local evidence link')
    for doc in (base/'AGENTS.md',base/'ROADMAP.md',d/'DELIVERY_12.md',d/'APEX_V2.md'):
        check('V31_SCOPE.md' in doc.read_text(encoding='utf8'),'Scope link missing '+doc.name)
    return {'goals':98,'groups':7,'historical':140,'protected':21,'pendingExternal':len(PENDING),
            'byStatus':dict(Counter(r[5] for r in items)),'byPackage':dict(Counter(r[2] for r in items)),
            'manifest':stable('|'.join(r) for r in items),'status':'PASS'}

if __name__=='__main__': print(json.dumps(inspect_scope(),sort_keys=True))
