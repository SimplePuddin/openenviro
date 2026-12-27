#!/usr/bin/env python3
"""Stage a bounded, opt-in Pages annex without changing the verified PWA shell."""
from __future__ import annotations
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import shutil
import sys
import time
import zlib
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/sdk'))
import remote_gate

# Exact HTML accepted on Windows and Ubuntu in SDK Readiness #97. A future
# studio change must update this identity through real studio acceptance.
# MIT license refresh. Replacing only the embedded notice reproduces the earlier SHA.
STUDIO_SHA = '4f34511ab6b8e603458da4b05e3245afb0ef2e26b514c05364c0f0b0fb76331f'
STUDIO_BYTES = 248744
# MIT license refresh. Substitution of the prior notice reproduces the OE-110 FIX2 hash.
MATERIAL_SHA = '6c787bebf5affd47b979311eedbfefbe69ce6fe55d23209a7e16ad51790fd944'
MATERIAL_BYTES = 596516
# Exact offline workspace accepted on both OS jobs in PR38EF.
RESIDUE_SHA = '4a1a7acca17f5c2991d112bb4549c2fd20d55933c6e940c5ac9829be62b50134'
RESIDUE_BYTES = 40351
# PR39I candidate offline bytes; new offline and hosted acceptance required.
OWN_SHA = '0fe51804c01d6febba29c6c795f734b9b0336997244c947c9113935a2f3acc73'
OWN_BYTES = 682661
PACK_SHA = '9e0c8a35703cbc1198b186d16226a2056ed1d4d371d9a9f9c58cb6df66dd338b'
PACK_BYTES = 148184
EXTRAS = {'studios/projects.html', 'studios/own-project.html', 'studios/own-project.oehtml', 'studios/residue-storage.html', 'studios/index.html', 'studios/city-thermal.html', 'studios/material-routing.html', 'studios/manifest.json'}
MAX_ANNEX = 1024 * 1024 + 32 * 1024


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    return (json.dumps(value, sort_keys=True, indent=2, ensure_ascii=True, allow_nan=False) + '\n').encode('ascii')


def ident(data):
    return {'bytes': len(data), 'sha256': sha(data)}


def valid_commit(commit):
    require(isinstance(commit, str) and re.fullmatch(r'[0-9a-f]{64}', commit), 'Invalid exact source commit')


def unpack_owned_project(pack):
    """Independent, bounded Python decoder for the exact public program bytes."""
    require(len(pack) == PACK_BYTES and sha(pack) == PACK_SHA, 'Own-project transport identity differs')
    require(pack[:8] == b'OEHOST1\n', 'Invalid own-project transport')
    count = int.from_bytes(pack[8:12], 'big')
    require(1 <= count <= 5, 'Invalid transport block count')
    at, total, parts = 12, 0, []
    for _ in range(count):
        require(at + 8 <= len(pack), 'Truncated block header')
        size, compressed = int.from_bytes(pack[at:at+4], 'big'), int.from_bytes(pack[at+4:at+8], 'big')
        at += 8
        require(0 < size <= 240000 and 0 < compressed <= len(pack)-at and total+size <= 1048576, 'Invalid transport block size')
        obj = zlib.decompressobj(-15)
        raw = obj.decompress(pack[at:at+compressed], size+1)
        require(len(raw) == size and obj.eof and not obj.unused_data and not obj.unconsumed_tail, 'Invalid transport decompression')
        parts.append(raw); total += size; at += compressed
    require(at == len(pack), 'Trailing transport bytes')
    content = json.loads(b''.join(parts).decode('utf-8', errors='strict'))
    require(isinstance(content, list) and len(content) == 3 and isinstance(content[0], str) and isinstance(content[2], str) and isinstance(content[1], list) and len(content[1]) == 70, 'Invalid module inventory')
    imports = {}; last = ''
    for item in content[1]:
        require(isinstance(item, list) and len(item) == 2 and isinstance(item[0], str) and re.fullmatch(r'oe/[A-Za-z][A-Za-z0-9]*', item[0]) and item[0] > last and isinstance(item[1], str), 'Invalid module entry')
        last = item[0]
        imports[last] = 'data:text/javascript;base64,' + base64.b64encode(item[1].encode('utf-8')).decode('ascii')
    html = (content[0] + '<script type="importmap">' + json.dumps({'imports': imports}, separators=(',', ':'), ensure_ascii=True) + '</script>' + content[2]).encode('utf-8')
    require(len(html) == OWN_BYTES and sha(html) == OWN_SHA, 'Restored own-project HTML differs')
    return html


