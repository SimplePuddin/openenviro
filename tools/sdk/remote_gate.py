"""Read-only exact-commit CI and Pages verification; no credential or publication actions."""
from __future__ import annotations
import base64, hashlib, json, re, time
from pathlib import Path
from urllib.error import URLError
from urllib.parse import quote, urlencode, urlsplit
from urllib.request import Request, urlopen

EXPECTED_WORKFLOWS=('OpenEnviro CI/CD','OpenEnviro SDK Readiness')
API='https://api.github.com/repos/SimplePuddin/openenviro/actions/runs'
PAGES='https://simplepuddin.github.io/openenviro/'

def fetch(url, limit, timeout=12):
    req=Request(url,headers={'User-Agent':'OpenEnviro-readiness/1','Cache-Control':'no-cache','Accept':'application/json' if url.startswith(API) else '*/*'})
    with urlopen(req,timeout=timeout) as r:
        expected, actual = urlsplit(url), urlsplit(r.geturl())
        if (actual.scheme, actual.netloc, actual.path) != ('https', expected.netloc, expected.path): raise ValueError('Unexpected remote redirect')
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

MAX_TOTAL = 30 * 1024 * 1024
MAX_METADATA = 1024 * 1024
REQUIRED = {'index.html','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','templates/population.csv','templates/population.xlsx','license.txt'}
META = {'sw.js','openenviro-shell.json'}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, 'Duplicate JSON key')
        result[key] = value
    return result


def strict_json(raw):
    return json.loads(raw, object_pairs_hook=unique_object,
                      parse_constant=lambda x: require(False, 'Non-finite JSON value'))


def validate_manifest(value):
    require(isinstance(value,dict) and set(value)=={'version','entries'},'Invalid shell schema')
    version, entries = value['version'], value['entries']
    require(isinstance(version,str) and re.fullmatch('[a-f0-9]{32}',version), 'Invalid shell version')
    require(isinstance(entries,list) and 1<=len(entries)<=600,'Invalid shell entry count')
    names=[]; total=0
    for entry in entries:
        require(isinstance(entry,dict) and set(entry)=={'path','size','sha256'},'Invalid shell entry schema')
        name,size,digest=entry['path'],entry['size'],entry['sha256']
        require(isinstance(name,str) and re.fullmatch(r'[A-Za-z0-9_@.+-]+(?:/[A-Za-z0-9_@.+-]+)*',name) and not any(part.startswith('.') for part in name.split('/')) and name not in META,'Unsafe shell path')
        require(type(size) is int and size>=0 and isinstance(digest,str) and re.fullmatch('[a-f0-9]{64}',digest),'Invalid asset identity')
        names.append(name); total+=size
    require(names==sorted(set(names)) and len({n.casefold() for n in names})==len(names),'Duplicate, colliding or unsorted entries')
    require(total<=MAX_TOTAL and REQUIRED<=set(names),'Incomplete or oversized shell')
    return value


def worker_manifest(raw):
    require(len(raw)<=MAX_METADATA,'Worker too large')
    text=raw.decode('utf-8'); token='const SHELL = '
    require(text.count(token)==1,'Invalid worker shell marker')
    rest=text.split(token,1)[1]
    wire,consumed=json.JSONDecoder(object_pairs_hook=unique_object,parse_constant=lambda x:require(False,'Non-finite JSON value')).raw_decode(rest)
    require(rest[consumed:].startswith(';'),'Invalid worker shell terminator')
    if isinstance(wire,dict):
        return validate_manifest(wire)
    require(isinstance(wire,list) and len(wire)==2 and isinstance(wire[1],list) and 1<=len(wire[1])<=600,'Invalid compact worker shell')
    entries=[]
    for row in wire[1]:
        require(isinstance(row,list) and len(row)==3 and isinstance(row[1],str),'Invalid compact worker row')
        require(re.fullmatch(r'[A-Za-z0-9+/]{43}=',row[1]),'Invalid compact digest syntax')
        raw_digest=base64.b64decode(row[1],validate=True)
        require(len(raw_digest)==32 and base64.b64encode(raw_digest).decode('ascii')==row[1],'Noncanonical or truncated compact digest')
        entries.append({'path':row[0],'sha256':raw_digest.hex(),'size':row[2]})
    return validate_manifest({'version':wire[0],'entries':entries})


