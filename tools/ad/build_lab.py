#!/usr/bin/env python3
"""Build one local, dependency-free HTML file from the real compiled TS engines.
No web build asset or cache budget is modified. Output must be a new file.
"""
from __future__ import annotations
import argparse,base64,json,re,subprocess,tempfile
from pathlib import Path


def build(root:Path,output:Path,tsc:Path|None=None):
    root=root.resolve(strict=True);output=output.resolve()
    if output.is_relative_to(root):raise ValueError('Lab output must be outside the source repository')
    if output.exists():raise ValueError('Output exists; refusing overwrite')
    paths=['anaerobicDigestion','adMrfLink','adRecord','adIdentity','mrf','mrfIdentity']
    with tempfile.TemporaryDirectory(prefix='oe-ad-compile-') as tmp:
        temp=Path(tmp)
        cmd=(['node',str(tsc)] if tsc else ['tsc'])+['--strict','--target','es2022','--module','esnext','--moduleResolution','bundler','--rewriteRelativeImportExtensions','--outDir',str(temp),*[str(root/'packages/core/src'/f'{p}.ts') for p in paths]]
        subprocess.run(cmd,cwd=root,check=True,timeout=180)
        cache={};active=set()
        def module(name):
            if name in cache:return cache[name]
            if name not in paths or name in active:raise ValueError('Unexpected or cyclic module import')
            active.add(name);source=(temp/(name+'.js')).read_text(encoding='utf-8')
            # Only known static relative JS module references are substituted.
            pat=r"(\bfrom\s+)(['\"])\./([A-Za-z][A-Za-z0-9]*)\.js\2"
            source=re.sub(pat,lambda m:m[1]+m[2]+module(m[3])+m[2],source)
            if re.search(r"\bfrom\s+['\"](?!data:)",source):raise ValueError('External module reference')
            cache[name]='data:text/javascript;base64,'+base64.b64encode(source.encode()).decode('ascii');active.remove(name);return cache[name]
        template=(root/'tools/ad/lab-template.html').read_text(encoding='utf-8')
        samples=[json.loads((root/'data/ad'/p).read_text(encoding='utf-8')) for p in ('glucose-synthetic.json','cysteine-synthetic.json','mrf-linked-synthetic.json')]
        encoded=json.dumps(samples,ensure_ascii=True,separators=(',',':')).replace('<','\\u003c').replace('>','\\u003e')
        replacements={'@@MODULE@@':module('adRecord'),'@@IDENTITY@@':module('adIdentity'),'@@EXAMPLES@@':encoded}
        for token,value in replacements.items():
            if template.count(token)!=1:raise ValueError('Template token drift')
            template=template.replace(token,value)
        data=template.encode('utf-8')
        if len(data)>2*1024*1024:raise ValueError('Independent lab exceeds 2 MiB')
        output.parent.mkdir(parents=True,exist_ok=True)
        with output.open('xb') as f:f.write(data)
        print('AD LAB BUILD PASS:',len(data),'bytes',output,flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--root',type=Path,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--tsc',type=Path);a=p.parse_args();build(a.root,a.out,a.tsc)