def render_launcher(template):
    require(len(template.encode('utf-8')) <= 16384, 'Own-project launcher template exceeds bound')
    for marker, value in [('@@PACK_BYTES@@', str(PACK_BYTES)), ('@@PACK_SHA@@', PACK_SHA), ('@@OWN_BYTES@@', str(OWN_BYTES)), ('@@OWN_SHA@@', OWN_SHA)]:
        require(template.count(marker) == 1, 'Own-project launcher marker inventory differs')
        template = template.replace(marker, value)
    require('@@' not in template, 'Unresolved own-project launcher marker')
    return template.encode('utf-8')


def annex_bytes(studio, material, residue, own, pack, template, launcher, commit, projects):
    valid_commit(commit)
    require(len(studio) == STUDIO_BYTES and sha(studio) == STUDIO_SHA, 'Studio bytes differ from exact accepted HTML')
    require(len(material) == MATERIAL_BYTES and sha(material) == MATERIAL_SHA, 'Material routing Studio bytes differ from exact accepted HTML')
    require(len(residue) == RESIDUE_BYTES and sha(residue) == RESIDUE_SHA, 'Residue workspace bytes differ from exact accepted HTML')
    require(unpack_owned_project(pack) == own, 'Own-project transport does not reproduce original HTML')
    launch = render_launcher(launcher)
    require(0 < len(projects) <= 16384, 'Project page exceeds bound')
    script = re.findall(b'<script>(.*?)</script>', projects, re.S)
    require(len(script)==1 and b"script-src 'sha256-"+base64.b64encode(hashlib.sha256(script[0]).digest())+b"';" in projects,
            'Project script identity differs')
    require(0 < len(studio) <= 1024*1024 and 0 < len(material) <= 1024*1024, 'Individual Studio exceeds file bound')
    require(len(template.encode('utf-8')) <= 32768, 'Catalog template exceeds bound')
    text = template
    for marker, value, count in [('@@SHA256@@', STUDIO_SHA, 1), ('@@COMMIT@@', commit, 1), ('@@SIZE@@', f'{len(studio)/1024:.1f}', 3), ('@@MATERIAL_SHA256@@', MATERIAL_SHA, 1), ('@@MATERIAL_SIZE@@', f'{len(material)/1024:.1f}', 3), ('@@RESIDUE_SHA256@@', RESIDUE_SHA, 1), ('@@RESIDUE_SIZE@@', f'{len(residue)/1024:.1f}', 3), ('@@OWN_SHA256@@', OWN_SHA, 1), ('@@OWN_PACK_SIZE@@', f'{len(pack)/1024:.1f}', 3)]:
        require(text.count(marker) == count, 'Invalid catalog marker inventory')
        text = text.replace(marker, value)
    require('@@' not in text, 'Unresolved catalog marker')
    index = text.encode('utf-8')
    manifest = canonical({'schemaVersion': 1, 'scope': 'OPTIONAL_HOSTED_STUDIO_NOT_PWA_CACHE', 'sourceCommit': commit,
                          'catalog': {'path': 'index.html', **ident(index)},
                          'projects': {'path': 'projects.html', **ident(projects), 'automaticCache': False},
                          'studios': [{'id': 'city-thermal', 'path': 'city-thermal.html', **ident(studio),
                                       'languages': ['en', 'tr', 'de'], 'offlineUse': 'EXPLICIT_HTML_DOWNLOAD',
                                       'automaticCache': False},
                                      {'id': 'material-routing', 'path': 'material-routing.html', **ident(material),
                                       'languages': ['en', 'tr', 'de'], 'offlineUse': 'EXPLICIT_HTML_DOWNLOAD',
                                       'automaticCache': False},
                                      {'id': 'residue-storage', 'path': 'residue-storage.html', **ident(residue),
                                       'languages': ['en', 'tr', 'de'], 'offlineUse': 'EXPLICIT_HTML_DOWNLOAD',
                                       'automaticCache': False}],
                          'ownProject': {'id': 'own-project', 'path': 'own-project.html', **ident(launch),
                                         'transport': {'path': 'own-project.oehtml', **ident(pack), 'format': 'OEHOST1'},
                                         'offlineHtml': ident(own), 'languages': ['en', 'tr', 'de'],
                                         'offlineUse': 'VERIFIED_RECONSTRUCTED_HTML_DOWNLOAD', 'automaticCache': False}})
    files = {'studios/projects.html': projects, 'studios/index.html': index, 'studios/city-thermal.html': studio, 'studios/material-routing.html': material, 'studios/residue-storage.html': residue, 'studios/manifest.json': manifest, 'studios/own-project.html': launch, 'studios/own-project.oehtml': pack}
    require(sum(map(len, files.values())) <= MAX_ANNEX, 'Hosted annex exceeds separate bound')
    return files


