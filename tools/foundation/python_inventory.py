"""Local Python AST/API inventory; never claims automatic TS/Python equivalence."""
from __future__ import annotations
import argparse, ast, json, subprocess
from pathlib import Path

def inventory(root):
    paths=subprocess.check_output(['git','ls-files','-z'],cwd=root).decode('utf-8').split('\0'); rows=[]; public=[]
    for name in sorted(p for p in paths if p.startswith('packages/python/src/openenviro/') and p.endswith('.py')):
        path=root/name
        if path.is_symlink() or not path.is_file() or not path.resolve().is_relative_to(root):raise ValueError('Unsafe path: '+name)
        module=ast.parse(path.read_text(encoding='utf-8'),filename=name); declarations=[]; imports=[]
        for n in module.body:
            if isinstance(n,(ast.FunctionDef,ast.AsyncFunctionDef)) and not n.name.startswith('_'):
                declarations.append(dict(kind='function',name=n.name,line=n.lineno,signature=ast.unparse(n.args),returns=ast.unparse(n.returns) if n.returns else None))
            elif isinstance(n,ast.ClassDef) and not n.name.startswith('_'):declarations.append(dict(kind='class',name=n.name,line=n.lineno))
            elif isinstance(n,(ast.Import,ast.ImportFrom)):imports.append(dict(line=n.lineno,statement=ast.unparse(n)))
            if name.endswith('/__init__.py') and isinstance(n,(ast.Assign,ast.AugAssign)):
                targets=n.targets if isinstance(n,ast.Assign) else [n.target]
                if any(isinstance(t,ast.Name) and t.id=='__all__' for t in targets):
                    vals=ast.literal_eval(n.value)
                    if not isinstance(vals,list) or not all(isinstance(x,str) for x in vals):raise ValueError('Dynamic __all__; review required')
                    public.extend(vals)
        rows.append(dict(path=name,declarations=declarations,imports=imports))
    if not rows or not public or len(public)!=len(set(public)):raise ValueError('Missing/duplicate Python public API inventory')
    return dict(schemaVersion=1,status='STATIC_REVIEW_INVENTORY',notice='Public names and top-level declarations, not proof of function equivalence or full signatures for generated objects.',files=rows,publicExports=public,summary=dict(pythonFiles=len(rows),publicExports=len(public),declarations=sum(len(r['declarations']) for r in rows)))

def main():
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('--root',type=Path,required=True);a.add_argument('--out',type=Path,required=True);v=a.parse_args();root=v.root.resolve();out=v.out.resolve()
    if out.is_relative_to(root):raise ValueError('Use evidence path outside source tree')
    report=inventory(root)
    with out.open('x',encoding='utf-8') as f:json.dump(report,f,indent=2,ensure_ascii=False,allow_nan=False);f.write('\n')
    print('PYTHON API INVENTORY:',report['summary'],flush=True)
if __name__=='__main__':main()
