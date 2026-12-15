"""Verify the bounded public synthetic example using only the standard library."""
import base64
import csv
from hashlib import sha256
import io
from pathlib import Path
import stat
import sys
import zipfile
from math import fsum
from bounds import HERE,ROOT,need,near,parse,sha,encode
from report import verified,series,html
sys.path.insert(0,str(ROOT/'tools/unified'))
from gate import optimizer_identities

MEMBERS={'SHA256SUMS','annual.csv','baseline.openenviro','review.html','sites.geojson',
         'study-results.json',*[f'inputs/{n}.json' for n in ('brief','network','site','shocks')]}
# Frozen teaching-case outputs from the independently reconstructed Scientific Intelligence package.
REFERENCE=[(['bypass','compact'],35521813.511910915,790141950.2513618),
           (['bypass','remote'],36421818.29059559,595420616.6125968),
           (['bypass','full'],37260421.360108286,516065380.3391557)]
CASES=['baseline','fibreLow','fibreHigh','gridLow','gridHigh','gateHigh','slow','fast','joint','interrupt']


def digest(b):return sha256(b).hexdigest()


def archive_members(raw,names,limit):
    need(len(raw)<=limit,'archive size')
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        entries=z.infolist()
        need(set(i.filename for i in entries)==names and len(entries)==len(names),'archive inventory')
        need(all(not i.is_dir() and not stat.S_ISLNK(i.external_attr>>16) and not i.flag_bits&1 for i in entries),'unsafe archive entry')
        need(sum(i.file_size for i in entries)<=limit,'expanded archive limit')
        return {i.filename:z.read(i) for i in entries}


def verify_bundle(raw):
    f=archive_members(raw,MEMBERS,8*1024*1024)
    checks=''.join(digest(v)+'  '+k+'\n' for k,v in sorted(f.items()) if k!='SHA256SUMS').encode('ascii')
    need(f['SHA256SUMS']==checks,'bundle checksum inventory')
    r=parse(f['study-results.json'],8*1024*1024)
    verified(r,sha(r))
    source=r['source'];ctx=r['context']
    need(source['project']=='si-250k' and source['archiveSha256']==ctx['archiveSha256']==digest(f['baseline.openenviro']),'example source archive')
    need(base64.b64decode(ctx['archive'],validate=True)==f['baseline.openenviro'],'embedded source archive')
    archive=archive_members(f['baseline.openenviro'],{'manifest.json','project.json','results.json'},1048576)
    manifest=parse(archive['manifest.json']);need(manifest['version']==1 and manifest['scope']=='shared-city-parameters-v1','V1 archive scope')
    need(manifest['entries']==[dict(bytes=len(archive[k]),name=k,sha256=digest(archive[k])) for k in ('project.json','results.json')],'V1 entries')
    need(parse(archive['project.json'])==ctx['document'] and parse(archive['results.json'])['annual']==ctx['rows'],'V1 replay rows')
    for k in ('network','site','shocks'):
        need(parse(f[f'inputs/{k}.json'])==r['files'][k+'.json']==parse((HERE/(k+'.json')).read_bytes()),'fixture inputs '+k)
    need(parse(f['inputs/brief.json'])==r['files']['brief.json'],'brief input')
    need(parse(f['sites.geojson'])==r['geographic'],'geographic export')
    need(f['review.html']==html(r).encode('utf8'),'HTML export')
    s=io.StringIO(newline='');csv.writer(s).writerows(series(r))
    need(f['annual.csv']==s.getvalue().encode('utf-8-sig'),'CSV export')
    versions=source['versions'];need((versions['numpy'],versions['scipy'])==('2.3.5','1.17.0'),'solver version')
    paths=sorted([*HERE.glob('*.py'),*HERE.glob('*.mjs')]);need(versions['code']=={p.name:digest(p.read_bytes()) for p in paths if not p.name.startswith('test_')},'source file identities')
    need(len(r['years'])==25,'25-year inventory')
    for i,y in enumerate(r['years']):
        need(y['year']==2030+i and y['days']==365,'year basis');near(y['annual'],91250*1.01**i,'annual feed',atol=1e-5)
    need(len(r['optimization'])==8 and all(x['status']=='OPTIMAL' and x['relativeGap']<=1e-8 and x['roundoffTonnesDaySum']<=1e-7 for x in r['optimization']),'solver certificates')
    for p,(built,npc,climate) in zip(r['plans'],REFERENCE,strict=True):
        a=p['audit'];m=a['metrics'];need(p['built']==built,'sample plan identity')
        near(m['npc'],npc,'NPC reference',atol=.01,rtol=1e-8);near(m['climate'],climate,'climate reference',atol=.1,rtol=1e-8)
        near(m['capex']+fsum(y['discountedCost'] for y in a['annual']),m['npc'],'independent discounted sum',atol=1e-5)
        for y,feed in zip(a['annual'],r['years'],strict=True):
            need(y['year']==feed['year'],'annual plan year');near(y['inletT'],feed['annual'],'annual intake');near(y['product']+y['stored'],y['inletT'],'annual mass closure')
        near(a['totalT'],fsum(y['annual'] for y in r['years']),'lifetime feed')
        near(p['physical']['hydrology']['totals']['balance_error_m3'],0,'water balance',atol=1e-5)
    risk=r['risk'];need(risk['status']=='EVALUATED' and [c['name'] for c in risk['cases']]==CASES,'stress inventory')
    need(risk['minimax']['build']==['bypass','remote'] and risk['minimax']['paired']==10,'stress decision')
    near(risk['minimax']['worst'],7654793.31631358,'minimax regret',atol=.01,rtol=1e-8)
    need(len(r['tasks'])==6,'task receipts')
    for i,t in enumerate(r['tasks']):
        expected_parents=[r['tasks'][j]['digest'] for j in ([],[0],[1],[2],[2,3],[3,4])[i]]
        need(t['parents']==expected_parents and t['digest']==sha([r['binding'],t['tool'],expected_parents,t['output']]),'task receipt chain')
    return dict(scope='SYNTHETIC_READ_ONLY_STUDY',binding=r['binding'],archiveSha256=source['archiveSha256'],
                bundleSha256=digest(raw),years=25,annualRows=75,plans=3,optimalSolves=8,stressCases=10,projectWritten=False,externalAcceptance='NOT_ASSERTED')


def verify_evidence(report_raw,bundle_raw):
    r=parse(report_raw);expected=parse((HERE/'gate-inventory.json').read_bytes())['tests']
    need(set(r)=={'status','tests','study'} and r['status']=='PASS','science gate receipt')
    count=optimizer_identities(encode(r['tests']),expected)
    study=verify_bundle(bundle_raw);need(r['study']==study,'science bundle receipt')
    return {**study,'pythonTests':count}