def inspect_stage(dist, staged, files):
    shell, core = remote_gate.inspect_dist(dist)
    require(not any(n.casefold().startswith('studios/') or n.casefold() == 'studios' for n in core), 'Core/annex path collision')
    names = set()
    for p in staged.rglob('*'):
        require(not p.is_symlink(), 'Symlink in staged Pages')
        if p.is_file():
            names.add(p.relative_to(staged).as_posix())
        else:
            require(p.is_dir(), 'Unsupported staged Pages object')
    require(names == set(core) | EXTRAS, 'Staged Pages file inventory differs')
    for name, entry in core.items():
        raw = (staged / name).read_bytes()
        require(len(raw) == entry['size'] and sha(raw) == entry['sha256'] and raw == (dist / name).read_bytes(), 'Core byte mismatch: ' + name)
    require(set(files) == EXTRAS, 'Annex inventory differs')
    for name, expected in files.items():
        require((staged / name).read_bytes() == expected, 'Annex byte mismatch: ' + name)
    return {'status': 'PASS', 'scope': 'PAGES_STAGING_NOT_LIVE_ACCEPTANCE', 'shell': shell['version'],
            'coreFiles': len(core), 'coreBytes': sum(x['size'] for x in core.values()), 'coreByteMatch': True,
            'annexFiles': {name: ident(data) for name, data in sorted(files.items())},
            'annexBytes': sum(map(len, files.values())), 'automaticCache': False}


def stage(root, dist, studio, material, residue, own, pack, out, commit):
    root, dist, studio, material, residue, own, pack, out = map(Path, (root, dist, studio, material, residue, own, pack, out))
    root, dist = root.resolve(strict=True), dist.resolve(strict=True)
    require(studio.is_file() and not studio.is_symlink() and studio.stat().st_size == STUDIO_BYTES, 'Invalid studio source file')
    require(material.is_file() and not material.is_symlink() and material.stat().st_size == MATERIAL_BYTES, 'Invalid material routing Studio source file')
    require(residue.is_file() and not residue.is_symlink() and residue.stat().st_size == RESIDUE_BYTES, 'Invalid residue workspace source file')
    require(own.is_file() and not own.is_symlink() and own.stat().st_size == OWN_BYTES, 'Invalid own-project HTML source file')
    require(pack.is_file() and not pack.is_symlink() and pack.stat().st_size == PACK_BYTES, 'Invalid own-project transport source file')
    require(not out.exists() and not out.is_symlink(), 'Staging output must be new')
    out = out.resolve()
    require(not out.is_relative_to(root) and not out.is_relative_to(dist), 'Staging must remain outside source and core distribution')
    files = annex_bytes(studio.read_bytes(), material.read_bytes(), residue.read_bytes(), own.read_bytes(), pack.read_bytes(), (root/'tools/studios/catalog.html').read_text(encoding='utf-8'), (root/'tools/studios/owned-project-hosted.html').read_text(encoding='utf-8'), commit,
                        (root/'tools/studios/projects.html').read_text(encoding='utf-8').encode('utf-8'))
    _, core = remote_gate.inspect_dist(dist)
    require(not any(n.casefold().startswith('studios/') or n.casefold() == 'studios' for n in core), 'Core/annex path collision')
    out.mkdir()
    try:
        for name in core:
            target = out / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes((dist / name).read_bytes())
        for name, raw in files.items():
            target = out / name
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open('xb') as f:
                f.write(raw)
        report = inspect_stage(dist, out, files)
        return {**report, 'sourceCommit': commit}
    except BaseException:
        shutil.rmtree(out)
        raise


