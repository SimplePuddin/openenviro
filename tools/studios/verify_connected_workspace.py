#!/usr/bin/env python3
"""Replay actual browser downloads in independent Python; bind to exact clean source."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'tools/facility'))
from connected_material import preview_connected, shared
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
    'Study capacity alternative, explicit selection and undo/redo match hand oracle',
    'Original downloads and fresh-page study replay preserve exact identity and refuse tampering',
    'Study numerical underflow rejected',
    'Study responsive contract in three languages and three viewports',
    'No runtime exceptions or HTTP requests',
]
DOWNLOADS = ('openenviro-material-routing.plan.json', 'openenviro-connected-material.plan.json', 'openenviro-connected-material.report.json')
STUDY_DOWNLOADS = ('study-source.openenviro', 'study-routing.plan.json', 'study-connected.plan.json', 'study-v1.json')
STUDY_LIMITS = (1048576, 524288, 524288, 16384)
STUDY_ORACLE = {'feeds':[65,29], 'boundaryWet':[44,46,10], 'terminal':[100,32,68], 'application':'NOT_APPLIED'}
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

def verify_study(archive, routing, plan, sidecar):
    # This is the scripted browser's fixed, independently specified study task,
    # not a verifier for arbitrary engineering studies. Keep every original byte.
    fixture = ROOT/'data/material'
    require(archive == read(fixture/'material-analytic.openenviro',1048576), 'Study archive bytes differ')
    require(routing == read(fixture/'routing-analytic.plan.json',524288), 'Study routing bytes differ')
    initial = read(fixture/'connected-mrf-analytic.plan.json',524288)
    baseline = preview_connected(archive,routing,initial)
    oracle(baseline,[65,29],{'DISPOSAL':34.5,'OTHER_BOUNDARY':41,'UNRESOLVED':24.5})
    expected = shared.read_json(initial)
    expected['facilities'][1]['stages'][0]['capacityTonnesPerHour'] = 2.9
    selected = shared.read_json(plan)
    # The change must be exactly the one specified capacity; no other input drift.
    require(selected == expected, 'Study plan changed more than the specified capacity')
    compare(expected,selected)  # Also rejects booleans masquerading as numbers.
    result = preview_connected(archive,routing,plan)
    oracle(result,[65,29],{'DISPOSAL':44,'OTHER_BOUNDARY':46,'UNRESOLVED':10})
    require(baseline['facilities'][1]['capacityBypassWetMass']==14.5 and result['facilities'][1]['capacityBypassWetMass']==0,'Study capacity bypass differs')
    expected_side = {
        'schema':'openenviro-connected-study-v1','scope':'SELECTED_DESIGN_DAY_OPTION',
        'projectId':result['projectBasis']['projectId'],
        'archiveProjectRevision':result['projectBasis']['projectRevision'],
        'studyId':'study-'+identity(initial)['sha256'][:32], 'studySequence':3,
        'inputs':{'archiveSha256':identity(archive)['sha256'],
                  'routingPlanSha256':identity(routing)['sha256'],
                  'connectedPlanSha256':identity(plan)['sha256']},
        'models':{'material':result['projectBasis']['materialModelFingerprint'],
                  'mrf':result['basis']['mrfProjectFingerprint'],
                  'adapter':'connected-material-preview-v1.1'},
        'decision':'SELECTED','application':'NOT_APPLIED','authenticity':'NOT_ESTABLISHED',
    }
    record = shared.read_json(sidecar)
    require(record == expected_side and type(record['studySequence']) is int and type(record['archiveProjectRevision']) is int,'Study sidecar differs from independent replay')
    require(result['basis']['archiveSha256']==expected_side['inputs']['archiveSha256'] and result['basis']['routingPlanSha256']==expected_side['inputs']['routingPlanSha256'] and result['connectedPlanSha256']==expected_side['inputs']['connectedPlanSha256'],'Study exact input binding differs')
    return {'downloads':dict(zip(STUDY_DOWNLOADS,map(identity,(archive,routing,plan,sidecar)))),
            'oracle':STUDY_ORACLE,'studyId':record['studyId'],'studySequence':record['studySequence'],
            'decision':record['decision'],'application':record['application'],'authenticity':record['authenticity']}

def verify_browser_contract(lab, b):
    require(b.get('status')=='PASS' and b.get('scope')=='CONNECTED_MATERIAL_WORKSPACE_FILE_OFFLINE' and b.get('checkNames')==NAMES and b.get('checks')==len(NAMES) and b.get('labSha256')==identity(lab)['sha256'] and b.get('externalRequests')==b.get('uncaughtExceptions')==0 and b.get('oracle')==ORACLE, 'Incomplete or mismatched actual browser evidence')
    require(isinstance(b.get('browser'),str) and b['browser'] and b.get('transport') in ('pipe','websocket'), 'Browser identity missing')
    layout = b.get('layout',[])
    require(len(layout)==9, 'Incomplete connected editor layout')
    for item,(lang,width) in zip(layout,[(l,w) for l in ('en','de','tr') for w in (320,768,1280)]):
        require(item['language']==lang and item['width']==item['innerWidth']==width and type(item['clientWidth']) is int and type(item['scrollWidth']) is int and 0<item['scrollWidth']<=item['clientWidth']<=width and item['visibleControls']>=20 and item['minTouchHeight']>=44, 'Layout evidence differs')

def verify(html, browser_dir):
    commit,tree=clean_source_identity()
    lab = read(html, 1048576)
    b = json.loads(read(browser_dir/'report.json', 65536))
    verify_browser_contract(lab,b)
    require(not (browser_dir/'downloads').is_symlink(), 'Linked download directory')
    data = [read(browser_dir/'downloads'/name, limit) for name,limit in zip(DOWNLOADS,(524288,524288,4194304))]
    ids = dict(zip(DOWNLOADS,map(identity,data)))
    require(b.get('downloads')==ids,'Actual downloads differ from browser evidence')
    archive = read(ROOT/'data/material/material-analytic.openenviro',1048576)
    count = verify_downloads(archive,*data)
    study_data = [read(browser_dir/'downloads'/name,limit) for name,limit in zip(STUDY_DOWNLOADS,STUDY_LIMITS)]
    study = verify_study(*study_data)
    require(clean_source_identity()==(commit,tree),'Source changed during replay')
    return {'status':'PASS','scope':'CONNECTED_WORKSPACE_BROWSER_DOWNLOAD_PYTHON_REPLAY','commit':commit,'tree':tree,'html':identity(lab),'downloads':ids,'numericFields':count,'oracle':ORACLE,'study':study,'externalAcceptance':'NOT_ESTABLISHED'}

def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--html',type=Path,required=True);ap.add_argument('--browser-dir',type=Path,required=True);ap.add_argument('--out',type=Path,required=True);a=ap.parse_args()
    require(not a.out.resolve().is_relative_to(ROOT),'Output must be outside checkout')
    result=verify(a.html,a.browser_dir)
    with a.out.open('x',encoding='utf-8') as f: json.dump(result,f,indent=2,sort_keys=True,allow_nan=False);f.write('\n')
    print(json.dumps(result,sort_keys=True,allow_nan=False))
if __name__=='__main__':main()
