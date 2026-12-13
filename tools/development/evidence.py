#!/usr/bin/env python3
"""Build bounded, exact-commit evidence. Never copy raw local logs into public receipts."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import tempfile
import zipfile

WORKFLOWS = ('OpenEnviro CI/CD', 'OpenEnviro SDK Readiness')
SCIENCE = {'reference': 'OPEN_REFERENCE_DISCREPANCY', 'archive': 'ARCHIVE_PENDING_EXTERNAL_REVIEW', 'stable': 'BLOCKED_EXTERNAL_ACCEPTANCE'}
BRANCH = 'refs/heads/validation'
MAX_SOURCE = 64 * 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def canonical(value):
    return (json.dumps(value, indent=2, sort_keys=True, ensure_ascii=True, allow_nan=False) + '\n').encode('ascii')


def read_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


def write_new(path, data):
    with Path(path).open('xb') as file:
        file.write(data)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def oid(value):
    require(isinstance(value, str) and re.fullmatch(r'(?:[0-9a-f]{40}|[0-9a-f]{64})', value), 'Invalid Git object identity')
    return value


def positive(value, label, minimum=1):
    require(type(value) is int and value >= minimum, 'Invalid count: ' + label)
    return value


def exact_keys(value, keys):
    require(isinstance(value, dict) and set(value) == set(keys), 'Unexpected receipt fields')


def git(root, *args, data=None, env=None):
    if env is None:
        env = os.environ.copy()
        for key in ('GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES'):
            env.pop(key,None)
    result = subprocess.run(['git', *map(str, args)], cwd=root, input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env, timeout=180)
    if result.returncode:
        # Keep remote error text in local diagnostic output only; never serialize it to the public receipt.
        raise RuntimeError('Git operation failed: ' + str(args[0]))
    return result.stdout


def gtext(root, *args, **kwargs):
    return git(root, *args, **kwargs).decode('utf-8').strip()


def safe_path(name):
    p = PurePosixPath(name)
    require(name == p.as_posix() and not p.is_absolute() and all(part not in ('', '.', '..', '.git') for part in p.parts) and '\\' not in name and ':' not in name and '\x00' not in name, 'Unsafe source path')
    return name


def inventory(root, commit):
    result = {}
    for line in git(root, 'ls-tree', '-r', '-z', '--full-tree', oid(commit)).split(b'\0'):
        if not line:
            continue
        meta, raw_name = line.split(b'\t', 1)
        mode, kind, blob = meta.decode('ascii').split()
        name = safe_path(raw_name.decode('utf-8'))
        require(kind == 'blob' and mode in ('100644', '100755') and name not in result, 'Unsupported source entry')
        result[name] = {'mode': mode, 'oid': oid(blob)}
    require(result and len(result) <= 20000 and len({n.casefold() for n in result}) == len(result), 'Invalid or case-colliding source inventory')
    return result


def blob_hash(data, algorithm):
    return hashlib.new(algorithm, b'blob ' + str(len(data)).encode('ascii') + b'\0' + data).hexdigest()


def source_snapshot(root, commit, out):
    """Read committed blobs only, even if the working tree has untracked or dirty content."""
    root, out = Path(root).resolve(), Path(out).resolve()
    require(not out.is_relative_to(root), 'Public evidence must be outside checkout')
    commit = oid(commit)
    require(gtext(root, 'rev-parse', 'HEAD') == commit, 'HEAD differs from requested commit')
    tree = oid(gtext(root, 'rev-parse', commit + '^{tree}'))
    algo = gtext(root, 'rev-parse', '--show-object-format')
    require(algo in ('sha1', 'sha256'), 'Unsupported object format')
    entries = inventory(root, commit)
    out.mkdir(parents=True, exist_ok=False)
    # Obtain committed object bytes directly, rather than git archive's checkout
    # conversion. Bound sizes first, then verify every batch header and blob.
    archive = out / 'source.zip'
    ordered = sorted(entries)
    query = b''.join(entries[name]['oid'].encode('ascii')+b'\n' for name in ordered)
    headers = git(root, 'cat-file', '--batch-check', data=query).splitlines()
    require(len(headers)==len(ordered),'Incomplete Git object size inventory')
    sizes=[]
    for name,header in zip(ordered,headers):
        fields=header.split(b' ')
        require(len(fields)==3 and fields[0].decode('ascii')==entries[name]['oid'] and fields[1]==b'blob' and re.fullmatch(rb'\d+',fields[2]),'Invalid Git object size response')
        sizes.append(int(fields[2]))
    require(sum(sizes)<=MAX_SOURCE,'Source archive too large')
    raw = git(root, 'cat-file', '--batch', data=query)
    require(len(raw)<=MAX_SOURCE+len(ordered)*128,'Oversized Git object response')
    offset=0
    with zipfile.ZipFile(archive,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as result:
        for name,header,size in zip(ordered,headers,sizes):
            end=offset+len(header)
            require(raw[offset:end]==header and raw[end:end+1]==b'\n','Git blob header differs')
            start=end+1;offset=start+size+1
            require(offset<=len(raw) and raw[offset-1:offset]==b'\n','Truncated Git blob or delimiter')
            data=raw[start:start+size]
            require(blob_hash(data,algo)==entries[name]['oid'],'Git blob identity differs')
            info=zipfile.ZipInfo(name);info.create_system=3;info.external_attr=int(entries[name]['mode'],8)<<16
            result.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
    require(offset==len(raw),'Unexpected trailing Git blob data')
    with zipfile.ZipFile(archive) as z:
        require(z.testzip() is None and len(z.infolist())==len(entries), 'Normalized source archive corrupt')
    index = canonical(entries)
    write_new(out / 'source-inventory.json', index)
    return {'commit': commit, 'tree': tree, 'objectFormat': algo, 'sourceCount': len(entries), 'sourceSha256': sha(archive.read_bytes()), 'inventorySha256': sha(index)}


def tap_count(log):
    """Strict flat Node TAP diagnostic. Core acceptance also requires case identities."""
    from core_test_evidence import tap_check
    text=log.replace('\r\n','\n')
    counts={}
    for key,label in [('tests','tests'),('passed','pass'),('failed','fail'),('cancelled','cancelled'),('skipped','skipped'),('todo','todo'),('suites','suites')]:
        values=re.findall(r'^# '+label+r' (\d+)[ \t]*$',text,re.M)
        require(len(values)==1,'Incomplete or ambiguous TAP summary')
        counts[key]=int(values[0])
    require(counts['suites']==0 and counts['tests']>0 and counts['passed']==counts['tests'] and all(counts[k]==0 for k in ('failed','cancelled','skipped','todo')),'TypeScript checks not fully passed')
    rows=[(0,int(n),name) for n,name in re.findall(r'^ok (\d+) - (.+)$',text,re.M)]
    require([r[1] for r in rows]==list(range(1,counts['tests']+1)),'Missing/duplicated flat TAP results')
    return tap_check(text.encode('utf-8'),{**counts,'topLevel':counts['tests']},rows)


def browser_count(log):
    # Native Windows log writes may use CRLF; callers need not pre-normalize.
    # Do not strip whitespace or discard duplicate/malformed success markers.
    log = log.replace('\r\n', '\n')
    markers = [line for line in log.split('\n') if line.startswith('OPENENVIRO BROWSER GATE PASS:')]
    found = re.findall(r'^OPENENVIRO BROWSER GATE PASS: (\d+) checks; (\d+) responsive audit warning\(s\)\.$', log, re.M)
    require(len(markers) == 1 and len(found) == 1 and int(found[0][0]) > 0 and int(found[0][1]) == 0
            and not any(line.startswith('OPENENVIRO BROWSER GATE FAILED:') for line in log.split('\n')),
            'Browser receipt missing, ambiguous or warnings present')
    return int(found[0][0])


def ci_receipt(root, commit, ts_log, browser_log, out, *, events, identity_report):
    # Both raw streams and the reviewed source-bound inventory must match.
    from core_test_evidence import verify
    identity = verify(root, ts_log, events, identity_report)
    require(identity['commit']==commit,'Core identity commit differs from handoff')
    tests, browser = identity['tests'], browser_count(Path(browser_log).read_text(encoding='utf-8'))
    shell = read_json(Path(root) / 'apps/web/dist/openenviro-shell.json')
    version = shell['version']
    require(isinstance(version, str) and re.fullmatch('[0-9a-f]{32}', version), 'Invalid shell')
    source = source_snapshot(root, commit, out)
    receipt = {'schemaVersion': 1, 'scope': 'ci-web-quality', 'status': 'PASSED', **source, 'typescriptTests': tests, 'browserChecks': browser, 'responsiveWarnings': 0, 'shell': version, 'nativeAcceptance': 'NOT_ASSERTED', 'externalScientificAcceptance': 'NOT_ASSERTED'}
    require(identity['tree']==source['tree'],'Core identity tree differs from handoff')
    write_new(Path(out) / 'receipt.json', canonical(receipt))
    return receipt


def validate_native(receipt):
    exact_keys(receipt, ('schemaVersion','scope','status','commit','tree','quality','ci','pages','scientific'))
    require(type(receipt['schemaVersion']) is int and receipt['schemaVersion'] == 1 and receipt['scope'] == 'maintainer-native-acceptance' and receipt['status'] == 'DEPLOYED_VERIFIED', 'Wrong receipt scope')
    require(len(oid(receipt['commit'])) == len(oid(receipt['tree'])), 'Mixed object formats')
    quality = receipt['quality']
    exact_keys(quality, ('typescriptTests','pythonSourceTests','pythonInstalledTests','browserChecks','responsiveWarnings','npmEntryPoints','connectUnit','connectCli','connectMcp','connectInstalled','skillChecks','connectTools'))
    for key, minimum in [('typescriptTests',3639),('pythonSourceTests',436),('pythonInstalledTests',436),('browserChecks',227),('npmEntryPoints',47),('connectUnit',538),('connectCli',61),('connectMcp',35),('connectInstalled',482),('skillChecks',73),('connectTools',18)]:
        positive(quality[key], key, minimum)
    require(type(quality['responsiveWarnings']) is int and quality['responsiveWarnings'] == 0, 'Responsive warnings')
    exact_keys(receipt['ci'], WORKFLOWS)
    for row in receipt['ci'].values():
        exact_keys(row, ('runId','conclusion'))
        positive(row['runId'], 'workflow ID')
        require(row['conclusion'] == 'success', 'CI not accepted')
    pages = receipt['pages']
    exact_keys(pages, ('shell','assetsVerified','localByteMatch'))
    require(isinstance(pages['shell'],str) and re.fullmatch('[0-9a-f]{32}', pages['shell']) and pages['localByteMatch'] is True, 'Pages not accepted')
    positive(pages['assetsVerified'], 'assets', 1)
    require(receipt['scientific'] == SCIENCE, 'Scientific claim changed')
    return receipt


def native_receipt(commit, tree, gates, connect, ci, pages):
    require(gates['status'] == 'PASS' and connect['status'] == 'PASS' and ci['status'] == 'PASS' and pages['status'] == 'PASS', 'Incomplete acceptance')
    q = gates['quality']; w = q['web']; p = q['python_candidate']; n = q['npm_candidate']; a = connect['suites']
    require(w['browser'] == 'PASS' and w['shell']['version'] == pages['version'] and pages['local_byte_match'] is True and pages['assets_verified'] == w['shell']['files'] + 1, 'Native browser or Pages evidence mismatch')
    require(gates['connect'] == a and all(row['failed'] == row['skipped'] == 0 for row in a.values()), 'Connect evidence mismatch')
    for name, field in [('unit','tests'),('cli','cases'),('mcp','cases'),('installed','cases'),('skill','checks')]:
        require(a[name]['passed'] == a[name][field], 'Incomplete Connect checks')
    require(set(ci['workflows']) == set(WORKFLOWS) and all(row['status'] == 'PASS' for row in ci['workflows'].values()), 'Incomplete workflows')
    return validate_native({'schemaVersion':1,'scope':'maintainer-native-acceptance','status':'DEPLOYED_VERIFIED','commit':commit,'tree':tree,'quality':{'typescriptTests':w['typescript_tests'],'pythonSourceTests':p['source_tests'],'pythonInstalledTests':p['installed_tests'],'browserChecks':w['browser_checks'],'responsiveWarnings':0,'npmEntryPoints':n['entry_points'],'connectUnit':a['unit']['tests'],'connectCli':a['cli']['cases'],'connectMcp':a['mcp']['cases'],'connectInstalled':a['installed']['cases'],'skillChecks':a['skill']['checks'],'connectTools':len(connect['toolNames'])},'ci':{name:{'runId':row['id'],'conclusion':row['conclusion']} for name,row in ci['workflows'].items()},'pages':{'shell':pages['version'],'assetsVerified':pages['assets_verified'],'localByteMatch':True},'scientific':SCIENCE.copy()})


def remote_tip(root, ref):
    raw = gtext(root, 'ls-remote', 'origin', ref)
    if not raw:
        return None
    fields = raw.split()
    require(len(fields) == 2 and fields[1] == ref, 'Unexpected remote response')
    return oid(fields[0])


def publish_native(root, receipt):
    """Append one allowlisted receipt to an evidence-only branch. Never change main or working index."""
    validate_native(receipt)
    root = Path(root).resolve()
    commit = receipt['commit']
    require(gtext(root, 'rev-parse', 'HEAD') == commit and gtext(root,'rev-parse',commit+'^{tree}') == receipt['tree'], 'Receipt source mismatch')
    require(remote_tip(root,'refs/heads/main') == commit, 'Remote main moved before evidence publication')
    tip = remote_tip(root, BRANCH)
    if tip:
        git(root, 'fetch', '--no-tags', 'origin', BRANCH)
        require(gtext(root, 'rev-parse', 'FETCH_HEAD') == tip, 'Evidence branch changed during fetch')
        for name, meta in inventory(root, tip).items():
            require(re.fullmatch(r'receipts/(?:[0-9a-f]{40}|[0-9a-f]{64})\.json',name) and meta['mode']=='100644', 'Evidence branch contains unrelated files')
    path = f'receipts/{commit}.json'
    data = canonical(receipt)
    if tip and path in inventory(root, tip):
        previous = validate_native(json.loads(git(root,'show',tip+':'+path)))
        require(previous['commit']==commit and previous['tree']==receipt['tree'] and previous['quality']==receipt['quality'] and previous['pages']==receipt['pages'], 'Existing receipt conflicts; never overwrite')
        return 'ALREADY_PUBLISHED'
    with tempfile.TemporaryDirectory(prefix='oe-evidence-') as tmp:
        env = os.environ.copy()
        for key in ('GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES'):
            env.pop(key,None)
        env['GIT_INDEX_FILE'] = str(Path(tmp)/'index')
        git(root,'read-tree',tip or '--empty',env=env)
        blob = oid(gtext(root,'hash-object','-w','--stdin',data=data,env=env))
        git(root,'update-index','--add','--cacheinfo','100644,'+blob+','+path,env=env)
        tree = oid(gtext(root,'write-tree',env=env))
        args = ['commit-tree',tree]
        if tip:
            args += ['-p',tip]
        # Use configured maintainer identity; no fabricated contributor or main-branch commit.
        new = oid(gtext(root,*args,'-m','docs: record validated source '+commit[:12],env=env))
        require(remote_tip(root,BRANCH)==tip and remote_tip(root,'refs/heads/main')==commit,'Remote changed before evidence push')
        git(root,'push','origin',new+':'+BRANCH)
        require(remote_tip(root,BRANCH)==new,'Evidence branch not updated')
    return 'PUBLISHED'


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,default=Path('.'))
    parser.add_argument('--commit',required=True)
    parser.add_argument('--ts-log',type=Path,required=True)
    parser.add_argument('--browser-log',type=Path,required=True)
    parser.add_argument('--ts-events',type=Path,required=True)
    parser.add_argument('--ts-identity',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    args=parser.parse_args()
    result=ci_receipt(args.root,args.commit,args.ts_log,args.browser_log,args.out,events=args.ts_events,identity_report=args.ts_identity)
    print('Source and web evidence:',result['commit'],result['sourceCount'],result['typescriptTests'],result['browserChecks'])


if __name__=='__main__':
    main()
