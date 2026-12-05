"""Run the OpenEnviro SDK regression and numerical parity gates from one command.

A FULL pass requires the complete local repository, including population.ts,
and the M14 baseline test counts. Optional notebook execution is separate.
No source files or saved notebook outputs are modified.
"""
from argparse import ArgumentParser
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[3]
TOOLS = Path(__file__).resolve().parent
PARITY = re.compile(r'^M(14\.\d\d) parity: (\d+) (?:integrated scenarios|cases), (\d+) scalar fields matched(?:, (\d+) matching rejections)?\.$', re.M)


def checked_summary(text, kind, minimum=0, expected_module=None, rejections=0, minimum_fields=1):
    if kind == 'typescript':
        def field(name):
            found=re.findall(r'^#\s+'+name+r'\s+(\d+)\s*$',text,re.M)
            if len(found)!=1: raise ValueError(f'Missing or ambiguous Node {name} count')
            return int(found[0])
        n,p,f,s,c,t=(field(k) for k in ('tests','pass','fail','skipped','cancelled','todo'))
        if n<minimum or p!=n or f or s or c or t: raise ValueError('Node test counts below baseline or not all passed')
        return dict(tests=n,passed=p,failed=f)
    if kind == 'python':
        found=re.findall(r'^Ran (\d+) tests? in ',text,re.M)
        if len(found)!=1 or int(found[0])<minimum or not re.search(r'^OK\s*$',text,re.M):
            raise ValueError('Python test count below baseline or missing OK')
        return dict(tests=int(found[0]),passed=int(found[0]),failed=0)
    if kind == 'parity':
        found=PARITY.findall(text)
        if len(found)!=1: raise ValueError('Missing or ambiguous parity summary')
        module,n,fields,r=found[0]; n=int(n); fields=int(fields); r=int(r or 0)
        if module!=expected_module or n<minimum or fields<minimum_fields or r<rejections or r>n:
            raise ValueError('Parity summary below baseline or incorrect module')
        return dict(cases=n,scalar_fields=fields,matching_rejections=r)
    if kind == 'notebooks':
        found=re.findall(r'^M14\.06 notebooks: (\d+)/(\d+) passed; (\d+) code cells; (\d+) figure outputs\.$',text,re.M)
        if len(found)!=1: raise ValueError('Missing notebook summary')
        n,total,cells,figures=map(int,found[0])
        if n!=total or n<6 or cells<20 or figures<7: raise ValueError('Notebook counts below baseline')
        return dict(notebooks=n,code_cells=cells,figures=figures)
    raise ValueError(f'Unknown stage: {kind}')


def run_stage(name, args, kind, timeout=240, **expect):
    print(f'\n--- {name} ---',flush=True)
    result=dict(name=name,status='FAIL')
    try:
        p=subprocess.run(args,cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
            text=True,encoding='utf-8',errors='replace',timeout=timeout)
        result['exit_code']=p.returncode
        if p.returncode: raise ValueError(f'Process exited with code {p.returncode}')
        result.update(checked_summary(p.stdout,kind,**expect))
        result['status']='PASS'
        if kind=='parity' and 'PARTIAL:' in p.stdout: result['status']='PARTIAL'
        print('\n'.join(p.stdout.strip().splitlines()[-12:]),flush=True)
    except (OSError,subprocess.SubprocessError,ValueError) as exc:
        result['error']=str(exc)
        if 'p' in locals():
            result['output_tail']='\n'.join(p.stdout.splitlines()[-40:])
            print(result['output_tail'],flush=True)
        print(f'FAIL: {exc}',flush=True)
    return result


def source_digest():
    files=[]
    for directory,pattern in [(ROOT/'packages/core/src','*.ts'),(ROOT/'packages/core/tests','*.ts'),
            (ROOT/'packages/python/src/openenviro','*.py'),(ROOT/'packages/python/tests','*.py'),(TOOLS,'verify_m14*.py'),
            (ROOT/'packages/python/examples','*.ipynb')]:
        files.extend(directory.rglob(pattern))
    digest=hashlib.sha256()
    for path in sorted(set(files)):
        digest.update(path.relative_to(ROOT).as_posix().encode('utf-8')+b'\0')
        digest.update(hashlib.sha256(path.read_bytes()).digest())
    return dict(files=len(set(files)),sha256=digest.hexdigest())


def save_report(path, report):
    path=path.resolve()
    path.parent.mkdir(parents=True,exist_ok=True)
    # Never overwrite source files; output must be JSON and newly named or an existing report.
    if path.suffix.lower()!='.json': raise ValueError('Report path must end in .json')
    if path.exists():
        try: previous=json.loads(path.read_text(encoding='utf-8'))
        except (OSError,ValueError) as exc: raise ValueError('Refusing to replace a non-report file') from exc
        if not isinstance(previous,dict) or previous.get('report_type')!='openenviro-m1407':
            raise ValueError('Refusing to replace a non-report JSON file')
    temp=None
    try:
        with tempfile.NamedTemporaryFile(mode='w',encoding='utf-8',dir=path.parent,prefix='.m1407-',delete=False) as out:
            temp=Path(out.name); json.dump(report,out,ensure_ascii=False,indent=2,allow_nan=False); out.write('\n')
        temp.replace(path)
    finally:
        if temp and temp.exists(): temp.unlink()


