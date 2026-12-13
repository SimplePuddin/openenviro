"""Private package-manager caches. No worktree, dependency tree or test results."""
import base64
import hashlib
import json
import os
from pathlib import Path
import platform
import sys


def cache_key(root, package, runtime):
    if package not in ('apps/web', 'packages/connect', 'packages/python'):
        raise ValueError('Unknown package')
    python = package == 'packages/python'
    paths = (['packages/python/pyproject.toml', 'tools/sdk/ci_bootstrap.py']
             if python else [package + '/package-lock.json', package + '/package.json'])
    key = hashlib.sha256()
    for value in (sys.platform, platform.machine(), package, runtime):
        key.update(value.encode() + b'\0')
    for path in paths:
        raw = (root / path).read_bytes()
        key.update(hashlib.sha256(raw).digest())
        if path.endswith('package-lock.json'):
            data = json.loads(raw)
            if data.get('lockfileVersion') != 3 or len(data.get('packages', {})) < 2:
                raise ValueError('Missing dependency inventory')
            for name, entry in data['packages'].items():
                if name == '':
                    continue
                algo, _, encoded = entry.get('integrity','').partition('-')
                if (not entry.get('resolved','').startswith('https://registry.npmjs.org/')
                        or algo != 'sha512' or len(base64.b64decode(encoded, validate=True)) != 64):
                    raise ValueError('Locked public registry and SHA-512 integrity required for '+name)
    return key.hexdigest()


def private_cache(base, root, package, runtime):
    base = Path(base).resolve(strict=True)
    if (base / 'OpenEnviro').is_relative_to(root.resolve()):
        raise ValueError('Cache location is inside source')
    key = cache_key(root, package, runtime)
    parent = base
    for component in ('OpenEnviro', 'downloads-v1', package.split('/')[-1], key[:32]):
        child = parent / component
        child.mkdir(mode=0o700, exist_ok=True)
        if child.is_symlink() or child.resolve() != child or child.is_relative_to(root.resolve()):
            raise ValueError('Unsafe package cache directory')
        if os.name != 'nt' and child.stat().st_uid != os.getuid():
            raise ValueError('Unexpected cache owner')
        parent = child
    return str(parent)
