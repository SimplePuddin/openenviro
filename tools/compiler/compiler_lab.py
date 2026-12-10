#!/usr/bin/env python3
"""Exact-source Linux npm cache replay; no dependency/runtime redistribution."""
from __future__ import annotations
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys
import tempfile

import capsule
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools/development'))
from product_preflight import git_identity, measure
from ci_preflight import clean_identity


def require(condition, message):
    if not condition: raise ValueError(message)


def command(args,cwd,env,timeout):
    print('COMPILER LAB:',args[0],args[1],flush=True)
    subprocess.run(args,cwd=cwd,env=env,check=True,timeout=timeout)


def isolated_env(home,cache):
    home.mkdir(parents=True,exist_ok=False)
    config=home/'user.npmrc';config.touch()
    glob=home/'global.npmrc';glob.touch()
    return {'PATH':os.environ['PATH'],'HOME':str(home),'LANG':'C.UTF-8','CI':'true',
            'npm_config_userconfig':str(config),'npm_config_globalconfig':str(glob),
            'npm_config_cache':str(cache),'npm_config_registry':'https://registry.npmjs.org/',
            'npm_config_audit':'false','npm_config_fund':'false','npm_config_fetch_retries':'1',
            'PYTHONDONTWRITEBYTECODE':'1'}


def run_lab(root,out):
    out=Path(out).resolve();require(not out.is_relative_to(root) and not out.exists(),'Use new report outside source')
    out.parent.mkdir(parents=True,exist_ok=True)
    report={'schemaVersion':1,'scope':'HOSTED_LINUX_LOCKED_NPM_REPLAY','status':'FAIL',
            'redistribution':'NONE_LOCAL_TEMPORARY_CAPSULE_ONLY','browserAcceptance':'NOT_ASSERTED',
            'networkScope':'NPM_OFFLINE_RESOLUTION_NOT_OS_ISOLATION',
            'phase':'source',**git_identity(root)}
    try:
        require(sys.platform.startswith('linux') and platform.machine() in ('x86_64','AMD64'),'Linux x64 lab required')
        identity=clean_identity(root)
        require(not (root/'apps/web/node_modules').exists() and not (root/'apps/web/dist').exists(),'Require fresh isolated CI checkout')
        report['phase']='runtime'
        node=subprocess.check_output(['node','--version'],cwd=root,text=True,timeout=15).strip()
        npm=subprocess.check_output(['npm','--version'],cwd=root,text=True,timeout=15).strip()
        require(re.fullmatch(r'v24\.\d+\.\d+',node) is not None and re.fullmatch(r'\d+\.\d+\.\d+',npm) is not None,'Node 24 and npm required')
        report.update(node=node,npm=npm,platform='linux-x64',python=platform.python_version())
        lock=root/'apps/web/package-lock.json'; contract=capsule.lock_contract(lock)
        report.update(lockSha256=contract['lockSha256'],lockedTarballs=len(contract['hashes']))
        with tempfile.TemporaryDirectory(prefix='oe-compiler-',dir=out.parent) as td:
            tmp=Path(td);online_cache=tmp/'online-cache';offline_cache=tmp/'offline-cache';archive=tmp/'capsule.zip'
            online=isolated_env(tmp/'online-home',online_cache)
            report['phase']='online-install'
            command(['npm','ci','--no-audit','--no-fund'],root/'apps/web',online,300)
            report['phase']='online-build'
            command(['npm','run','build'],root/'apps/web',online,300)
            before=measure(root,root/'apps/web/dist');report['online']=before
            report['phase']='capsule'
            meta=capsule.export(lock,online_cache,archive)
            seeded=capsule.seed(lock,archive,offline_cache)
            report['capsule']={'sha256':seeded['capsuleSha256'],'included':len(meta['included']),'missingLockedTarballs':len(meta['missing']), 'bytes':archive.stat().st_size}
            offline=isolated_env(tmp/'offline-home',offline_cache);offline['npm_config_offline']='true'
            # npm ci removes the previous node_modules, including TS build caches.
            # This proves npm offline resolution, not OS-level network isolation of lifecycle scripts.
            report['phase']='offline-install'
            command(['npm','ci','--offline','--no-audit','--no-fund'],root/'apps/web',offline,300)
            report['phase']='offline-build'
            command(['npm','run','build'],root/'apps/web',offline,300)
            after=measure(root,root/'apps/web/dist');report['offline']=after
            require(after==before,'Offline replay differs from online production bytes or metrics')
            require(hashlib.sha256(lock.read_bytes()).hexdigest()==contract['lockSha256'],'Lockfile changed')
            require(clean_identity(root)==identity,'Tracked source identity changed')
            report['phase']='complete';report['status']='PASS';report['byteMatch']=True
        print('COMPILER LAB PASS: fresh npm offline replay matches online distribution',flush=True)
    finally:
        with out.open('x',encoding='utf-8') as f:json.dump(report,f,indent=2,sort_keys=True);f.write('\n')


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',required=True,type=Path);a=p.parse_args()
    try:run_lab(ROOT,a.out);return 0
    except (OSError,ValueError,KeyError,TypeError,subprocess.SubprocessError) as exc:
        print('COMPILER LAB STOP:',type(exc).__name__,str(exc),file=sys.stderr);return 1

if __name__=='__main__':sys.exit(main())
