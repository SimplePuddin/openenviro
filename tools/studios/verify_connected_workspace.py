#!/usr/bin/env python3
"""Replay actual browser downloads in independent Python; bind to exact clean source."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'tools/facility'))
from connected_material import preview_connected
from verify_connected_material import oracle
from verify_network import clean_source_identity, compare

NAMES = [
    'Offline empty start requires an explicit primary routing',
    'Blank network has no implicit ownership, performance or destination',
    'Manual single-facility form matches independent mass oracle',
    'Structural edits invalidate output and never silently reassign a removed target',
    'Synthetic connected example matches two-facility conserved vector oracle',
    'Missing is not zero; decimal comma and explicit zero replay correctly',
    'Actual downloaded primary plan, network plan and report replay exactly',
    'Actual network plan import requires explicit recalculation',
    'Tampered plan refused while the valid draft remains recoverable',
    'Three languages, three viewports and minimum 44 px controls',
    'Primary routing or archive replacement invalidates the entire connected draft',
    'No runtime exceptions or HTTP requests',
]
DOWNLOADS = ('openenviro-material-routing.plan.json', 'openenviro-connected-material.plan.json', 'openenviro-connected-material.report.json')
ORACLE = {'feeds':[65,29], 'boundaryWet':[34.5,41,24.5], 'terminal':[100,32,68], 'application':'NOT_APPLIED'}

def require(ok, message):
    if not ok:
        raise ValueError(message)

def read(path, limit):
    require(path.is_file() and not path.is_symlink() and 0 < path.stat().st_size <= limit, 'Missing or oversized evidence: '+path.name)
    with path.open('rb') as f:
        raw = f.read(limit+1)
    require(0 < len(raw) <= limit, 'Evidence exceeded bound')
    return raw

def identity(raw):
    return {'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw)}

def verify_downloads(archive, routing, plan, report):
    fresh = preview_connected(archive, routing, plan)
    actual = json.loads(report)
    oracle(fresh, [65,29], {'DISPOSAL':34.5,'OTHER_BOUNDARY':41,'UNRESOLVED':24.5})
    count = compare(fresh, actual)
    require(count >= 500, 'Incomplete numeric comparison')
    require(fresh['basis']['archiveSha256']==identity(archive)['sha256'] and fresh['basis']['routingPlanSha256']==identity(routing)['sha256'] and fresh['connectedPlanSha256']==identity(plan)['sha256'], 'Exact input binding differs')
    return count

def verify(html, browser_dir):
    lab = read(html, 1048576)
    b = json.loads(read(browser_dir/'report.json', 65536))
    require(b.get('status')=='PASS' and b.get('scope')=='CONNECTED_MATERIAL_WORKSPACE_FILE_OFFLINE' and b.get('checkNames')==NAMES and b.get('checks')==len(NAMES) and b.get('labSha256')==identity(lab)['sha256'] and b.get('externalRequests')==b.get('uncaughtExceptions')==0 and b.get('oracle')==ORACLE, 'Incomplete or mismatched actual browser evidence')
    require(isinstance(b.get('browser'),str) and b['browser'] and b.get('transport') in ('pipe','websocket'), 'Browser identity missing')
    layout = b.get('layout',[])
    require(len(layout)==9, 'Incomplete connected editor layout')
    for item,(lang,width) in zip(layout,[(l,w) for l in ('en','de','tr') for w in (320,768,1280)]):
        require(item['language']==lang and item['width']==item['innerWidth']==width and type(item['clientWidth']) is int and type(item['scrollWidth']) is int and 0<item['scrollWidth']<=item['clientWidth']<=width and item['visibleControls']>=20 and item['minTouchHeight']>=44, 'Layout evidence differs')
    require(not (browser_dir/'downloads').is_symlink(), 'Linked download directory')
    data = [read(browser_dir/'downloads'/name, limit) for name,limit in zip(DOWNLOADS,(524288,524288,4194304))]
    ids = dict(zip(DOWNLOADS,map(identity,data)))
    require(b.get('downloads')==ids,'Actual downloads differ from browser evidence')
    archive = read(ROOT/'data/material/material-analytic.openenviro',1048576)
    count = verify_downloads(archive,*data)
    commit,tree=clean_source_identity()
    return {'status':'PASS','scope':'CONNECTED_WORKSPACE_BROWSER_DOWNLOAD_PYTHON_REPLAY','commit':commit,'tree':tree,'html':identity(lab),'downloads':ids,'numericFields':count,'oracle':ORACLE,'externalAcceptance':'NOT_ESTABLISHED'}

def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--html',type=Path,required=True);ap.add_argument('--browser-dir',type=Path,required=True);ap.add_argument('--out',type=Path,required=True);a=ap.parse_args()
    require(not a.out.resolve().is_relative_to(ROOT),'Output must be outside checkout')
    result=verify(a.html,a.browser_dir)
    with a.out.open('x',encoding='utf-8') as f: json.dump(result,f,indent=2,sort_keys=True,allow_nan=False);f.write('\n')
    print(json.dumps(result,sort_keys=True,allow_nan=False))
if __name__=='__main__':main()
