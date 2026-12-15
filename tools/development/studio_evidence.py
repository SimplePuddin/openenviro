"""Validate the additive live Studio report; not a substitute for real browser execution."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import re

CHECKS=['mass-balance','invalid-refused','read-only-preview','same-owner-commit','undo-redo','reopen-same-revision','three-locales-expert-layouts','offline-studio']
STUDY_CHECKS=['linked-city-inputs','save-incomplete-study','study-open-read-only','screen-allocation-draft-only','offline-study-reopen']
FACILITY_CHECKS=['facility-blank-refusal','facility-cost-read-only','facility-profile-saved','facility-profile-export','facility-infeasible-clears-result','facility-three-locales-layouts','facility-offline-replay','facility-offline-export']
IMAGES=['live-studio-preview-desktop.png','live-studio-expert-mobile-tr.png','live-studio-studies-mobile-tr.png','live-studio-facility-mobile-tr.png','live-studio-expert-desktop-de.png','live-studio-studies-desktop-de.png','live-studio-facility-desktop-de.png']
CITY_FIELDS=['oe-studio-annualPopulationGrowth', 'oe-studio-annualWasteRateGrowth', 'oe-studio-basePopulation', 'oe-studio-baseWasteRate', 'oe-studio-baseYear', 'oe-studio-compostFractionOfResidual', 'oe-studio-compostRejectFraction', 'oe-studio-daysInYear', 'oe-studio-designYear', 'oe-studio-endYear', 'oe-studio-recyclingFraction', 'oe-studio-startYear']
FACILITY_FIELDS=['oe-facility-budget', 'oe-facility-directCapacity', 'oe-facility-directCapital', 'oe-facility-directFixed', 'oe-facility-directKm', 'oe-facility-directVariable', 'oe-facility-discount', 'oe-facility-freight', 'oe-facility-landfill', 'oe-facility-price', 'oe-facility-sortCapacity', 'oe-facility-sortCapital', 'oe-facility-sortFixed', 'oe-facility-sortKm', 'oe-facility-sortVariable', 'oe-facility-years', 'oe-facility-yield']
def need(ok, message):
    if not ok: raise ValueError(message)
def number(v):
    return type(v) in (int,float) and math.isfinite(v)
def verify(report, folder, tree, shell):
    need(re.fullmatch(r'[0-9a-f]{64}',tree) and re.fullmatch(r'[0-9a-f]{32}',shell),'Invalid expected identities')
    need(report.get('schemaVersion')==1 and report.get('scope')=='LIVE_CITY_STUDIO_SCRIPTED_TASKS' and report.get('status')=='PASS' and report.get('sourceTree')==tree and report.get('shell')==shell,'Studio identity or status differs')
    need(report.get('checks')==CHECKS,'Incomplete Studio task inventory')
    need(report.get('studyChecks')==STUDY_CHECKS,'Incomplete saved study task inventory')
    need(report.get('facilityChecks')==FACILITY_CHECKS,'Incomplete facility task inventory')
    sets=report.get('fieldSets')
    need(isinstance(sets,list) and len(sets)==3,'Missing scoped field inventory')
    for actual,lang in zip(sets,('en','tr','de')):
        need(actual=={'language':lang,'city':CITY_FIELDS,'facility':FACILITY_FIELDS},'City/facility field identity differs: '+lang)
    for name in ('layouts','studyLayouts','facilityLayouts'):
        layouts=report[name];need(len(layouts)==9,'Incomplete Studio layouts: '+name)
        for r,(lang,width) in zip(layouts,[(l,w) for l in ('en','tr','de') for w in (320,768,1280)]):
            need(r['language']==lang and r['width']==width and all(number(r[k]) for k in ('left','right','scrollWidth','clientWidth','minHeight','controls','outside')),'Layout identity/measurement differs')
            need(0<r['scrollWidth']<=r['clientWidth']+1<=width+1 and r['left']>=-1 and r['right']<=width+1 and r['minHeight']>=44 and r['controls']>=(30 if name=='facilityLayouts' else 27 if name=='studyLayouts' else 7) and r['outside']==0,'Studio reflow or target failure')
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
    verify_facility(report['facility'],report['generated']/days,days,report['initialRevision'])
    f=report['facility']
    profiles=[]
    for name,key in [('facility-transfer.json','transferSha256'),('facility-transfer-offline.json','offlineTransferSha256')]:
        path=folder/name;need(path.is_file() and not path.is_symlink() and 0<path.stat().st_size<=240000,'Missing portable profile')
        raw=path.read_bytes();need(hashlib.sha256(raw).hexdigest()==f[key],'Portable profile byte identity')
        profile=json.loads(raw);need(set(profile)=={'schemaVersion','base','draft'} and profile['schemaVersion']==1 and profile['draft']==f['assumptions'] and profile['base']['revision']==report['initialRevision'],'Portable profile basis')
        profiles.append(raw)
    need(profiles[0]==profiles[1],'Offline portable profile changed')

    images=report['screenshots'];need([r['name'] for r in images]==IMAGES,'Missing exact screenshot inventory')
    for r in images:
        p=folder/r['name'];need(p.is_file() and not p.is_symlink() and 1000<p.stat().st_size<=8*1024*1024,'Missing screenshot')
        b=p.read_bytes();need(b[:8]==b'\x89PNG\r\n\x1a\n' and hashlib.sha256(b).hexdigest()==r['sha256'],'Screenshot identity mismatch')
    return True

def verify_facility(f,daily,days,revision):
    need(f['ownerUnchanged'] is True and f['revision']==f['offlineRevision']==revision,'Facility changed owner or base')
    need(re.fullmatch(r'[0-9a-f]{64}',f['storageSha256']) is not None and f['storageSha256']==f['offlineStorageSha256'],'Facility profile storage identity differs')
    assumptions=f['assumptions'];need(assumptions['kind']=='synthetic' and assumptions['source']=='OpenEnviro screening example (not measured)','Facility fixture provenance differs')
    capacity=str(math.ceil(daily)+1)
    expected={'directCapacity':capacity,'sortCapacity':capacity,'directCapital':'10000','sortCapital':'300000','directFixed':'10000','sortFixed':'40000','directVariable':'60','sortVariable':'40','directKm':'20','sortKm':'10','freight':'0.12','yield':'60','price':'25','budget':'1000000','landfill':str(math.ceil(daily*.71)),'years':'10','discount':'4'}
    need(assumptions['raw']==expected,'Facility fixture assumptions changed')
    n={k:float(v) for k,v in expected.items()};plans=[]
    for j in range(21):
        sorting=daily*j/20;direct=daily-sorting;product=sorting*n['yield']/100;landfill=daily-product
        capital=(n['directCapital'] if direct>0 else 0)+(n['sortCapital'] if sorting>0 else 0)
        if direct>n['directCapacity'] or sorting>n['sortCapacity'] or landfill>n['landfill'] or capital>n['budget']:continue
        opex=(n['directFixed'] if direct>0 else 0)+(n['sortFixed'] if sorting>0 else 0)+days*(direct*n['directVariable']+sorting*n['sortVariable']+n['freight']*(direct*n['directKm']+sorting*n['sortKm']))
        sales=days*product*n['price'];cost=capital+sum((opex-sales)/(1+n['discount']/100)**i for i in range(1,int(n['years'])+1))
        plans.append((cost,{'direct':direct,'sorting':sorting,'product':product,'landfill':landfill,'capital':capital,'opex':opex,'sales':sales}))
    r=f['result'];need(r==f['offlineResult'] and r['status']=='FEASIBLE' and r['enumerated']==21 and r['feasible']==len(plans) and re.fullmatch(r'[0-9a-f]{64}',r['sha']) is not None,'Facility search or offline replay differs')
    need(bool(plans),'Fixture has no feasible solution');cost,metrics=min(plans,key=lambda x:x[0])
    need(number(r['cost']) and math.isclose(r['cost'],cost,rel_tol=1e-9,abs_tol=1e-9),'Facility minimum net cost differs')
    need(set(r['metrics'])==set(metrics),'Incomplete facility results')
    for k,v in metrics.items():need(number(r['metrics'][k]) and math.isclose(r['metrics'][k],v,rel_tol=1e-9,abs_tol=1e-9),'Independent facility oracle mismatch: '+k)

def main():
    p=argparse.ArgumentParser();p.add_argument('--report',type=Path,required=True);p.add_argument('--tree',required=True);p.add_argument('--shell',type=Path,required=True);a=p.parse_args()
    need(a.report.is_file() and not a.report.is_symlink() and a.report.stat().st_size<65536,'Missing or oversized Studio report')
    verify(json.loads(a.report.read_text(encoding='utf-8')),a.report.parent,a.tree,json.loads(a.shell.read_text(encoding='utf-8'))['version']);print('LIVE CITY STUDIO EVIDENCE PASS: 8 original + 5 study + 8 facility tasks, 27 layouts, 7 screenshots')
if __name__=='__main__':main()
