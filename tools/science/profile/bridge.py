"""Read-only bridge from live Studio profiles to the annual scientific study.
The Studio's bundled disposal costs are never added to scientific storage fees.
"""
from pathlib import Path
from copy import deepcopy
import base64
import hashlib
import subprocess
import sys
import json
from html import escape
from tempfile import TemporaryDirectory

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'study'))
from bounds import ROOT,need,fields,num,integer,parse,read,encode,sha

PROFILE_MAX=240000
STUDY=HERE.parent/'study'
PROFILE_KEYS='directCapacity sortCapacity directCapital sortCapital directFixed sortFixed directVariable sortVariable directKm sortKm freight yield price budget landfill years discount'.split()
REVIEW_KEYS='schema profileSha256 archiveSha256 acknowledged source priceMultiplier priceBasisNote costBasisNote directProcessEURt sortProcessEURt storedEURt gridPrice gridKgCO2e freightKgCO2e sortGridKWh sortWaterM3 sortCO2Kg prices site geo shocks'


def digest(raw):return hashlib.sha256(raw).hexdigest()


def bounded_file(path,limit):
    with Path(path).open('rb') as f:raw=f.read(limit+1)
    need(0<len(raw)<=limit,'input byte limit');return raw


def capture(raw,archive=None):
    from study_host import archive_context,projection,MAX_ARCHIVE
    need(type(raw) is bytes and 0<len(raw)<=PROFILE_MAX,'profile byte limit')
    original=parse(raw,PROFILE_MAX)
    op=subprocess.run(['node','--import','./tools/connect/deny_net.mjs',str(HERE/'capture.mjs')],input=raw,cwd=ROOT,capture_output=True,timeout=90)
    need(op.returncode==0,'Studio profile refused: '+op.stderr.decode('utf8','replace')[:500])
    data=parse(op.stdout,2*1024*1024)
    need(data['profile']==original,'profile normalization changed its content')
    need(original['draft']['kind']=='synthetic','PR42 scientific study currently accepts explicitly synthetic facility assumptions only')
    archive=base64.b64decode(''.join(data['archive']),validate=True) if archive is None else archive
    need(type(archive) is bytes and len(archive)<=MAX_ARCHIVE,'archive byte limit')
    ctx=archive_context(archive)
    need(ctx['document']==original['base'],'profile and archive differ; export the same applied city revision')
    years=projection(ctx)
    return dict(profile=original,numbers=data['numbers'],archive=archive,years=years,profileSha256=digest(raw),archiveSha256=digest(archive))


def template(c):
    n=c['numbers'];p=c['profile'];years=c['years'];first=years[0]['year'];last=years[-1]['year'];design=p['base']['parameters']['designYear']['value']
    old=read(STUDY/'network.json');site=read(STUDY/'site.json');prices=deepcopy(old['prices'])
    prices.update(priceYear=first,purchaseIndex=[1]*len(years),renewalYear=min(13,len(years)))
    for k in ('productEURt','storedEURt'):del prices[k]
    geo=deepcopy(old['geo']);geo['sources']={'city':geo['sources']['north']};geo['sites']={k:geo['sites'][k] for k in ('L','A')};geo['disposal']={k:geo['disposal'][k] for k in ('L','A')}
    shocks=read(STUDY/'shocks.json');shocks[-1]['changes']['outage'].update(year=last,plant='mrf')
    # Explicitly unapproved template: physical parameters are synthetic teaching data,
    # cost reconciliation is blank. Never silently run a copied scenario.
    return dict(schema='oe-profile-review/1',profileSha256=c['profileSha256'],archiveSha256=c['archiveSha256'],acknowledged=False,source='',priceMultiplier=1 if design==first else None,priceBasisNote='',costBasisNote='',directProcessEURt=None,sortProcessEURt=None,storedEURt=None,gridPrice=old['network']['gridPrice'],gridKgCO2e=old['network']['gridKgCO2e'],freightKgCO2e=old['network']['freightKgCO2e'],sortGridKWh=old['network']['options'][1]['gridKWh'],sortWaterM3=old['network']['options'][1]['waterM3'],sortCO2Kg=old['network']['options'][1]['co2Kg'],prices=prices,site=site,geo=geo,shocks=shocks)


