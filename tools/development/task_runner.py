#!/usr/bin/env python3
"""Bounded execution of explicit, independent read-only preflight commands.
No test-result cache, retries, shell expansion or acceptance on partial success.
"""
from __future__ import annotations
import concurrent.futures as cf
import ctypes
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import time


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def available_memory():
    """Conservative bytes available; unknown is a serial fallback."""
    try:
        if os.name == 'nt':
            class Memory(ctypes.Structure):
                _fields_ = [('length', ctypes.c_ulong), ('load', ctypes.c_ulong)] + [(k, ctypes.c_ulonglong) for k in ('totalPhys','availPhys','totalPageFile','availPageFile','totalVirtual','availVirtual','availExtendedVirtual')]
            state = Memory();state.length=ctypes.sizeof(state)
            return int(state.availPhys) if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(state)) else None
        match=re.search(r'^MemAvailable:\s+(\d+)\s+kB',Path('/proc/meminfo').read_text(),re.M)
        if not match:return None
        result=int(match[1])*1024
        # Respect container memory constraints when present; never increase the host estimate.
        limit=Path('/sys/fs/cgroup/memory.max');used=Path('/sys/fs/cgroup/memory.current')
        if limit.is_file() and used.is_file():
            raw=limit.read_text().strip()
            if raw!='max':result=min(result,max(0,int(raw)-int(used.read_text())))
        return result
    except (OSError,ValueError,AttributeError):return None


def available_cpu():
    count = getattr(os, 'process_cpu_count', os.cpu_count)() or 1
    try:
        if hasattr(os, 'sched_getaffinity'):
            count = min(count, len(os.sched_getaffinity(0)))
        quota = Path('/sys/fs/cgroup/cpu.max')
        if quota.is_file():
            value, period = quota.read_text().split()
            if value != 'max':
                count = min(count, int(value) // int(period))
    except (OSError, ValueError, ZeroDivisionError):
        return 1
    return max(count, 1)


def worker_budget(cpu=None,memory=None,cap=4):
    if cpu is None:cpu=available_cpu()
    if memory is None:memory=available_memory()
    require(type(cpu) is int and cpu>0 and type(cap) is int and 1<=cap<=4,'Invalid worker limits')
    if memory is None:return 1
    require(type(memory) is int and memory>=0,'Invalid memory estimate')
    gib=1024**3
    # Reserve 2 GiB for OS/IDE and 1.5 GiB per task; one task may run on smaller hosts.
    return max(1,min(cap,max(1,cpu//2),max(1,(memory-2*gib)//(3*gib//2))))


def validate(tasks):
    require(isinstance(tasks,list) and 0<len(tasks)<=64,'Invalid tasks')
    seen=set()
    for row in tasks:
        require(set(row)=={'id','argv','timeout'},'Unexpected task fields')
        ident=row['id'];argv=row['argv'];timeout=row['timeout']
        require(isinstance(ident,str) and re.fullmatch('[a-z0-9-]{1,64}',ident) and ident not in seen,'Invalid or duplicate task ID')
        seen.add(ident)
        # Only the audited Node test / no-emit TypeScript compiler invocations.
        require(isinstance(argv,list) and len(argv)>2 and all(isinstance(s,str) and s and '\0' not in s for s in argv),'Invalid argv')
        require(argv[0]=='node' and (argv[1]=='--test' or (Path(argv[1]).name=='tsc' and argv[2]=='--noEmit')),'Command outside parallel allowlist')
        require(type(timeout) is int and 1<=timeout<=5400,'Invalid timeout')
    return tasks


def run_tasks(tasks,root,out,env,*,workers=None):
    """All eligible commands are executed exactly once or explicitly not started after failure.
    Caller must establish that the commands do not share writable state.
    """
    validate(tasks);root=Path(root).resolve(strict=True);out=Path(out).resolve()
    require(not out.is_relative_to(root),'Task evidence must be outside source tree')
    workers=worker_budget() if workers is None else workers
    require(type(workers) is int and 1<=workers<=4,'Invalid concurrency')
    out.mkdir(exist_ok=False);start=time.perf_counter()
    def run_one(row):
        t=time.perf_counter();log=out/(row['id']+'.log')
        with log.open('xb') as stream:
            try:
                # No shell. NODE_OPTIONS/PYTHONPATH policies are the caller's responsibility.
                with subprocess.Popen(row['argv'],cwd=root,env=env,stdout=stream,stderr=subprocess.STDOUT,**({'creationflags':subprocess.CREATE_NEW_PROCESS_GROUP} if os.name=='nt' else {'start_new_session':True})) as p:
                    try:rc=p.wait(timeout=row['timeout']);status='PASS' if rc==0 else 'FAIL'
                    except subprocess.TimeoutExpired:
                        if os.name=='nt':
                            try:subprocess.run(['taskkill','/PID',str(p.pid),'/T','/F'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=10,check=False)
                            except (OSError,subprocess.SubprocessError):pass
                            if p.poll() is None:p.kill()
                        else:
                            try:os.killpg(p.pid,signal.SIGKILL)
                            except ProcessLookupError:pass
                        p.wait();rc=None;status='TIMEOUT'
            except OSError:rc=None;status='START_FAILED'
        return {'id':row['id'],'status':status,'returnCode':rc,'elapsedSeconds':round(time.perf_counter()-t,6),'log':log.name}
    results={};next_index=0;active={};failed=False
    with cf.ThreadPoolExecutor(max_workers=workers) as pool:
        while active or (next_index<len(tasks) and not failed):
            while not failed and len(active)<workers and next_index<len(tasks):
                row=tasks[next_index];next_index+=1;active[pool.submit(run_one,row)]=row['id']
            if not active:break
            done,_=cf.wait(active,return_when=cf.FIRST_COMPLETED)
            for future in done:
                ident=active.pop(future);result=future.result();results[ident]=result
                print('Preflight:',ident,result['status'],f"{result['elapsedSeconds']:.2f}s",flush=True)
                if result['status']!='PASS':failed=True
    rows=[results.get(row['id'],{'id':row['id'],'status':'NOT_STARTED_AFTER_FAILURE','returnCode':None,'elapsedSeconds':0,'log':None}) for row in tasks]
    report={'schemaVersion':1,'scope':'INDEPENDENT_NATIVE_PREFLIGHTS','workers':workers,'status':'PASS' if all(r['status']=='PASS' for r in rows) else 'FAIL','elapsedSeconds':round(time.perf_counter()-start,6),'sumTaskSeconds':round(sum(r['elapsedSeconds'] for r in rows),6),'tasks':rows,'cacheUsed':False}
    (out/'report.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
    require(report['status']=='PASS','Independent preflight group failed; no serial retry or acceptance')
    return report