def verify_live(staged, report, commit, attempts=8, *, fetch=None, pause=None):
    """Compare every optional hosted byte, independently of core Pages checks."""
    valid_commit(commit)
    require(type(attempts) is int and 1 <= attempts <= 8, 'Invalid attempt count')
    require(report.get('status') == 'PASS' and report.get('sourceCommit') == commit and report.get('coreByteMatch') is True and report.get('automaticCache') is False, 'Missing exact staging acceptance')
    require(set(report['annexFiles']) == EXTRAS, 'Invalid annex report paths')
    staged = Path(staged).resolve(strict=True)
    expected = {}
    for name, metadata in report['annexFiles'].items():
        p = staged / name
        require(p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(staged), 'Invalid local annex path')
        require(p.stat().st_size <= MAX_ANNEX, 'Invalid local annex size')
        raw = p.read_bytes()
        require(ident(raw) == metadata, 'Local annex byte mismatch: ' + name)
        expected[name] = raw
    require(sum(map(len, expected.values())) == report['annexBytes'] <= MAX_ANNEX, 'Invalid annex size evidence')
    require(ident(expected['studios/city-thermal.html']) == {'bytes': STUDIO_BYTES, 'sha256': STUDIO_SHA}, 'Unaccepted studio bytes')
    require(ident(expected['studios/material-routing.html']) == {'bytes': MATERIAL_BYTES, 'sha256': MATERIAL_SHA}, 'Unaccepted material routing Studio bytes')
    require(ident(expected['studios/residue-storage.html']) == {'bytes': RESIDUE_BYTES, 'sha256': RESIDUE_SHA}, 'Unaccepted residue workspace bytes')
    require(ident(unpack_owned_project(expected['studios/own-project.oehtml'])) == {'bytes': OWN_BYTES, 'sha256': OWN_SHA}, 'Unaccepted own-project transport')
    fetch = fetch or remote_gate.fetch
    pause = pause or time.sleep
    last = {'status': 'UNAVAILABLE'}
    for i in range(attempts):
        query = f'?oe={commit}&verify={i}-{time.time_ns()}'
        try:
            order = ['studios/manifest.json', 'studios/index.html', 'studios/projects.html', 'studios/city-thermal.html', 'studios/material-routing.html', 'studios/residue-storage.html', 'studios/own-project.html', 'studios/own-project.oehtml', 'studios/manifest.json']
            require(set(order)==EXTRAS and order[0]==order[-1]=='studios/manifest.json', 'Incomplete live comparison')
            for name in order:
                raw = fetch(remote_gate.PAGES + quote(name, safe='/') + query, len(expected[name]))
                if raw != expected[name]:
                    last = {'status': 'ASSET_MISMATCH', 'asset': name}
                    break
            else:
                return {'status': 'PASS', 'scope': 'HOSTED_OPTIONAL_ANNEX_BYTE_MATCH', 'sourceCommit': commit,
                        'filesCompared': len(expected), 'annexBytes': report['annexBytes'], 'localByteMatch': True,
                        'studioSha256': STUDIO_SHA, 'materialStudioSha256': MATERIAL_SHA, 'residueStudioSha256': RESIDUE_SHA, 'ownProjectHtmlSha256': OWN_SHA, 'ownProjectPackSha256': PACK_SHA, 'automaticCache': False}
        except (OSError, ValueError, KeyError, TypeError) as exc:
            last = {'status': 'UNAVAILABLE', 'reason': type(exc).__name__}
        if i+1 < attempts:
            pause(15)
    return last


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=ROOT)
    parser.add_argument('--dist', type=Path, required=True)
    parser.add_argument('--studio', type=Path, required=True)
    parser.add_argument('--material-studio', type=Path, required=True)
    parser.add_argument('--residue-studio', type=Path, required=True)
    parser.add_argument('--own-project', type=Path, required=True)
    parser.add_argument('--own-pack', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--commit', required=True)
    parser.add_argument('--report', type=Path, required=True)
    a = parser.parse_args()
    report = stage(a.root, a.dist, a.studio, a.material_studio, a.residue_studio, a.own_project, a.own_pack, a.out, a.commit)
    with a.report.open('xb') as f:
        f.write(canonical(report))
    print(json.dumps(report, sort_keys=True))


if __name__ == '__main__':
    main()