def build_inputs(c,r):
    fields(r,REVIEW_KEYS)
    need(r['schema']=='oe-profile-review/1' and r['profileSha256']==c['profileSha256'] and r['archiveSha256']==c['archiveSha256'],'review belongs to a different profile or archive')
    need(r['acknowledged'] is True,'review all synthetic assumptions and explicitly acknowledge')
    for k in ('source','priceBasisNote','costBasisNote'):
        need(type(r[k]) is str and 3<=len(r[k].strip())<=200,'explicit review note: '+k)
    n=c['numbers'];p=c['profile'];years=c['years'];first=years[0]['year'];design=p['base']['parameters']['designYear']['value'];h=len(years)
    scale=num(r['priceMultiplier'],1e-6,1e6,'design-year to start-year real EUR factor')
    need(design!=first or scale==1,'same price year requires unit multiplier')
    fields(r['prices'],'basis currency priceYear sellEURkWh purchaseIndex renewalYear renewalFraction salvageFraction storageGridKWhT storageWaterM3T allocation impact minProduct')
    need(r['prices']['priceYear']==first and len(r['prices']['purchaseIndex'])==h,'review price horizon')
    # PR41C variable cost includes residual disposal. Explicit replacement, not additive reuse.
    replacement={k:num(r[k],0,1e6,k) for k in ('directProcessEURt','sortProcessEURt','storedEURt')}
    prices=deepcopy(r['prices']);prices.update(productEURt=n['price']*scale,storedEURt=replacement['storedEURt'])
    def plant(prefix,name,site,process,product):
        return dict(id=name,site=site,process=process,accepts=['mixed'],capacity=n[prefix+'Capacity'],capex=n[prefix+'Capital']*scale,fixed=n[prefix+'Fixed']*scale,variable=replacement['directProcessEURt' if prefix=='direct' else 'sortProcessEURt'],product=product,gridKWh=0 if prefix=='direct' else num(r['sortGridKWh'],0,1e6),waterM3=0 if prefix=='direct' else num(r['sortWaterM3'],0,1e6),co2Kg=0 if prefix=='direct' else num(r['sortCO2Kg'],0,1e6),other=0,feedKWh=0,exportKWh=0,lossKWh=0,ch4Kg=0)
    network=dict(schema='oe-network/1',boundary='wet mixed feed, inbound freight, facility to exit gate',provenance={'kind':'synthetic','source':r['source']},currency='EUR',priceYear=first,years=h,days=years[0]['days'],realDiscount=n['discount']/100,lotTonnes=1,capexLimit=n['budget']*scale,landfillExitLimitTDay=n['landfill'],gridPrice=num(r['gridPrice'],0,1000),freightPrice=n['freight']*scale,gridKgCO2e=num(r['gridKgCO2e'],0,100),freightKgCO2e=num(r['freightKgCO2e'],0,100),ch4Factor=25.3,loads=[dict(id='city',material='mixed',lots=1,km={'direct':n['directKm'],'mrf':n['sortKm']})],options=[plant('direct','direct','L','direct',0),plant('sort','mrf','A','mechanical',n['yield']/100)],stress=[])
    from network import validate
    validate(network)
    files={'network.json':dict(schema='oe-periods/1',network=network,prices=prices,geo=deepcopy(r['geo'])),'site.json':deepcopy(r['site']),'shocks.json':deepcopy(r['shocks'])}
    # Enforce the existing scientific model's material, route, time and price domains before solving.
    return files


def binding(c,r,files,result):
    p=c['profile'];n=c['numbers'];first=c['years'][0]['year'];design=p['base']['parameters']['designYear']['value']
    return dict(schema='oe-profile-binding/1',scope='READ_ONLY_SYNTHETIC_ANNUAL_STUDY',profileSha256=c['profileSha256'],archiveSha256=c['archiveSha256'],project=p['base']['id'],revision=p['base']['revision'],profileSource=p['draft']['source'],reviewSha256=sha(r),mappedInputs={k:sha(v) for k,v in files.items()},studyBinding=result['binding'],studyStatus=result['status'],priceYear=first,originalDesignYear=design,priceMultiplier=r['priceMultiplier'],studioHorizon=n['years'],annualHorizon=len(c['years']),studioVariableEURt={'direct':n['directVariable'],'sorting':n['sortVariable']},replacementVariableEURt={k:r[k] for k in ('directProcessEURt','sortProcessEURt','storedEURt')},reviewNotes={k:r[k] for k in ('source','priceBasisNote','costBasisNote')},projectWritten=False,code={p.name:digest(p.read_bytes()) for p in sorted(HERE.glob('*.py')) if p.name in ('bridge.py','run.py','example.py')}|{'capture.mjs':digest((HERE/'capture.mjs').read_bytes())})