def asset_digest(blob):
    return hashlib.sha256(blob).hexdigest()


def inspect_dist(dist):
    dist=Path(dist).resolve(strict=True)
    require(dist.is_dir(),'Distribution is not a directory')
    for name in META:
        p=dist/name
        require(p.is_file() and not p.is_symlink() and p.stat().st_size<=MAX_METADATA,'Missing or oversized metadata')
    manifest_raw=(dist/'openenviro-shell.json').read_bytes(); worker=(dist/'sw.js').read_bytes()
    manifest=validate_manifest(strict_json(manifest_raw))
    require(worker_manifest(worker)==manifest,'Local worker/manifest mismatch')
    names=set()
    for p in dist.rglob('*'):
        require(not p.is_symlink() and p.resolve().is_relative_to(dist),'Unsafe distribution path')
        if p.is_file(): names.add(p.relative_to(dist).as_posix())
        else: require(p.is_dir(),'Unsupported distribution object')
    expected={e['path'] for e in manifest['entries']}|META
    require(names==expected,'Distribution inventory differs')
    files={}
    for e in manifest['entries']:
        p=dist/e['path']
        require(p.stat().st_size==e['size'],'Local asset size mismatch: '+e['path'])
        raw=p.read_bytes(); require(asset_digest(raw)==e['sha256'],'Local asset hash mismatch: '+e['path'])
        files[e['path']]={'size':e['size'],'sha256':e['sha256']}
    for name,blob in [('openenviro-shell.json',manifest_raw),('sw.js',worker)]:
        files[name]={'size':len(blob),'sha256':asset_digest(blob)}
    return manifest,files


def check_pages(dist, commit, attempts=4):
    """Accept only exact bytes, including both metadata files; support both wire formats.

    Check the complete local asset inventory and all 256 digest bits before network
    access. Never accept a different build merely because its own hashes are valid.
    The caller separately checks exact commit CI and the worker template.
    """
    if not isinstance(commit,str) or not re.fullmatch(r'(?:[0-9a-f]{40}|[0-9a-f]{64})',commit):
        raise ValueError('Invalid commit')
    if type(attempts) is not int or not 1<=attempts<=8: raise ValueError('Invalid attempt count')
    dist=Path(dist).resolve()
    try: manifest,files=inspect_dist(dist)
    except (ValueError,KeyError,TypeError,OSError,RecursionError) as e:
        return {'status':'LOCAL_INVALID','reason':str(e)}
    # Metadata first, then every content-addressed asset, then metadata again to
    # detect a mixed snapshot during a Pages update. A failed pass is never reused.
    last={'status':'UNAVAILABLE'}
    for i in range(attempts):
        query='?oe='+commit+'&verify='+str(i)+'-'+str(time.time_ns())
        try:
            def compare(name):
                ident=files[name]; raw=fetch(PAGES+quote(name,safe='/')+query,ident['size'])
                return len(raw)==ident['size'] and asset_digest(raw)==ident['sha256'] and raw==(dist/name).read_bytes()
            for name in ('openenviro-shell.json','sw.js',*sorted(set(files)-META),'openenviro-shell.json','sw.js'):
                if not compare(name):
                    last={'status':'ASSET_MISMATCH','asset':name};break
            else:
                # Preserve existing receipt convention: entries plus worker; the
                # manifest itself has now also been byte-checked (extra check).
                return {'status':'PASS','version':manifest['version'],'assets_verified':len(manifest['entries'])+1,'local_byte_match':True,'manifest_byte_match':True,'files_compared':len(files)}
        except (ValueError,KeyError,TypeError,OSError,URLError) as e:
            last={'status':'UNAVAILABLE','reason':type(e).__name__}
        if i+1<attempts: time.sleep(15)
    return last
