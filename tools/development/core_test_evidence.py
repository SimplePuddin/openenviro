#!/usr/bin/env python3
"""Verify actual, complete Node core cases and their hierarchy alongside TAP.

No result cache: run the original full command once, with a second reporter.
Inventory changes are explicit source changes; no automatic blessing in CI.
"""
from __future__ import annotations
import argparse
from collections import Counter, defaultdict
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

MANIFEST = 'tools/development/core-test-inventory.json'
REPORTER = 'tools/development/core_test_reporter.mjs'
LIMIT = 32 * 1024 * 1024
COUNTS = ('tests','passed','failed','cancelled','skipped','todo','suites','topLevel')
PATTERN = re.compile(r'packages/core/tests/[A-Za-z0-9_.-]+\.test\.ts\Z')


def require(ok, message):
    if not ok:
        raise ValueError(message)


def canonical(value):
    return (json.dumps(value,ensure_ascii=True,sort_keys=True,separators=(',',':'),allow_nan=False)+'\n').encode('ascii')


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def unique_pairs(pairs):
    result = {}
    for k,v in pairs:
        require(k not in result,'Duplicate JSON key in test evidence')
        result[k] = v
    return result


def read_json(raw):
    return json.loads(raw,object_pairs_hook=unique_pairs,parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Nonfinite JSON evidence')))


def bounded(path):
    p=Path(path)
    require(p.is_file() and not p.is_symlink() and 0<p.stat().st_size<=LIMIT,'Missing/oversized test evidence: '+p.name)
    return p.read_bytes()


def keys(obj, expected):
    require(isinstance(obj,dict) and set(obj)==set(expected),'Unexpected test evidence fields')


def integer(value, low=0):
    require(type(value) is int and low<=value<=1000000,'Invalid test evidence count/location')
    return value


def file_name(value):
    require(isinstance(value,str) and PATTERN.fullmatch(value) is not None,'Unexpected core test source path: '+str(value)[:150])
    return value


def counts(row):
    keys(row,COUNTS)
    for v in row.values():integer(v)
    require(row['tests']>0 and row['passed']==row['tests'] and all(row[k]==0 for k in ('failed','cancelled','skipped','todo')),'Non-passing test summary')
    return row


def identity_inventory(raw):
    """Reconstruct full parent paths from ordered Node test:start/pass events.

    We pin name paths (and kind), not timings/line numbers or OS-specific paths.
    Repeated names in different files/suites remain distinct. A same-name sibling
    has an explicit occurrence number. Pin the Git test blobs separately, so
    changing assertions requires a reviewed inventory update even if names match.
    """
    require(0<len(raw)<=LIMIT and raw.endswith(b'\n'),'Incomplete event stream')
    events=raw.decode('utf-8','strict').splitlines()
    require(0<len(events)<=50000,'Invalid event count')
    stack=[]; case_paths=defaultdict(list); file_summaries={}; file_top=Counter(); plan=None; total=None
    result_rows=[]; sibling_names=defaultdict(Counter); active_file=None; completed=set()
    for row_text in events:
        require(0<len(row_text)<=16384 and total is None,'Unexpected trailing or oversized event')
        row=read_json(row_text);require(isinstance(row,dict),'Malformed test event');event=row.get('event')
        if event in ('start','pass','fail'):
            base=('event','file','name','depth','line','column')
            keys(row,base if event=='start' else (*base,'number','kind','skip','todo'))
            f=file_name(row['file']);name=row['name'];depth=integer(row['depth']);integer(row['line'],1);integer(row['column'],1)
            require(isinstance(name,str) and 0<len(name)<=1024 and not any(ord(c)<32 and c not in '\n\r\t' for c in name),'Invalid test name')
            require(f not in completed and (active_file is None or f==active_file),'Interleaved or already completed test file')
            active_file=f
            start={k:row[k] for k in base if k!='event'}
            if event=='start':
                require(depth==len(stack) and depth<=32,'Invalid test hierarchy start')
                parent_path=tuple((v['location']['name'],v['occurrence']) for v in stack)
                siblings=sibling_names[(f,parent_path)];siblings[name]+=1
                stack.append({'location':start,'children':0,'plan':None,'occurrence':siblings[name]})
            else:
                require(event=='pass' and row['skip'] is False and row['todo'] is False,'Failed, skipped or todo test case')
                require(stack and depth==len(stack)-1 and start==stack[-1]['location'],'Mismatched test completion')
                kind=row['kind'];require(kind in ('suite','test'),'Unknown test result kind')
                current=stack[-1];require((current['children']==0 and current['plan'] in (None,0)) or current['children']==current['plan'],'Incomplete nested test plan')
                number=integer(row['number'],1)
                if depth:
                    parent=stack[-2];parent['children']+=1;require(number==parent['children'],'Misnumbered nested test result')
                else:
                    file_top[f]+=1;require(number==sum(file_top.values()),'Misnumbered top-level test result')
                result_rows.append((depth,number,name.replace("\n","\\n").replace("\r","\\r").replace("\t","\\t").replace("\\", "\\\\").replace("#", "\\#")))
                case_paths[f].append([kind,[[s['location']['name'],s['occurrence']] for s in stack]])
                stack.pop()
        elif event=='plan':
            keys(row,('event','file','depth','count'));depth=integer(row['depth']);n=integer(row['count'])
            if row['file'] is None:
                require(depth==0 and not stack and active_file is None and plan is None,'Unexpected overall plan')
                plan=n
            else:
                f=file_name(row['file']);require(active_file==f and stack and depth==len(stack) and stack[-1]['plan'] is None,'Unexpected nested plan')
                stack[-1]['plan']=n
        elif event=='summary':
            keys(row,('event','file','success','counts'));require(row['success'] is True and not stack,'Failed or incomplete test summary')
            c=counts(row['counts'])
            if row['file'] is None:
                require(active_file is None and plan==c['topLevel'] and plan==sum(file_top.values()) and file_summaries,'Incomplete overall test plan')
                require(all(sum(v[k] for v in file_summaries.values())==c[k] for k in COUNTS),'Overall and file summaries disagree')
                total=c
            else:
                f=file_name(row['file']);require(f==active_file and f not in completed,'Unexpected file summary')
                paths=case_paths[f];n=sum(p[0]=='test' for p in paths);s=len(paths)-n
                require(n==c['tests'] and s==c['suites'] and file_top[f]==c['topLevel'],'File case count differs from actual events: '+f)
                require(len({canonical(p) for p in paths})==len(paths),'Duplicate case identity within file: '+f)
                file_summaries[f]=c;completed.add(f);active_file=None
        else:
            raise ValueError('Unknown test event')
    require(total is not None and not stack and set(case_paths)==completed,'Missing final summary or incomplete source')
    inventory={'schemaVersion':1,'scope':'NODE_CORE_TEST_IDENTITIES','files':{f:sorted(paths,key=canonical) for f,paths in sorted(case_paths.items())}}
    return inventory,total,result_rows


def tap_check(raw,total,results):
    """Require actual numbered result events, not only a successful summary."""
    require(0<len(raw)<=LIMIT,'Missing/oversized TAP evidence')
    text=raw.decode('utf-8','strict').replace('\r\n','\n')
    require(text.startswith('TAP version 13\n') and text.count('TAP version 13\n')==1,'Expected one Node TAP stream')
    fields={'tests':'tests','pass':'passed','fail':'failed','cancelled':'cancelled','skipped':'skipped','todo':'todo','suites':'suites'}
    for label,key in fields.items():
        require(re.findall(r'^# '+label+r' (\d+)[ \t]*$',text,re.M)==[str(total[key])],'TAP and event summary differ: '+label)
    require(re.findall(r'^1\.\.(\d+)[ \t]*$',text,re.M)==[str(total['topLevel'])],'TAP top-level plan differs')
    require(not re.search(r'^\s*(?:not ok\b|Bail out!|ok .* # (?:SKIP|TODO)\b)',text,re.I|re.M),'TAP contains failed/skipped/todo case')
    require(re.search(r'^# duration_ms [0-9]+(?:\.[0-9]+)?\n',text,re.M) is not None,'TAP duration missing')
    rows=[]
    for indent,n,name in re.findall(r'^( *)ok (\d+) - (.+)$',text,re.M):
        require(len(indent)%4==0,'Invalid TAP nesting')
        rows.append((len(indent)//4,int(n),name))
    require(rows==results,'TAP result rows are missing, reordered or incomplete')
    return total['tests']


def git(root,*args):
    return subprocess.check_output(['git',*args],cwd=root,timeout=90)


def source_identity(root):
    require(not git(root,'status','--porcelain=v1','--untracked-files=all'),'Core test source is not clean')
    commit=git(root,'rev-parse','HEAD').decode().strip();tree=git(root,'rev-parse','HEAD^{tree}').decode().strip()
    require(re.fullmatch(r'[0-9a-f]{64}|[0-9a-f]{40}',commit) and len(tree)==len(commit),'Invalid source identity')
    return {'commit':commit,'tree':tree}


def tracked_test_files(root):
    entries={}
    for row in git(root,'ls-files','-s','-z','--','packages/core/tests').decode('utf-8','strict').split('\0'):
        if not row:continue
        meta,name=row.split('\t',1)
        if PATTERN.fullmatch(name):
            mode,blob,stage=meta.split()
            require(mode in ('100644','100755') and stage=='0' and name not in entries and re.fullmatch(r'[0-9a-f]{40}|[0-9a-f]{64}',blob),'Invalid tracked test identity')
            entries[name]=blob
    require(entries,'No tracked core test files')
    return entries


def evaluate(root,tap_path,event_path):
    root=Path(root).resolve(strict=True);source=source_identity(root)
    tap=bounded(tap_path);raw=bounded(event_path);actual,total,rows=identity_inventory(raw)
    count=tap_check(tap,total,rows)
    actual['sourceBlobs']=tracked_test_files(root)
    require(set(actual['files'])==set(actual['sourceBlobs']),'Tracked core test file inventory differs')
    expected_raw=bounded(root/MANIFEST);expected=read_json(expected_raw)
    require(isinstance(expected,dict) and isinstance(expected.get('files'),dict),'Malformed reviewed core inventory')
    require(expected==actual,'Core test inventory mismatch: '+', '.join(sorted(f for f in set(actual['files'])|set(expected.get('files',{})) if actual['files'].get(f)!=expected.get('files',{}).get(f) or actual['sourceBlobs'].get(f)!=expected.get('sourceBlobs',{}).get(f))[:12]))
    require(source_identity(root)==source,'Core test source changed during verification')
    return {'schemaVersion':1,'scope':'FRESH_CORE_TAP_AND_CASE_IDENTITIES','status':'PASS',**source,
            'tests':count,'suites':total['suites'],'files':len(actual['files']),
            'inventorySha256':sha(expected_raw),'identitySha256':sha(canonical(actual)),
            'tapSha256':sha(tap),'eventSha256':sha(raw)}


def verify(root,tap_path,event_path,report_path):
    result=evaluate(root,tap_path,event_path)
    require(read_json(bounded(report_path))==result,'Core test evidence report differs from raw results or source')
    return result


def run_core(root,tap_path,event_path,report_path,*,coverage=False,workers=None,env=None):
    root=Path(root).resolve(strict=True);source=source_identity(root)
    paths=[Path(p).resolve() for p in (tap_path,event_path,report_path)]
    require(len(set(paths))==3 and all(not p.is_relative_to(root) and not p.exists() and p.parent.is_dir() for p in paths),'Core evidence outputs must be new distinct files outside source')
    require(workers is None or type(workers) is int and 1<=workers<=4,'Invalid core worker budget')
    cmd=['node','--test',*([] if workers is None else ['--test-concurrency='+str(workers)]),'--test-reporter=tap','--test-reporter=./'+REPORTER,'--test-reporter-destination=stdout','--test-reporter-destination='+str(paths[1]),*(['--experimental-test-coverage'] if coverage else []),'packages/core/tests/*.test.ts']
    print('RUN: Node core TAP + case identities (same test stream)',flush=True)
    e=dict(os.environ if env is None else env);e.pop('NODE_OPTIONS',None);e.pop('NODE_PATH',None);e['NO_COLOR']='1';e['FORCE_COLOR']='0'
    with paths[0].open('xb') as log:
        p=subprocess.run(cmd,cwd=root,env=e,stdout=log,stderr=subprocess.STDOUT,timeout=1200)
    if p.returncode!=0:
        text=bounded(paths[0]).decode('utf-8','replace')
        for line in [x for x in text.splitlines() if re.match(r'^ *not ok ',x)][:4]:print(line[:500],flush=True)
        for line in [x for x in text.splitlines() if re.match(r'^# (tests|pass|fail|cancelled|skipped|todo) ',x)][-6:]:print(line,flush=True)
        raise ValueError('Core test execution failed; raw TAP preserved: '+paths[0].name)
    require(source_identity(root)==source,'Core test source changed during execution')
    result=evaluate(root,*paths[:2]);require({k:result[k] for k in source}==source,'Core test source binding changed')
    with paths[2].open('xb') as out:out.write(canonical(result))
    print('CORE TEST IDENTITY PASS:',result['tests'],'tests;',result['files'],'files;',result['identitySha256'],flush=True)
    return result


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('action',choices=('run','verify'));p.add_argument('--root',type=Path,default=Path('.'));p.add_argument('--tap',type=Path,required=True);p.add_argument('--events',type=Path,required=True);p.add_argument('--report',type=Path,required=True);p.add_argument('--coverage',action='store_true');p.add_argument('--workers',type=int);a=p.parse_args()
    if a.action=='run':run_core(a.root,a.tap,a.events,a.report,coverage=a.coverage,workers=a.workers)
    else:print(json.dumps(verify(a.root,a.tap,a.events,a.report),sort_keys=True))

if __name__=='__main__':
    try:main()
    except (ValueError,OSError,subprocess.SubprocessError) as e:print('CORE TEST IDENTITY STOP:',e,file=sys.stderr);sys.exit(1)