def guide(c):
    p=c['profile'];n=c['numbers'];first=c['years'][0]['year'];last=c['years'][-1]['year']
    return f'''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>OpenEnviro annual profile review</title><style>body{{font:16px system-ui;max-width:800px;margin:40px auto;padding:20px;color:#20343b}}h1{{color:#176b68}}li{{margin:12px 0}}code{{overflow-wrap:anywhere}}.note{{border-left:4px solid #bd7935;padding:14px;background:#fbf5ed}}</style><h1>Annual scientific study</h1><p>Project <strong>{escape(p['base']['title'])}</strong> · r{p['base']['revision']} · {first}–{last}</p><p>Profile source: {escape(p['draft']['source'])}</p><p class="note">Synthetic screening only. The city is never modified. A teaching template is not site data.</p><h2>Review before calculation</h2><ol><li>Open <code>review-input.json</code> in an editor. It is deliberately unapproved.</li><li>Set the documented price conversion factor from design-year to start-year real EUR. Review the horizon ({n['years']} years in Studio, {len(c['years'])} years in annual projection).</li><li>Supply the three replacement process/storage costs. The Studio values ({n['directVariable']} and {n['sortVariable']} EUR/t) include a different disposal boundary and must not be added again.</li><li>Review physical material composition, geography/loaded distances, energy, water, renewal and stress inputs. Sorting product fraction must fit the declared target material share.</li><li>Provide source and review notes, then set <code>acknowledged</code> to true. Run the study with the same profile and review file.</li></ol><p>Profile SHA-256: <code>{c['profileSha256']}</code></p><p>Archive SHA-256: <code>{c['archiveSha256']}</code></p></html>'''


def checksums(folder):
    # ZIP member names are case-sensitive strings, not OS-dependent Path keys.
    # In particular, Windows sorts study/SHA256SUMS after study/review.html.
    files=((p.relative_to(folder).as_posix(),p) for p in folder.rglob('*') if p.is_file())
    return ''.join(digest(p.read_bytes())+'  '+name+'\n' for name,p in sorted(files,key=lambda item:item[0]) if name!='SHA256SUMS').encode('ascii')


def publish(folder,writer):
    out=Path(folder).resolve();need(not out.exists() and not out.is_relative_to(ROOT),'choose an unused output directory outside the repository')
    out.parent.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory(dir=out.parent) as tmp:
        stage=Path(tmp)/'work';stage.mkdir();writer(stage)
        (stage/'SHA256SUMS').write_bytes(checksums(stage))
        need(not out.exists(),'output already exists');stage.rename(out)
    return out


def prepare(raw,out,archive=None):
    c=capture(raw,archive)
    def write(dest):
        (dest/'profile.oeprofile.json').write_bytes(raw)
        (dest/'baseline.openenviro').write_bytes(c['archive'])
        (dest/'review-input.json').write_bytes(encode(template(c)))
        (dest/'review-guide.html').write_text(guide(c),encoding='utf-8')
    return publish(out,write)


def run(raw,review_raw,out,archive=None):
    from study_host import evaluate
    from report import export
    c=capture(raw,archive);r=parse(review_raw);files=build_inputs(c,r)
    result=evaluate(files,archive=c['archive'])
    b=binding(c,r,files,result)
    def write(dest):
        (dest/'profile.oeprofile.json').write_bytes(raw)
        (dest/'review-input.json').write_bytes(review_raw)
        (dest/'profile-binding.json').write_bytes(encode(b))
        if result['status']=='PREVIEW':export(result,dest/'study',sha(result))
        else:
            (dest/'blocked.json').write_bytes(encode(result));(dest/'baseline.openenviro').write_bytes(c['archive'])
    return publish(out,write),b
