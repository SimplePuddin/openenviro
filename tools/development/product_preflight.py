#!/usr/bin/env python3
"""Early production asset gate: static evidence only, never browser acceptance."""
from __future__ import annotations
import argparse
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools/sdk'))
from quality import check_shell, clean_env  # noqa: E402
from remote_gate import inspect_dist  # noqa: E402


class Index(HTMLParser):
    """Parse the generated index contract; the real DOM is checked separately."""
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.result = {'lang':'','title':'','roots':0,'description':'','viewport':'','noscript':False,
                       'ogTitle':'','ogDescription':'','ogImage':'','scripts':[],'links':[]}
        self.capture = None
        self.seen = set()

    def handle_starttag(self, tag, pairs):
        a = dict(pairs)
        if len(a) != len(pairs):
            raise ValueError('Duplicate HTML attribute')
        r = self.result
        if a.get('id') == 'root': r['roots'] += 1
        if tag == 'html': r['lang'] = a.get('lang','')
        if tag in ('title','noscript'):
            self.capture = tag
        if tag == 'meta':
            key = {'description':'description','viewport':'viewport','og:title':'ogTitle','og:description':'ogDescription','og:image':'ogImage'}.get(a.get('name') or a.get('property'))
            if key:
                if key in self.seen: raise ValueError('Duplicate startup metadata')
                self.seen.add(key); r[key] = a.get('content','')
        if tag == 'script': r['scripts'].append({'type':a.get('type'),'src':a.get('src')})
        if tag == 'link' and 'href' in a:
            r['links'].append({'rel':a.get('rel',''),'href':a['href'],'as':a.get('as'),'presentationData':a.get('data-oe-presentation-data')})

    def handle_data(self, data):
        if self.capture == 'title': self.result['title'] += data
        if self.capture == 'noscript' and data.strip(): self.result['noscript'] = True

    def handle_endtag(self, tag):
        if tag == self.capture: self.capture = None


def parse_index(text):
    parser = Index(); parser.feed(text); parser.close(); return parser.result


def fingerprint(dist):
    h = hashlib.sha256()
    # Compare relative path components case-sensitively, independent of the
    # host's Path flavor. WindowsPath ordering case-folds names; the same
    # distribution must retain the historical POSIX digest on every host.
    for path in sorted(dist.rglob('*'), key=lambda p: p.relative_to(dist).parts):
        if path.is_file():
            name = path.relative_to(dist).as_posix()
            h.update((name + '\0' + hashlib.sha256(path.read_bytes()).hexdigest() + '\n').encode('utf-8'))
    return h.hexdigest()


def git_identity(root):
    def git(*args): return subprocess.check_output(['git',*args],cwd=root,timeout=30).decode('ascii').strip()
    return {'commit':git('rev-parse','HEAD'),'tree':git('rev-parse','HEAD^{tree}')}


def measure(root, dist):
    dist=Path(dist).resolve(strict=True)
    if not dist.is_dir(): raise ValueError('Distribution must be a directory')
    shell=check_shell(dist,root/'apps/web/build/openenviro-sw.txt')
    # Exercise the actual deployment decoder before starting expensive gates.
    # This is local validation only; live acceptance still requires check_pages.
    manifest, files = inspect_dist(dist)
    if manifest['version'] != shell['version'] or len(files) != shell['files'] + 2:
        raise ValueError('Deployment decoder and build verifier disagree')
    index=parse_index((dist/'index.html').read_text(encoding='utf-8'))
    cmd=['node',str(root/'tools/development/product_preflight.mjs'),str(dist)]
    p=subprocess.run(cmd,input=json.dumps(index).encode(),stdout=subprocess.PIPE,stderr=subprocess.PIPE,
                     cwd=root,env=clean_env(),timeout=60)
    if p.returncode:
        print(p.stderr.decode('utf-8','replace')[-3000:],file=sys.stderr)
        raise ValueError('Product asset contract failed')
    result=json.loads(p.stdout)
    return {'shell':shell,'distSha256':fingerprint(dist),'deploymentDecoder':{'status':'PASS','files':len(files),'liveAcceptance':'NOT_ASSERTED'},**result}


def report_file(root,dist,out):
    out=Path(out).resolve()
    if out.is_relative_to(root) or out.exists(): raise ValueError('Use a new report path outside the checkout')
    out.parent.mkdir(parents=True,exist_ok=True)
    report={'schemaVersion':1,'scope':'STATIC_PRODUCTION_ASSETS_ONLY','status':'FAIL',
            'browserAcceptance':'NOT_ASSERTED',**git_identity(root)}
    try:
        report.update(measure(root,dist)); report['status']='PASS'
        print('PRODUCT PREFLIGHT PASS:',json.dumps(report['metrics']), 'earlyWarnings:',report['warningKeys'],flush=True)
        return report
    finally:
        with out.open('x',encoding='utf-8') as f: json.dump(report,f,indent=2,sort_keys=True);f.write('\n')


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--dist',type=Path,default=ROOT/'apps/web/dist');p.add_argument('--out',type=Path,required=True)
    a=p.parse_args()
    try: report_file(ROOT,a.dist,a.out); return 0
    except (OSError,ValueError,KeyError,TypeError,subprocess.SubprocessError) as exc:
        print('PRODUCT PREFLIGHT STOP:',exc,file=sys.stderr); return 1

if __name__=='__main__': sys.exit(main())
