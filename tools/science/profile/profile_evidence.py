"""Reverify the exact synthetic profile bridge bundle without a solver."""
import base64
import csv
import io
from math import fsum
from pathlib import Path
from bridge import HERE,STUDY,PROFILE_KEYS,digest,build_inputs,binding,parse,need,sha,encode
from bounds import near
from gate_evidence import archive_members
from report import verified,series,html

FILES={'SHA256SUMS','profile.oeprofile.json','review-input.json','profile-binding.json',*[f'study/{x}' for x in ('SHA256SUMS','annual.csv','baseline.openenviro','review.html','sites.geojson','study-results.json','inputs/brief.json','inputs/network.json','inputs/site.json','inputs/shocks.json')]}


def verify_bundle(raw):
    f=archive_members(raw,FILES,8*1024*1024)
    def sums(prefix):
        return ''.join(digest(v)+'  '+k[len(prefix):]+'\n' for k,v in sorted(f.items()) if k.startswith(prefix) and k!=prefix+'SHA256SUMS').encode('ascii')
    need(f['SHA256SUMS']==sums('') and f['study/SHA256SUMS']==sums('study/'),'profile bundle checksums')
    profile=parse(f['profile.oeprofile.json']);r=parse(f['review-input.json']);res=parse(f['study/study-results.json'],8*1024*1024);b=parse(f['profile-binding.json']);archive=f['study/baseline.openenviro']
    verified(res,sha(res));ctx=res['context'];ar=archive_members(archive,{'manifest.json','project.json','results.json'},1048576)
    manifest=parse(ar['manifest.json']);need(manifest['version']==1 and manifest['scope']=='shared-city-parameters-v1' and manifest['entries']==[dict(bytes=len(ar[k]),name=k,sha256=digest(ar[k])) for k in ('project.json','results.json')],'V1 archive manifest')
    need(parse(ar['project.json'])==profile['base']==ctx['document'] and base64.b64decode(ctx['archive'],validate=True)==archive,'profile/archived project mismatch')
    need(parse(ar['results.json'])['annual']==ctx['rows'],'archive annual rows')
    need(profile['draft']['kind']=='synthetic' and profile['base']['id']=='si-250k' and set(profile['draft']['raw'])==set(PROFILE_KEYS),'profile example scope')
    numbers={k:float(v) for k,v in profile['draft']['raw'].items()};numbers['years']=int(numbers['years'])
    c=dict(profile=profile,numbers=numbers,archive=archive,years=res['years'],profileSha256=digest(f['profile.oeprofile.json']),archiveSha256=digest(archive))
    # JSON numeric spelling may differ between Python and Node, so compare semantic numeric values.
    expected=build_inputs(c,r)
    for k,v in expected.items():need(v==res['files'][k]==parse(f['study/inputs/'+k]),'profile mapped inputs '+k)
    # Reconstruct using numeric types as emitted by Node/JSON, for exact binding hashes.
    n={k:int(v) if v.is_integer() else v for k,v in numbers.items() if isinstance(v,float)};n['years']=numbers['years'];c['numbers']=n
    expected=build_inputs(c,r);need(expected=={k:res['files'][k] for k in expected},'mapped study')
    need(b==binding(c,r,expected,res) and b['projectWritten'] is False,'profile binding differs')
    need(res['source']['archiveSha256']==digest(archive) and res['source']['versions']['numpy']=='2.3.5' and res['source']['versions']['scipy']=='1.17.0','solver/source identity')
    need(res['source']['versions']['code']=={p.name:digest(p.read_bytes()) for p in sorted([*STUDY.glob('*.py'),*STUDY.glob('*.mjs')]) if not p.name.startswith('test_')},'scientific source identity')
    need(parse(f['study/inputs/brief.json'])==res['files']['brief.json'] and parse(f['study/sites.geojson'])==res['geographic'],'report inputs')
    need(f['study/review.html']==html(res).encode('utf8'),'HTML export');s=io.StringIO(newline='');csv.writer(s).writerows(series(res));need(f['study/annual.csv']==s.getvalue().encode('utf-8-sig'),'CSV export')
    need(len(res['years'])==25 and len(res['optimization'])==8 and all(x['status']=='OPTIMAL' and x['relativeGap']<=1e-8 and x['roundoffTonnesDaySum']<=1e-7 for x in res['optimization']),'profile annual solver certificates')
    need(len(res['plans'])==1 and len(res['risk']['cases'])==10 and res['risk']['status']=='EVALUATED','profile example plan and stress inventory')
    need([x['name'] for x in res['risk']['cases']]==['baseline',*[x['name'] for x in r['shocks']]],'exact stress names')
    for i,t in enumerate(res['tasks']):
        parents=[res['tasks'][j]['digest'] for j in ([],[0],[1],[2],[2,3],[3,4])[i]]
        need(t['parents']==parents and t['digest']==sha([res['binding'],t['tool'],parents,t['output']]),'task chain')
    p=res['plans'][0];m=p['audit']['metrics'];need(p['built']==['direct','mrf'],'installed choices');near(m['npc'],16010500.817548197,'fixture NPC',atol=.01,rtol=1e-8);near(m['capex']+fsum(y['discountedCost'] for y in p['audit']['annual']),m['npc'],'independent discounted cost',atol=1e-5)
    for i,(feed,y) in enumerate(zip(res['years'],p['audit']['annual'],strict=True)):
        need(feed['year']==y['year']==2030+i and feed['days']==365,'annual year')
        near(feed['annual'],91250*1.01**i,'annual feed');near(y['inletT'],feed['annual'],'annual intake');near(y['product']+y['stored'],y['inletT'],'mass balance');near(y['product'],240*.35*365,'capacity-constrained synthetic product')
    near(p['physical']['hydrology']['totals']['balance_error_m3'],0,'water closure',atol=1e-5)
    return dict(status='PASS',profileSha256=b['profileSha256'],archiveSha256=b['archiveSha256'],bundleSha256=digest(raw),years=25,annualRows=25,plans=1,optimalSolves=8,stressCases=10,projectWritten=False,npc=m['npc'])


def verify_evidence(report_raw,bundle_raw):
    from gate import optimizer_identities
    report=parse(report_raw);need(set(report)=={'status','tests','study'} and report['status']=='PASS','profile gate status')
    names=parse((HERE/'test-inventory.json').read_bytes())['tests'];count=optimizer_identities(encode(report['tests']),names)
    study=verify_bundle(bundle_raw);need(report['study']==study,'profile gate receipt mismatch')
    return {**study,'pythonTests':count}