def main():
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('--notebooks',action='store_true',help='also re-execute all six examples without modifying their outputs')
    parser.add_argument('--report',type=Path,help='optional JSON verification report')
    parser.add_argument('--allow-missing-population',action='store_true',help='explicit partial source audit only; never reports FULL PASS')
    options=parser.parse_args()
    core=ROOT/'packages/core'; missing=not (core/'src/population.ts').is_file()
    partial=missing and options.allow_missing_population
    if missing and not partial:
        print('FAIL: population.ts missing. Run in the complete repository.'); return 1
    if partial: print('PARTIAL AUDIT: population.ts missing; full Node test baseline not required. This cannot certify the complete repository.')
    try:
        import openenviro
        __version__=openenviro.__version__
        sdk_source=ROOT/'packages/python/src/openenviro'
        sdk_loaded=Path(openenviro.__file__).resolve().parent
        if not (sdk_source/'__init__.py').is_file(): raise ValueError('SDK source directory missing')
        for source in sdk_source.rglob('*.py'):
            installed=sdk_loaded/source.relative_to(sdk_source)
            if not installed.is_file() or source.read_text(encoding='utf-8')!=installed.read_text(encoding='utf-8'):
                raise ValueError(f'Imported SDK differs from repository: {source.name}; reinstall editable SDK')
        node=subprocess.check_output(['node','--version'],text=True,encoding='utf-8',timeout=10).strip()
        provenance=source_digest()
    except (OSError,subprocess.SubprocessError,ImportError,ValueError) as exc:
        print(f'FAIL: environment check: {exc}'); return 1
    print(f'OpenEnviro {__version__} | Python {sys.version.split()[0]} | Node {node}',flush=True)
    stages=[]
    tests=sorted((core/'tests').glob('*.test.ts'))
    if not tests:
        print('FAIL: no TypeScript tests found'); return 1
    stages.append(run_stage('TypeScript regression',['node','--experimental-strip-types','--test','--test-reporter=tap',*[str(t) for t in tests]],'typescript',minimum=1 if partial else 942))
    stages.append(run_stage('Python regression',[sys.executable,'-m','unittest','discover','-s',str(ROOT/'packages/python/tests')],'python',minimum=261))
    if partial and stages[0]['status']=='PASS': stages[0]['status']='PARTIAL'
    for module,mincases,rejections,minfields in [('14.02',100 if partial else 106,0,6830 if partial else 6854),('14.03',246,0,7146),('14.04',439,10,231451),('14.05',29,0,444179),('14.07',36,12,379422)]:
        tool=TOOLS/('verify_m1407_extended.py' if module=='14.07' else f'verify_m{module.replace(".","")}_parity.py')
        cmd=[sys.executable,str(tool)]
        if partial and module=='14.02': cmd.append('--skip-population')
        stages.append(run_stage('M'+module+' numerical parity',cmd,'parity',minimum=mincases,expected_module=module,rejections=rejections,minimum_fields=minfields))
    if options.notebooks:
        stages.append(run_stage('Notebook regression',[sys.executable,str(TOOLS/'verify_m1406_notebooks.py')],'notebooks',timeout=1200))
    parity_stages=[s for s in stages if 'cases' in s and s['status'] in ('PASS','PARTIAL')]
    totals={k:sum(s.get(k,0) for s in parity_stages) for k in ('cases','scalar_fields','matching_rejections')}
    status='FAIL' if any(s['status']=='FAIL' for s in stages) else 'PARTIAL' if partial or any(s['status']=='PARTIAL' for s in stages) else 'FULL PASS'
    # Ensure the tested sources have not changed during the run.
    if source_digest()!=provenance:
        status='FAIL'; stages.append(dict(name='Source integrity',status='FAIL',error='Source files changed during verification'))
    report=dict(report_type='openenviro-m1407',schema_version=1,created_utc=datetime.now(timezone.utc).isoformat(),
        status=status,python=sys.version.split()[0],node=node,sdk_version=__version__,source=provenance,
        partial_population=partial,notebooks_requested=options.notebooks,stages=stages,parity_totals=totals)
    print(f'\nM14.07 overall: {status}.',flush=True)
    print(f"Parity totals: {totals['cases']} cases, {totals['scalar_fields']} scalar fields matched, {totals['matching_rejections']} matching rejections.",flush=True)
    if options.report:
        try: save_report(options.report,report); print(f'Report: {options.report.resolve()}')
        except (OSError,ValueError) as exc: print(f'FAIL: report could not be saved: {exc}'); return 1
    return 0 if status=='FULL PASS' else 2 if status=='PARTIAL' else 1


if __name__=='__main__': raise SystemExit(main())
