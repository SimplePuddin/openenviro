"""Validate the additive live Studio report; not a substitute for real browser execution."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re

CHECKS=['mass-balance','invalid-refused','read-only-preview','same-owner-commit','undo-redo','reopen-same-revision','three-locales-expert-layouts','offline-studio']
STUDY_CHECKS=['linked-city-inputs','save-incomplete-study','study-open-read-only','screen-allocation-draft-only','offline-study-reopen']
IMAGES=['live-studio-preview-desktop.png','live-studio-expert-mobile-tr.png','live-studio-studies-mobile-tr.png','live-studio-expert-desktop-de.png','live-studio-studies-desktop-de.png']
def need(ok, message):
    if not ok: raise ValueError(message)
def number(v):
    return type(v) in (int,float) and math.isfinite(v)
def verify(report, folder, tree, shell):
    need(re.fullmatch(r'[0-9a-f]{64}',tree) and re.fullmatch(r'[0-9a-f]{32}',shell),'Invalid expected identities')
    need(report.get('schemaVersion')==1 and report.get('scope')=='LIVE_CITY_STUDIO_SCRIPTED_TASKS' and report.get('status')=='PASS' and report.get('sourceTree')==tree and report.get('shell')==shell,'Studio identity or status differs')
    need(report.get('checks')==CHECKS,'Incomplete Studio task inventory')
    need(report.get('studyChecks')==STUDY_CHECKS,'Incomplete saved study task inventory')
    for name in ('layouts','studyLayouts'):
        layouts=report[name];need(len(layouts)==9,'Incomplete Studio layouts: '+name)
        for r,(lang,width) in zip(layouts,[(l,w) for l in ('en','tr','de') for w in (320,768,1280)]):
            need(r['language']==lang and r['width']==width and all(number(r[k]) for k in ('left','right','scrollWidth','clientWidth','minHeight','controls','outside')),'Layout identity/measurement differs')
            need(0<r['scrollWidth']<=r['clientWidth']+1<=width+1 and r['left']>=-1 and r['right']<=width+1 and r['minHeight']>=44 and r['controls']>=(27 if name=='studyLayouts' else 7) and r['outside']==0,'Studio reflow or target failure')
            need(width!=1280 or r['right']-r['left']>=1000,'Desktop Studio still constrained')
    need(type(report['initialRevision']) is int and report['initialRevision']>=0 and report['finalRevision']==report['initialRevision']+3,'Studio revision sequence differs')
    for k in ('generated','beforeLandfill','proposalLandfill','expectedLandfill','afterLandfill','targetPercent','compostPercent','rejectPercent'):
        need(number(report[k]) and report[k]>=0,'Invalid engineering evidence: '+k)
    need(report['targetPercent'] in (25,40) and all(report[k]<=100 for k in ('compostPercent','rejectPercent')) and report['beforeLandfill']<=report['generated'],'Invalid flow boundary')
    expected=report['generated']*(1-report['targetPercent']/100)*(1-report['compostPercent']/100*(1-report['rejectPercent']/100))
    for k in ('proposalLandfill','expectedLandfill','afterLandfill'):
        need(math.isclose(report[k],expected,rel_tol=1e-9,abs_tol=1e-9),'Independent mass oracle mismatch: '+k)
    study=report['study']
    need(study['name']=='Incomplete study A' and study['missing']=='' and study['baseUnchanged'] is True and study['offlineUnchanged'] is True,'Incomplete study recovery evidence')
    need(all(type(study[k]) is int and study[k]==report['initialRevision'] for k in ('baseRevision','reopenRevision','offlineRevision')),'Study changed live owner revision')
    need(re.fullmatch(r'[0-9a-f]{64}',study['storageSha256']) is not None and study['storageSha256']==study['offlineStorageSha256'],'Offline study storage identity differs')
    linked=study['linked'];days=linked['days'];initial=linked['initialPercent']
    need(type(days) is int and 1<=days<=366 and number(initial) and 0<=initial<=100,'Invalid linked input basis')
    for which,percent,landfill in [('before',initial,report['beforeLandfill']),('after',report['targetPercent'],report['afterLandfill'])]:
        row=linked[which];daily=report['generated']/days
        for k,value in [('fleet',daily),('compost',daily*(1-percent/100)*report['compostPercent']/100),('landfill',landfill)]:
            need(number(row[k]) and math.isclose(row[k],value,rel_tol=1e-9,abs_tol=1e-9),'Linked model input mismatch: '+k)
    screening=study['screening'];need(type(screening['percent']) is int and screening['percent']==screening['usedDraft']==50 and screening['liveRevision']==report['initialRevision'],'Screening proposal or live revision differs')
    factor=report['generated']*(1-report['compostPercent']/100*(1-report['rejectPercent']/100))
    for k,value in [('ceiling',factor*.505),('annualLandfill',factor*.5),('priorLandfill',factor*.51)]:
        need(number(screening[k]) and math.isclose(screening[k],value,rel_tol=1e-9,abs_tol=1e-9),'Independent screening oracle mismatch: '+k)
    need(screening['annualLandfill']<=screening['ceiling']<screening['priorLandfill'],'Screening boundary not minimal')
    images=report['screenshots'];need([r['name'] for r in images]==IMAGES,'Missing exact screenshot inventory')
    for r in images:
        p=folder/r['name'];need(p.is_file() and not p.is_symlink() and 1000<p.stat().st_size<=8*1024*1024,'Missing screenshot')
        b=p.read_bytes();need(b[:8]==b'\x89PNG\r\n\x1a\n' and hashlib.sha256(b).hexdigest()==r['sha256'],'Screenshot identity mismatch')
    return True

def main():
    p=argparse.ArgumentParser();p.add_argument('--report',type=Path,required=True);p.add_argument('--tree',required=True);p.add_argument('--shell',type=Path,required=True);a=p.parse_args()
    need(a.report.is_file() and not a.report.is_symlink() and a.report.stat().st_size<65536,'Missing or oversized Studio report')
    verify(json.loads(a.report.read_text(encoding='utf-8')),a.report.parent,a.tree,json.loads(a.shell.read_text(encoding='utf-8'))['version']);print('LIVE CITY STUDIO EVIDENCE PASS: 8 original + 5 study tasks, 18 layouts, 5 screenshots')
if __name__=='__main__':main()
