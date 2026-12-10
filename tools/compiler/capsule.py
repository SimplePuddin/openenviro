#!/usr/bin/env python3
"""Narrow Linux npm cache transport, not a build/release acceptance tool.

Only SHA-512 addressed registry tarballs named by a specific lockfile can be
exported. No npm cache indexes, request headers, configs or logs are copied.
An incomplete capsule remains incomplete until a fresh offline install passes.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit
import zipfile

MAX_TOTAL = 512 * 1024 * 1024
MAX_META = 2 * 1024 * 1024
MAX_PACKAGE = 128 * 1024 * 1024
MAX_ENTRIES = 5000
HEX = re.compile(r"[0-9a-f]{128}\Z")


def require(test, message):
    if not test:
        raise ValueError(message)


def sha256(path):
    with Path(path).open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def lock_contract(path):
    path = Path(path)
    raw = path.read_bytes()
    require(len(raw) <= MAX_META * 4, 'lockfile too large')
    obj = json.loads(raw)
    require(obj.get('lockfileVersion') == 3, 'expected npm lockfile v3')
    packages = obj.get('packages')
    require(isinstance(packages, dict) and '' in packages, 'missing root package')
    require(1 < len(packages) <= MAX_ENTRIES, 'unexpected package count')
    hashes = set()
    for key, val in packages.items():
        if not key:
            continue
        require(key.startswith('node_modules/') and '\\' not in key and all(p not in ('', '.', '..') for p in key.split('/')), 'unexpected package path')
        u = urlsplit(val.get('resolved', ''))
        require(u.scheme == 'https' and u.netloc == 'registry.npmjs.org' and u.path.endswith('.tgz') and not u.query and not u.fragment, 'non-public or unsupported registry entry')
        s = val.get('integrity', '')
        require(s.startswith('sha512-'), 'missing SHA-512 integrity')
        digest = base64.b64decode(s[7:], validate=True)
        require(len(digest) == 64, 'wrong SHA-512 length')
        hashes.add(digest.hex())
    return {'schema':1, 'lockSha256':hashlib.sha256(raw).hexdigest(), 'packageCount':len(packages)-1, 'hashes':sorted(hashes)}


def content_path(cache, digest):
    require(bool(HEX.fullmatch(digest)), 'bad digest')
    root = Path(cache).resolve()
    file = root / '_cacache' / 'content-v2' / 'sha512' / digest[:2] / digest[2:4] / digest[4:]
    require(file.resolve().is_relative_to(root), 'cache content escapes root')
    return file


def digest_stream(inp, out=None, limit=MAX_PACKAGE):
    h = hashlib.sha512()
    n = 0
    while True:
        chunk = inp.read(1024 * 1024)
        if not chunk:
            break
        n += len(chunk)
        require(n <= limit, 'content size limit exceeded')
        h.update(chunk)
        if out is not None:
            out.write(chunk)
    return n, h.hexdigest()


def export(lock, cache, output):
    c = lock_contract(lock)
    output = Path(output)
    require(not output.exists(), 'refuse to overwrite capsule')
    require(output.parent.is_dir(), 'output parent missing')
    files = {}
    total = 0
    for digest in c['hashes']:
        file = content_path(cache, digest)
        if not file.exists():
            continue
        require(file.is_file() and not file.is_symlink(), 'invalid cache content file')
        with file.open('rb') as f:
            n, h = digest_stream(f)
        require(h == digest and n > 0, 'cache content integrity mismatch')
        total += n
        require(total <= MAX_TOTAL, 'capsule size limit exceeded')
        files[digest] = n
    require(files, 'no matching locked tarballs in cache')
    meta = {**c, 'included':files, 'missing':sorted(set(c['hashes']) - files.keys()), 'scope':'LOCKED_REGISTRY_TARBALLS_ONLY', 'acceptance':'OFFLINE_INSTALL_NOT_PROVEN'}
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        temp = Path(tmp)/'capsule.zip'
        with zipfile.ZipFile(temp, 'w', compression=zipfile.ZIP_STORED) as z:
            z.writestr('manifest.json', json.dumps(meta,sort_keys=True,indent=2)+'\n')
            for digest in sorted(files):
                z.write(content_path(cache,digest), f'tarballs/{digest}.tgz')
        validate(lock, temp)
        # Avoid overwrite even if another process created the target during export.
        os.link(temp,output)
    return meta


def validate(lock, capsule, extract_dir=None):
    c = lock_contract(lock)
    with zipfile.ZipFile(capsule) as z:
        infos = z.infolist()
        names = [i.filename for i in infos]
        require(len(names) <= MAX_ENTRIES and len(names) == len(set(names)), 'duplicate or excess archive paths')
        require(all(not i.is_dir() and not stat.S_ISLNK(i.external_attr >> 16) and not (i.flag_bits & 1) for i in infos), 'unsupported archive entry')
        require('manifest.json' in names and z.getinfo('manifest.json').file_size <= MAX_META, 'missing or oversized manifest')
        m = json.loads(z.read('manifest.json'))
        require(all(m.get(k) == v for k,v in c.items()), 'capsule belongs to a different lockfile')
        require(m.get('scope') == 'LOCKED_REGISTRY_TARBALLS_ONLY' and m.get('acceptance') == 'OFFLINE_INSTALL_NOT_PROVEN', 'wrong capsule scope')
        inc = m.get('included')
        require(isinstance(inc,dict) and inc and set(inc).issubset(c['hashes']), 'invalid included hashes')
        require(m.get('missing') == sorted(set(c['hashes']) - inc.keys()), 'inconsistent missing hash list')
        expected = {'manifest.json'} | {f'tarballs/{h}.tgz' for h in inc}
        require(set(names) == expected, 'unexpected archive content')
        require(all(type(n) is int and 0 < n <= MAX_PACKAGE for n in inc.values()) and sum(inc.values()) <= MAX_TOTAL, 'invalid capsule size ledger')
        for digest,n in sorted(inc.items()):
            key = f'tarballs/{digest}.tgz'
            require(z.getinfo(key).file_size == n, 'tarball size mismatch')
            with z.open(key) as inp:
                if extract_dir is None:
                    size,h = digest_stream(inp)
                else:
                    with (Path(extract_dir)/f'{digest}.tgz').open('xb') as out:
                        size,h = digest_stream(inp,out)
            require(size == n and h == digest, 'tarball SHA-512 mismatch')
    return m


def seed(lock, capsule, cache):
    require(sys.platform.startswith('linux'), 'prototype supports Linux only')
    npm=shutil.which('npm')
    require(npm, 'npm not installed')
    cache=Path(cache).resolve()
    require(not cache.exists() and cache.parent.is_dir(), 'use a fresh cache path')
    with tempfile.TemporaryDirectory(dir=cache.parent) as tmp:
        temp=Path(tmp);tarballs=temp/'tarballs';tarballs.mkdir()
        meta=validate(lock,capsule,tarballs)
        config=temp/'empty-user.npmrc';config.touch()
        globalconfig=temp/'empty-global.npmrc';globalconfig.touch()
        newcache=temp/'cache';newcache.mkdir()
        # Explicitly no inherited npm configuration or authentication.
        env={'PATH':os.environ['PATH'],'HOME':str(temp),'LANG':'C.UTF-8','npm_config_userconfig':str(config),'npm_config_globalconfig':str(globalconfig),'npm_config_cache':str(newcache),'npm_config_offline':'true','npm_config_audit':'false','npm_config_fund':'false','npm_config_fetch_retries':'0'}
        for path in sorted(tarballs.iterdir()):
            result=subprocess.run([npm,'cache','add',str(path),'--offline','--ignore-scripts','--no-audit','--no-fund'],cwd=temp,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=60)
            require(result.returncode==0,'offline npm cache seed failed')
        # Check actual cache content bytes before delivering the fresh cache.
        for h,n in meta['included'].items():
            file=content_path(newcache,h)
            with file.open('rb') as f:
                size,got=digest_stream(f)
            require(size==n and got==h,'seeded npm cache did not preserve SRI bytes')
        require(not cache.exists(),'cache path was created concurrently')
        newcache.rename(cache)
    return {'status':'SEEDED_NOT_INSTALLED','lockSha256':meta['lockSha256'],'seeded':len(meta['included']),'missing':len(meta['missing']),'capsuleSha256':sha256(capsule)}


def main():
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest='cmd',required=True)
    for cmd in ('inventory','export','verify','seed'):
        a=sub.add_parser(cmd);a.add_argument('--lock',type=Path,required=True)
        if cmd in ('export','seed'):a.add_argument('--cache',type=Path,required=True)
        if cmd!='inventory':a.add_argument('--capsule',type=Path,required=True)
    a=p.parse_args()
    try:
        if a.cmd=='inventory': r=lock_contract(a.lock);r['uniqueTarballs']=len(r.pop('hashes'))
        elif a.cmd=='export':r=export(a.lock,a.cache,a.capsule)
        elif a.cmd=='verify':r=validate(a.lock,a.capsule)
        else:r=seed(a.lock,a.capsule,a.cache)
        print(json.dumps(r,indent=2,sort_keys=True));return 0
    except (OSError,ValueError,RuntimeError,KeyError,TypeError,zipfile.BadZipFile,subprocess.SubprocessError) as e:
        print('STOP:',str(e),file=sys.stderr);return 1

if __name__=='__main__':raise SystemExit(main())
