"""Validate the additive live Studio report; not a substitute for real browser execution."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re

CHECKS=['mass-balance','invalid-refused','read-only-preview','same-owner-commit','undo-redo','reopen-same-revision','three-locales-expert-layouts','offline-studio']
IMAGES=['live-studio-preview-desktop.png','live-studio-expert-mobile-tr.png','live-studio-expert-desktop-de.png']
def need(ok, message):
    if not ok: raise ValueError(message)
def number(v):
    return type(v) in (int,float) and math.isfinite(v)
def verify(report, folder, tree, shell):
    need(re.fullmatch(r'[0-9a-f]{64}',tree) and re.fullmatch(r'[0-9a-f]{32}',shell),'Invalid expected identities')
    need(report.get('schemaVersion')==1 and report.get('scope')=='LIVE_CITY_STUDIO_SCRIPTED_TASKS' and report.get('status')=='PASS' and report.get('sourceTree')==tree and report.get('shell')==shell,'Studio identity or status differs')
    need(report.get('checks')==CHECKS,'Incomplete Studio task inventory')
    layouts=report['layouts'];need(len(layouts)==9,'Incomplete Studio layouts')
    for r,(lang,width) in zip(layouts,[(l,w) for l in ('en','tr','de') for w in (320,768,1280)]):
        need(r['language']==lang and r['width']==width and all(number(r[k]) for k in ('left','right','scrollWidth','clientWidth','minHeight','controls','outside')),'Layout identity/measurement differs')
        need(0<r['scrollWidth']<=r['clientWidth']+1<=width+1 and r['left']>=-1 and r['right']<=width+1 and r['minHeight']>=44 and r['controls']>=7 and r['outside']==0,'Studio reflow or target failure')
    need(type(report['initialRevision']) is int and report['initialRevision']>=0 and report['finalRevision']==report['initialRevision']+3,'Studio revision sequence differs')
    for k in ('generated','beforeLandfill','proposalLandfill','expectedLandfill','afterLandfill','targetPercent','compostPercent','rejectPercent'):
        need(number(report[k]) and report[k]>=0,'Invalid engineering evidence: '+k)
    need(report['targetPercent'] in (25,40) and all(report[k]<=100 for k in ('compostPercent','rejectPercent')) and report['beforeLandfill']<=report['generated'],'Invalid flow boundary')
    expected=report['generated']*(1-report['targetPercent']/100)*(1-report['compostPercent']/100*(1-report['rejectPercent']/100))
    for k in ('proposalLandfill','expectedLandfill','afterLandfill'):
        need(math.isclose(report[k],expected,rel_tol=1e-9,abs_tol=1e-9),'Independent mass oracle mismatch: '+k)
    images=report['screenshots'];need([r['name'] for r in images]==IMAGES,'Missing exact screenshot inventory')
    for r in images:
        p=folder/r['name'];need(p.is_file() and not p.is_symlink() and 1000<p.stat().st_size<=8*1024*1024,'Missing screenshot')
        b=p.read_bytes();need(b[:8]==b'\x89PNG\r\n\x1a\n' and hashlib.sha256(b).hexdigest()==r['sha256'],'Screenshot identity mismatch')
    return True

def main():
    p=argparse.ArgumentParser();p.add_argument('--report',type=Path,required=True);p.add_argument('--tree',required=True);p.add_argument('--shell',type=Path,required=True);a=p.parse_args()
    need(a.report.is_file() and not a.report.is_symlink() and a.report.stat().st_size<65536,'Missing or oversized Studio report')
    verify(json.loads(a.report.read_text(encoding='utf-8')),a.report.parent,a.tree,json.loads(a.shell.read_text(encoding='utf-8'))['version']);print('LIVE CITY STUDIO EVIDENCE PASS: 8 tasks, 9 layouts, 3 screenshots')
if __name__=='__main__':main()
