"""Read-only exact-commit CI and Pages verification; no credential or publication actions."""
from __future__ import annotations
import hashlib, json, re, time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

EXPECTED_WORKFLOWS=('OpenEnviro CI/CD','OpenEnviro SDK Readiness')
API='https://api.github.com/repos/SimplePuddin/openenviro/actions/runs'
PAGES='https://simplepuddin.github.io/openenviro/'

def fetch(url, limit, timeout=12):
    req=Request(url,headers={'User-Agent':'OpenEnviro-readiness/1','Cache-Control':'no-cache','Accept':'application/json' if url.startswith(API) else '*/*'})
    with urlopen(req,timeout=timeout) as r:
        if r.geturl().split('://',1)[0]!='https': raise ValueError('Unexpected non-HTTPS response')
        data=r.read(limit+1)
        if len(data)>limit: raise ValueError('Remote response exceeds size bound')
        return data

def validate_branch(branch):
    if branch != 'main' and (not isinstance(branch, str) or not re.fullmatch(r'candidate/[a-z0-9][a-z0-9-]{0,159}', branch)):
        raise ValueError('Invalid CI branch')
    return branch


def evaluate_runs(runs, commit, branch='main', *, workflows=EXPECTED_WORKFLOWS):
    validate_branch(branch)
    result={}
    if tuple(workflows) not in (EXPECTED_WORKFLOWS, ('Python SDK',)): raise ValueError('Invalid workflow scope')
    for name in workflows:
        candidates=[r for r in runs if r.get('name')==name and r.get('head_sha')==commit and r.get('event')=='push' and r.get('head_branch')==branch]
        if not candidates: result[name]={'status':'MISSING'}; continue
        run=max(candidates,key=lambda r:(r.get('run_number',0),r.get('run_attempt',0),r.get('id',0)))
        status='PASS' if run.get('status')=='completed' and run.get('conclusion')=='success' else 'FAIL' if run.get('status')=='completed' else 'PENDING'
        result[name]={'status':status,'id':run.get('id'),'conclusion':run.get('conclusion')}
    return result

def wait_ci(commit, seconds=600, branch='main', *, workflows=EXPECTED_WORKFLOWS):
    validate_branch(branch)
    if tuple(workflows) not in (EXPECTED_WORKFLOWS, ('Python SDK',)): raise ValueError('Invalid workflow scope')
    if not re.fullmatch(r'(?:[0-9a-f]{40}|[0-9a-f]{64})',commit): raise ValueError('Invalid commit')
    query=urlencode({'head_sha':commit,'branch':branch,'event':'push','per_page':100})
    deadline=time.monotonic()+seconds; states={}; failures=0
    while True:
        try:
            response=json.loads(fetch(API+'?'+query,2*1024*1024)); states=evaluate_runs(response['workflow_runs'],commit,branch,workflows=workflows); failures=0
        except (ValueError,KeyError,TypeError,OSError,URLError) as e:
            failures+=1
            if failures>=3 or time.monotonic()>=deadline:
                return {'status':'UNAVAILABLE','reason':type(e).__name__,'workflows':states}
            print('CI query temporarily unavailable; retrying.',flush=True)
            time.sleep(min(15,max(0,deadline-time.monotonic())))
            continue
        statuses={r['status'] for r in states.values()}
        print('CI exact commit ['+branch+']:',', '.join(k+'='+v['status'] for k,v in states.items()),flush=True)
        if statuses=={'PASS'}: return {'status':'PASS','workflows':states}
        if 'FAIL' in statuses and statuses <= {'PASS','FAIL'}: return {'status':'FAIL','workflows':states}
        if time.monotonic()>=deadline: return {'status':'FAIL' if 'FAIL' in statuses else 'PENDING','workflows':states}
        time.sleep(min(60,max(0,deadline-time.monotonic())))

def check_pages(dist, commit, attempts=4):
    # CI success identifies the commit. Cross-platform line endings may produce a different local shell hash.
    local=json.loads((dist/'openenviro-shell.json').read_text(encoding='utf-8'))
    query='?oe='+commit
    for i in range(attempts):
        try:
            live=json.loads(fetch(PAGES+'openenviro-shell.json'+query,1024*1024))
            version=live['version']; entries=live['entries']
            if not isinstance(version,str) or not re.fullmatch('[a-f0-9]{32}',version) or not isinstance(entries,list) or not 1<=len(entries)<=600:
                raise ValueError('Invalid live shell metadata')
            names=[]; total=0
            for entry in entries:
                name=entry['path']; size=entry['size']; digest=entry['sha256']
                if not isinstance(name,str) or not re.fullmatch(r'[A-Za-z0-9_@.-]+(?:/[A-Za-z0-9_@.-]+)*',name) or any(part.startswith('.') for part in name.split('/')) or name in ('sw.js','openenviro-shell.json') or type(size) is not int or size<0 or not isinstance(digest,str) or not re.fullmatch('[a-f0-9]{64}',digest):
                    raise ValueError('Unsafe live shell entry')
                names.append(name);total+=size
            if names!=sorted(set(names)) or total>30*1024*1024 or not {'index.html','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','templates/population.csv','templates/population.xlsx','license.txt'}<=set(names): raise ValueError('Incomplete live shell')
            if live!=local and i+1<attempts:
                # Give Pages propagation a chance, but do not call a different platform build a false failure.
                time.sleep(15);continue
            for entry in entries:
                blob=fetch(PAGES+quote(entry['path'],safe='/')+query,entry['size'])
                if len(blob)!=entry['size'] or hashlib.sha256(blob).hexdigest()!=entry['sha256']:
                    return {'status':'ASSET_MISMATCH','asset':entry['path']}
            worker=fetch(PAGES+'sw.js'+query,1024*1024).decode('utf-8')
            token='const SHELL = '; start=worker.index(token)+len(token)
            embedded, consumed=json.JSONDecoder().raw_decode(worker[start:])
            if embedded!=live or not worker[start+consumed:].startswith(';'):
                return {'status':'WORKER_MISMATCH'}
            if live==local and worker.encode('utf-8')==(dist/'sw.js').read_bytes():
                return {'status':'PASS','version':version,'assets_verified':len(entries)+1,'local_byte_match':True}
            return {'status':'LIVE_INTEGRITY_PASS_LOCAL_VERSION_DIFFERS','version':version,'expected_local_version':local['version'],'assets_verified':len(entries)+1,'local_byte_match':False,'note':'Live asset integrity passed; exact local/deployed bytes not matched. Cross-platform builds may differ.'}
        except (ValueError,KeyError,TypeError,OSError,URLError) as e:
            if i+1<attempts: time.sleep(15); continue
            return {'status':'UNAVAILABLE','reason':type(e).__name__}
    return {'status':'UNAVAILABLE'}
