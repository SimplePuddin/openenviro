#!/usr/bin/env python3
"""Build/test local SDK candidates and evidence. No publish, tag or remote mutations."""
from __future__ import annotations
import argparse, base64, hashlib, json, os, re, shutil, subprocess, sys, tarfile, tempfile, zipfile
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
import time
import threading
from pathlib import Path, PurePosixPath
from html.parser import HTMLParser

BASE_TS = 1395  # 1376 from M19/M20 + 19 independent-engineering regression groups.
BASE_PY = 261
ROOT = Path(__file__).resolve().parents[2]

def require(value, message):
    if not value: raise ValueError(message)

def sha(blob): return hashlib.sha256(blob).hexdigest()
def json_write(path, obj): path.write_text(json.dumps(obj, indent=2, ensure_ascii=False, allow_nan=False)+'\n', encoding='utf-8')
def read_json(path): return json.loads(path.read_text(encoding='utf-8'))
def safe_name(name):
    return bool(re.fullmatch(r'[A-Za-z0-9_@.+/-]+',name)) and all(p not in ('','.','..') and not p.startswith('.') for p in name.split('/'))
def clean_env():
    e=os.environ.copy()
    for k in ('PYTHONPATH','PYTHONHOME','VIRTUAL_ENV','NODE_OPTIONS','NODE_PATH'): e.pop(k,None)
    e.update(PYTHONDONTWRITEBYTECODE='1',PYTHONNOUSERSITE='1',PIP_DISABLE_PIP_VERSION_CHECK='1',NO_COLOR='1',FORCE_COLOR='0',PYTHONUTF8='1',PYTHONIOENCODING='utf-8:backslashreplace')
    return e

def configure_console():
    # Piped Python output otherwise uses the Windows ANSI code page (e.g. CP1252).
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, 'reconfigure'):
            stream.reconfigure(encoding='utf-8', errors='backslashreplace')

def run(args, cwd, *, env=None, log=None, timeout=1800, check=True, tail=18):
    cmd=list(map(str,args))
    if os.name=='nt' and cmd[0]=='npm': cmd=['cmd.exe','/d','/c',*cmd]
    print('RUN:',subprocess.list2cmdline(cmd),flush=True)
    p=subprocess.run(cmd,cwd=cwd,env=env or clean_env(),stdout=subprocess.PIPE,stderr=subprocess.STDOUT,encoding='utf-8',errors='replace',timeout=timeout)
    if log: log.write_text(p.stdout,encoding='utf-8')
    print('\n'.join(p.stdout.rstrip().splitlines()[-(160 if p.returncode else tail):]),flush=True)
    if check: require(p.returncode==0, f'Command failed ({p.returncode}): {cmd[0]} {cmd[1] if len(cmd)>1 else ""}')
    return p

class HtmlRefs(HTMLParser):
    def __init__(self): super().__init__(); self.refs=[]
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        if tag=='script' and attrs.get('src'): self.refs.append(attrs['src'])
        if tag=='link' and attrs.get('href') and attrs.get('rel') in ('stylesheet','modulepreload','manifest','icon','apple-touch-icon'): self.refs.append(attrs['href'])

def check_shell(dist, template):
    from urllib.parse import urlsplit, unquote
    manifest=read_json(dist/'openenviro-shell.json')
    entries=manifest['entries']; version=manifest['version']
    require(isinstance(entries,list) and 1<=len(entries)<=600,'Invalid shell entry count')
    require(isinstance(version,str) and re.fullmatch('[a-f0-9]{32}',version),'Invalid shell version')
    paths=[]; total=0
    for item in entries:
        require(set(item)=={'path','sha256','size'},'Unexpected shell entry fields')
        name=item['path']; require(isinstance(name,str) and safe_name(name),'Unsafe shell path')
        require(name not in ('sw.js','openenviro-shell.json'),'Recursive shell entry')
        p=dist/name
        require(p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(dist.resolve()),'Missing or unsafe shell file: '+name)
        blob=p.read_bytes(); total+=len(blob)
        require(type(item['size']) is int and len(blob)==item['size'] and sha(blob)==item['sha256'],'Shell hash or size mismatch: '+name)
        paths.append(name)
    require(paths==sorted(set(paths)),'Duplicate or unsorted shell paths')
    require(total<=30*1024*1024,'Offline shell too large')
    actual=[]
    for p in dist.rglob('*'):
        require(not p.is_symlink(),'Unexpected symlink in web output')
        if p.is_file(): actual.append(p.relative_to(dist).as_posix())
    require(set(actual)==set(paths)|{'sw.js','openenviro-shell.json'},'Shell does not cover complete web build')
    for needed in ('index.html','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','templates/population.csv','templates/population.xlsx','license.txt'):
        require(needed in paths,'Missing distribution asset: '+needed)
    # Match canonicalWorkerTemplate before hashing. Distribution bytes stay exact.
    raw=template.read_bytes().decode('utf-8').replace('\r\n','\n'); token='/*__OE_SHELL__*/null'
    compact=lambda obj:json.dumps(obj,separators=(',',':'),ensure_ascii=False)
    require(raw.count(token)==1,'Unexpected worker template')
    require(sha((compact(entries)+'\n'+raw).encode())[:32]==version,'Offline version mismatch')
    # Independent Python encoder: the full 256-bit digest is preserved, not truncated.
    wire=[version, [[e['path'],base64.b64encode(bytes.fromhex(e['sha256'])).decode('ascii'),e['size']] for e in entries]]
    require((dist/'sw.js').read_bytes().decode('utf-8')==raw.replace(token,compact(wire)),'Worker contents differ from manifest')
    refs=HtmlRefs(); refs.feed((dist/'index.html').read_text(encoding='utf-8'))
    require(any(v.endswith('.js') for v in refs.refs),'No application script in index')
    for value in refs.refs:
        u=urlsplit(value); require(not u.scheme and not u.netloc,'Remote index asset: '+value)
        path=unquote(u.path)
        if path.startswith('/openenviro/'): path=path[len('/openenviro/'):]
        else: require(not path.startswith('/'),'Incorrect GitHub Pages base path: '+value); path=path.removeprefix('./')
        require(path in paths,'Unresolved index asset: '+value)
    return {'status':'PASS','files':len(paths),'bytes':total,'version':version,'index_assets':len(refs.refs)}

def node_count(text):
    """Strict flat TAP diagnostic; the full gate requires the identity stream."""
    sys.path.insert(0,str(ROOT/'tools/development'))
    from evidence import tap_count
    count=tap_count(text);require(count>=BASE_TS,'Node test baseline failed')
    return count

def parity(root,out):
    env=clean_env(); env['PYTHONPATH']=str(root/'packages/python/src')
    path=out/'numerical-parity.json'
    run([sys.executable,root/'packages/python/tools/verify_m1407_all.py','--report',path],root,env=env,log=out/'parity.log',timeout=2400)
    report=read_json(path); require(report['status']=='FULL PASS','Parity not FULL PASS')
    t=report['parity_totals']; require(t['cases']>=856 and t['scalar_fields']>=1069052 and t['matching_rejections']>=22,'Parity below established baseline')
    return t

def source_tests(root,out):
    env=clean_env(); env['PYTHONPATH']=str(root/'packages/python/src')
    p=run([sys.executable,'-m','unittest','discover','-s',root/'packages/python/tests'],root,env=env,log=out/'python-source.log')
    counts=re.findall(r'Ran (\d+) tests? in',p.stdout)
    require(len(counts)==1 and int(counts[0])>=BASE_PY and re.search(r'^OK\s*$',p.stdout,re.M),'Python source regression below baseline')
    return int(counts[0])

def python_package(root,out):
    count=source_tests(root,out)
    # Install build tooling only when absent; never change project dependency metadata.
    import importlib.util
    needed=[m for m in ('build','twine') if importlib.util.find_spec(m) is None]
    if needed: run([sys.executable,'-m','pip','install','--disable-pip-version-check',*needed],root,log=out/'python-build-tools.log')
    dist=out/'python'; dist.mkdir()
    with tempfile.TemporaryDirectory(prefix='oe-python-build-') as tmp:
        copy=Path(tmp)/'python'
        copy.mkdir()
        # Only tracked package files enter the temporary build context; ignored local data stays out.
        tracked=subprocess.check_output(['git','ls-files','-z','--','packages/python'],cwd=root).decode('utf-8').split('\0')
        for name in filter(None,tracked):
            rel=Path(name).relative_to('packages/python'); src=root/name; target=copy/rel
            require(src.is_file() and not src.is_symlink() and src.resolve().is_relative_to((root/'packages/python').resolve()),'Unsafe Python build source: '+name)
            target.parent.mkdir(parents=True,exist_ok=True); shutil.copyfile(src,target)
        run([sys.executable,'-m','build','--outdir',dist,copy],root,log=out/'python-build.log')
    artifacts=sorted([*dist.glob('*.whl'),*dist.glob('*.tar.gz')]); require(len(artifacts)==2,'Expected exactly one wheel and one source archive')
    run([sys.executable,'-m','twine','check','--strict',*artifacts],root,log=out/'python-twine.log')
    run([sys.executable,root/'packages/python/tools/verify_m1408_release.py','--dist',dist],root,log=out/'python-installed.log',timeout=1800)
    checked=read_json(dist/'m1408-release-report.json'); require(checked['status']=='PASS' and checked['installed_tests']>=BASE_PY,'Installed Python regression failed')
    for p in artifacts:
        require(checked['artifacts'][p.name]['sha256']==sha(p.read_bytes()),'Python archive hash differs after verification')
    return {'source_tests':count,'installed_tests':checked['installed_tests'],'version':checked['version'],'artifacts':{p.name:{'sha256':sha(p.read_bytes()),'bytes':p.stat().st_size} for p in artifacts}}

def check_npm_archive(path, expected_license):
    with tarfile.open(path,'r:gz') as t:
        members=t.getmembers(); names=[]; total=0
        for m in members:
            require(m.isfile() and m.name.startswith('package/') and safe_name(m.name),'Unsafe npm archive member: '+m.name)
            names.append(m.name); total+=m.size
            require(total<=30*1024*1024 and len(names)<=1000,'npm archive exceeds limits')
            require(m.name in ('package/package.json','package/LICENSE','package/README.md','package/API.json') or re.fullmatch(r'package/dist/[A-Za-z0-9_/]+(?:\.d\.ts|\.js)',m.name),'Unexpected npm archive entry: '+m.name)
        require(len(names)==len(set(names)),'Duplicate npm archive members')
        data=json.load(t.extractfile('package/package.json'))
        require(data['name']=='@simplepuddin/openenviro-core' and data['version']=='0.1.0-alpha.1' and data['type']=='module' and data['license']=='MIT' and data.get('private') is True,'Unexpected npm metadata')
        require(not any(data.get(k) for k in ('dependencies','devDependencies','optionalDependencies','peerDependencies','scripts','bin')),'Unexpected package dependency or script')
        require(t.extractfile('package/LICENSE').read()==expected_license,'npm license mismatch')
        for spec,targets in data['exports'].items():
            require(spec=='.' or spec.startswith('./'),'Invalid package export')
            for target in targets.values(): require(target.startswith('./dist/') and 'package/'+target[2:] in names,'Missing exported file: '+target)
        return data

def npm_package(root,out):
    dest=out/'npm'; dest.mkdir()
    with tempfile.TemporaryDirectory(prefix='oe-core-sdk-') as temp:
        temp=Path(temp); pkg=temp/'candidate'; consumer=temp/'consumer'
        run(['node',root/'tools/sdk/build_core.mjs',root,pkg],root,log=out/'core-compile.log')
        run(['npm','pack','--ignore-scripts','--offline','--pack-destination',dest],pkg,log=out/'npm-pack.log')
        archives=list(dest.glob('*.tgz')); require(len(archives)==1,'Expected one npm archive')
        artifact=archives[0]; metadata=check_npm_archive(artifact,(root/'LICENSE').read_bytes())
        consumer.mkdir(); json_write(consumer/'package.json',{'name':'openenviro-local-consumer','version':'0.0.0','private':True,'type':'module'})
        run(['npm','install','--ignore-scripts','--offline','--no-audit','--no-fund','--no-save','--package-lock=false',artifact],consumer,log=out/'npm-consumer-install.log')
        # Test actual installed tarball, not the repository's TypeScript sources.
        specs=[metadata['name']+(k[1:] if k!='.' else '') for k in metadata['exports']]
        shutil.copyfile(root/'docs/models/mrf-reference-vectors.json',consumer/'mrf-reference-vectors.json')
        shutil.copyfile(root/'docs/models/ad-reference-vectors.json',consumer/'ad-reference-vectors.json')
        shutil.copyfile(root/'docs/models/wte-reference-vectors.json',consumer/'wte-reference-vectors.json')
        shutil.copyfile(root/'docs/models/thermal-reference-vectors.json',consumer/'thermal-reference-vectors.json')
        (consumer/'smoke.mjs').write_text('''import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dailyWaste, projectPopulation} from '@simplepuddin/openenviro-core';
import {calculateLandfillYear} from '@simplepuddin/openenviro-core/landfillWaste';
import {projectLandfillGas} from '@simplepuddin/openenviro-core/landfillGas';
import {streamTotals, splitStream} from '@simplepuddin/openenviro-core/wasteStream';
assert.equal(typeof streamTotals, 'function');
assert.equal(typeof splitStream, 'function');
const cohort={waste:[{year:2024,annualLandfill:100}],decayRate:0.05,methanePotential:100,endYear:2025};
const left=projectLandfillGas(cohort).rows[1].methaneVolume;
const right=projectLandfillGas({...cohort,legacy_R10:true}).rows[1].methaneVolume;
assert.ok(Math.abs(left/right-Math.exp(0.005))<1e-12);
import {checkedDailyWaste,projectCheckedLandfillSchedule,CHECKED_WASTE_VERSION} from '@simplepuddin/openenviro-core/checkedWaste';
import {calculateMrf, estimateMrfRevenue} from '@simplepuddin/openenviro-core/mrf';
import {makeAdRecord,replayAdRecord} from '@simplepuddin/openenviro-core/adRecord';
import {makeWteRecord,replayWteRecord} from '@simplepuddin/openenviro-core/wteRecord';
import {makeThermalRecord,replayThermalRecord} from '@simplepuddin/openenviro-core/thermalRecord';
import {makeThermalFacilityNetwork,validateFacilityNetwork} from '@simplepuddin/openenviro-core/facilityNetwork';
assert.equal(dailyWaste(1000000,1.1),1100);
assert.equal(CHECKED_WASTE_VERSION,2);assert.equal(checkedDailyWaste(500000,1.2),600);assert.throws(()=>checkedDailyWaste(Number.MIN_VALUE,1),RangeError);
const checkedInput={baseYear:2020,startYear:2020,endYear:2020,basePopulation:500000,annualPopulationGrowth:0,baseWasteRate:1.2,recyclingFraction:.2,compostFractionOfResidual:.5,compostRejectFraction:.25};
assert.equal(projectCheckedLandfillSchedule(checkedInput).totalLandfillMass,109500);assert.throws(()=>projectCheckedLandfillSchedule({...checkedInput,baseWasteRate:Number.MIN_VALUE}),RangeError);
const r=projectPopulation(2010,500000,2020,600000,2030);
assert.ok(Math.abs(r.arithmetic-700000)<1e-6&&Math.abs(r.geometric-720000)<1e-6);
const w=calculateLandfillYear({year:2025,population:1000000,wasteRate:1,recyclingFraction:0.5,compostFractionOfResidual:0.5,compostRejectFraction:0.2});
assert.ok(Math.abs(w.annualLandfill-109500)<1e-6);
const references=JSON.parse(readFileSync(new URL('./mrf-reference-vectors.json',import.meta.url),'utf8'));
assert.equal(references.schemaVersion,'openenviro-mrf-reference-vectors-v1');
assert.equal(references.vectors.length,10);
for(const vector of references.vectors){
  const calculate=vector.operation==='process'?calculateMrf:vector.operation==='revenue'?estimateMrfRevenue:null;
  assert.equal(typeof calculate,'function');
  const result=calculate(vector.input);
  for(const [path,expected] of Object.entries(vector.expected)){
    const actual=path.split('.').reduce((value,key)=>value[key],result);
    if(typeof expected==='number')assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=1e-11*Math.max(1,Math.abs(expected)),vector.id+': '+path);
    else assert.deepEqual(actual,expected,vector.id+': '+path);
  }
}
console.log('Installed MRF reference vectors PASS: '+references.vectors.length);
const ad=JSON.parse(readFileSync(new URL('./ad-reference-vectors.json',import.meta.url),'utf8'));
assert.equal(ad.schemaVersion,'openenviro-ad-reference-vectors-v1');assert.equal(ad.vectors.length,3);
for(const v of ad.vectors){
  const record=makeAdRecord(v.operation,v.input);const result=record.result;
  for(const [path,expected] of Object.entries(v.expected)){
    const actual=path.split('.').reduce((value,key)=>value[key],result);
    if(typeof expected==='number')assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=1e-7+1e-10*Math.abs(expected),v.id+': '+path);
    else assert.deepEqual(actual,expected,v.id+': '+path);
  }
  assert.equal(replayAdRecord(record).status,'REPLAY_VERIFIED');
}
console.log('Installed AD reference vectors PASS: '+ad.vectors.length);
const wte=JSON.parse(readFileSync(new URL('./wte-reference-vectors.json',import.meta.url),'utf8'));
assert.equal(wte.schemaVersion,'openenviro-wte-reference-vectors-v1');assert.equal(wte.vectors.length,6);
for(const v of wte.vectors){
  const record=makeWteRecord(v.input);
  for(const [path,expected] of Object.entries(v.expected)){
    const actual=path.split('.').reduce((value,key)=>value[key],record.result);
    if(typeof expected==='number')assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=1e-7+1e-10*Math.abs(expected),v.id+': '+path);
    else assert.deepEqual(actual,expected,v.id+': '+path);
  }
  assert.equal(replayWteRecord(record).status,'REPLAY_VERIFIED');
}
console.log('Installed WtE reference vectors PASS: '+wte.vectors.length);
const thermal=JSON.parse(readFileSync(new URL('./thermal-reference-vectors.json',import.meta.url),'utf8'));
assert.equal(thermal.schemaVersion,'openenviro-thermal-reference-vectors-v1');assert.equal(thermal.vectors.length,7);
for(const v of thermal.vectors){
  const record=makeThermalRecord(v.operation,v.input);
  for(const [path,expected] of Object.entries(v.expected)){
    const actual=path.split('.').reduce((value,key)=>value[key],record.result);
    if(typeof expected==='number')assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=1e-7+1e-10*Math.abs(expected),v.id+': '+path);
    else assert.deepEqual(actual,expected,v.id+': '+path);
  }
  assert.equal(replayThermalRecord(JSON.stringify(record)).status,'REPLAY_VERIFIED');
  const targets=Object.fromEntries([...Object.keys(record.result.products).map(p=>[p,'terminal-'+p]),['bypass','bypass-store']]);
  const facility=makeThermalFacilityNetwork(JSON.stringify(record),targets);
  const t=record.result.throughput;
  assert.ok(Math.abs(facility.ledger.terminalKgPerDay-(t.requestedWetKgPerDay+t.agentKgPerDay))<=1e-7+1e-10*Math.abs(t.requestedWetKgPerDay+t.agentKgPerDay));
  assert.deepEqual(validateFacilityNetwork(facility.network),facility.ledger);
  assert.equal(facility.authenticity,'NOT_ESTABLISHED');
}
console.log('Installed thermal reference vectors PASS: '+thermal.vectors.length);
for (const spec of '''+json.dumps(specs)+''') await import(spec);
console.log('Installed ESM package PASS; '+'''+str(len(specs))+'''+' entry points');\n''',encoding='utf-8')
        run(['node','smoke.mjs'],consumer,log=out/'npm-consumer-runtime.log')
        (consumer/'smoke.ts').write_text("import { dailyWaste, projectPopulation } from '@simplepuddin/openenviro-core';\nimport type { CityScenario } from '@simplepuddin/openenviro-core/cityScenario';\nimport { checkedDailyWaste, projectCheckedLandfillSchedule } from '@simplepuddin/openenviro-core/checkedWaste';\nconst checked: number = checkedDailyWaste(100,1);\nexport { checked, projectCheckedLandfillSchedule };\nimport { calculateWasteToEnergy, type WteInput, type WteResult } from '@simplepuddin/openenviro-core/wasteToEnergy';\nexport function wte(input: WteInput): WteResult { return calculateWasteToEnergy(input); }\nimport { calculatePyrolysis, calculateGasification, type PyrolysisInput, type GasificationInput, type PyrolysisResult, type GasificationResult } from '@simplepuddin/openenviro-core/thermalConversion';\nexport function pyrolysis(input: PyrolysisInput): PyrolysisResult { return calculatePyrolysis(input); }\nexport function gasification(input: GasificationInput): GasificationResult { return calculateGasification(input); }\nimport { validateFacilityNetwork, type FacilityNetwork } from '@simplepuddin/openenviro-core/facilityNetwork';\nexport function checkNetwork(input: FacilityNetwork) { return validateFacilityNetwork(input); }\nconst t: number = dailyWaste(100,1);\nconst v: number = projectPopulation(2000,100,2010,110,2020).geometric;\nexport type Scenario = CityScenario;\nexport {t,v};\n",encoding='utf-8')
        run(['node',root/'apps/web/node_modules/typescript/bin/tsc','--noEmit','--strict','--target','es2023','--module','nodenext','--moduleResolution','nodenext','smoke.ts'],consumer,log=out/'npm-consumer-types.log')
        shutil.copyfile(pkg/'API.json',dest/'API.json')
        shutil.copyfile(pkg/'package.json',dest/'package-metadata.json')
    return {'name':metadata['name'],'version':metadata['version'],'entry_points':len(specs),'sha256':sha(artifact.read_bytes()),'mrf_reference_vectors':10,'ad_reference_vectors':3,'wte_reference_vectors':6,'thermal_reference_vectors':7}

def verify_reused_preflight(root, path, fresh):
    require(path.is_file() and not path.is_symlink() and not path.resolve().is_relative_to(root), 'Invalid same-transaction preflight path')
    require(fresh.get('status')=='PASS' and read_json(path)==fresh,'Same-transaction production bytes or source differ')


def web_gate(root,out,*,browser,reuse_preflight=None,test_workers=None):
    run(['npm','--prefix','apps/web','run','lint'],root,log=out/'web-lint.log')
    if reuse_preflight is None:
        run(['npm','--prefix','apps/web','run','build'],root,log=out/'web-build.log')
    else:
        require(browser, 'Prebuilt native distribution requires full browser regression')
        require(reuse_preflight.is_file() and not reuse_preflight.is_symlink() and not reuse_preflight.resolve().is_relative_to(root), 'Invalid same-transaction preflight path')
        (out/'web-build.log').write_text('Same-transaction production build; fresh static hash, lint, full regression and browser gates follow. Independent CI builds remain mandatory.\n',encoding='utf-8')
    dist=root/'apps/web/dist'; shell=check_shell(dist,root/'apps/web/build/openenviro-sw.txt')
    require((dist/'license.txt').read_bytes()==(root/'LICENSE').read_bytes().replace(b'\r\n',b'\n'),'Public rights notice differs from root')
    run([sys.executable,'-B',root/'tools/development/product_preflight.py','--out',out/'production-preflight.json'],root,log=out/'production-preflight.log',timeout=120)
    preflight=read_json(out/'production-preflight.json');require(preflight['status']=='PASS' and preflight['shell']==shell,'Static production preflight mismatch')
    require(preflight['commit']==run(['git','rev-parse','HEAD'],root).stdout.strip() and preflight['tree']==run(['git','rev-parse','HEAD^{tree}'],root).stdout.strip(),'Static preflight source identity differs')
    if reuse_preflight is not None: verify_reused_preflight(root,reuse_preflight,preflight)
    # A single fresh test stream emits TAP plus source-bound case identities.
    sys.path.insert(0,str(root/'tools/development'))
    from core_test_evidence import run_core
    identity=run_core(root,out/'typescript-coverage.tap',out/'core-test-events.jsonl',out/'core-test-identity.json',coverage=True,workers=test_workers,env=clean_env())
    count=identity['tests']; require(count>=BASE_TS,'Node test baseline failed')
    browser_checks=0
    if browser:
        from task_runner import worker_budget
        from browser_gate_evidence import verify_browser_gate_log
        limit=min(3,test_workers if test_workers is not None else worker_budget())
        browser_result=run(['node',root/'tools/verify_web_release.mjs'],root,log=out/'browser.log',timeout=1200,env={**clean_env(),'OPENENVIRO_BROWSER_MAX_LANES':str(limit)})
        browser_checks=verify_browser_gate_log(browser_result.stdout,expected_shell=shell['version'],max_lanes=limit)['checks']
    archive=out/'openenviro-web-candidate.zip'
    with zipfile.ZipFile(archive,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for p in sorted(dist.rglob('*')):
            if p.is_file(): z.write(p,p.relative_to(dist).as_posix())
    with zipfile.ZipFile(archive) as z: require(z.testzip() is None,'Invalid web ZIP')
    lock=read_json(root/'apps/web/package-lock.json'); packages=lock.get('packages',{})
    inventory=[{'path':name,'version':d.get('version'),'dev':bool(d.get('dev',False)),'license':d.get('license')} for name,d in sorted(packages.items()) if name]
    json_write(out/'web-dependency-inventory.json',inventory)
    # Network audit is informational; distinguish unavailable audit from a clean audit.
    try:
        audit=run(['npm','--prefix','apps/web','audit','--omit=dev','--json'],root,log=out/'npm-audit.json',timeout=90,check=False,tail=10)
        result=json.loads(audit.stdout)
        vulnerabilities=result.get('metadata',{}).get('vulnerabilities')
        audit_status={'status':'REPORTED' if vulnerabilities is not None else 'UNAVAILABLE','vulnerabilities':vulnerabilities,'exit_code':audit.returncode}
    except (ValueError,OSError,subprocess.SubprocessError): audit_status={'status':'UNAVAILABLE'}
    return {'typescript_tests':count,'core_test_identity':identity,'shell':shell,'browser':'PASS' if browser else 'NOT_RUN_IN_THIS_JOB','browser_checks':browser_checks,'static_asset_preflight':preflight,'web_zip_sha256':sha(archive.read_bytes()),'dependency_audit':audit_status}

def registry_probe():
    from urllib.request import Request, urlopen
    from urllib.error import HTTPError, URLError
    endpoints={'npm':'https://registry.npmjs.org/@simplepuddin%2fopenenviro-core','pypi':'https://pypi.org/pypi/openenviro/json','testpypi':'https://test.pypi.org/pypi/openenviro/json'}
    result={}
    for name,url in endpoints.items():
        try:
            with urlopen(Request(url,method='HEAD',headers={'User-Agent':'OpenEnviro-readiness/1'}),timeout=8) as response:
                result[name]={'status':'LISTED' if response.status==200 else 'UNKNOWN','http_status':response.status}
        except HTTPError as exc:
            result[name]={'status':'NOT_FOUND' if exc.code==404 else 'UNKNOWN','http_status':exc.code}
        except (OSError,URLError): result[name]={'status':'UNAVAILABLE'}
    return {'note':'Read-only public endpoint probe; NOT_FOUND is not ownership or publishing authorization.', 'registries':result}

def run_native_pair(web, connect, budget, stop=None):
    """Share a single budget. Never overlap numerical parity or Python packaging."""
    require(type(budget) is int and 1 <= budget <= 4, 'Invalid native worker budget')
    parallel = budget >= 3
    started = time.monotonic()

    def measured(function, workers):
        start = time.monotonic()
        try:
            value = function(workers)
        except BaseException:
            if stop is not None:
                stop.set()
            raise
        return value, round(time.monotonic() - start, 3)

    if parallel:
        with ThreadPoolExecutor(max_workers=1) as executor:
            future = executor.submit(measured, connect, 2)
            products, web_seconds = measured(web, budget - 2)
            acceptance, connect_seconds = future.result()
    else:
        products, web_seconds = measured(web, budget)
        acceptance, connect_seconds = measured(connect, budget)
    return products, acceptance, {
        'parallel': parallel, 'budget': budget, 'webSeconds': web_seconds,
        'connectSeconds': connect_seconds, 'wallSeconds': round(time.monotonic() - started, 3),
    }


def native_web_and_connect(root, out, args, commit):
    sys.path.insert(0, str(ROOT/'tools/development'))
    from task_runner import worker_budget
    budget = 1 if args.serial else worker_budget()
    target = out.parent/'connect'
    browser = args.connect_browser.resolve(strict=True)
    require(not target.exists() and not target.is_symlink() and not target.is_relative_to(root),
            'Connect evidence must have a fresh private directory')
    require(browser.parent == out.parent and browser != out and
            args.reuse_preflight.resolve(strict=True).parent == out.parent,
            'Native evidence must come from one transaction directory')

    stop = threading.Event()

    def web(workers):
        checks = web_gate(root, out, browser=True, reuse_preflight=args.reuse_preflight,
                          test_workers=workers)
        require(not stop.is_set(), 'Connect failed during web checks. See quality/connect.log')
        return {'web': checks, 'npm_candidate': npm_package(root, out)}

    def connect(workers):
        command = [sys.executable, '-B', root/'tools/connect/verify.py', '--root', root,
                   '--output', target, '--browser-dir', browser, '--max-workers', workers]
        # npm pack/install/audit already have their own fresh per-operation caches.
        with (out/'connect.log').open('xb') as log:
            with subprocess.Popen(list(map(str,command)), cwd=root, env=clean_env(),
                                  stdout=log, stderr=subprocess.STDOUT) as process:
                deadline=time.monotonic()+3600
                try:
                    while process.poll() is None:
                        require(not stop.is_set(), 'Web checks failed while Connect was running')
                        require(time.monotonic()<deadline, 'Connect timed out')
                        try:
                            process.wait(timeout=1)
                        except subprocess.TimeoutExpired:
                            continue
                    code = process.returncode
                except BaseException:
                    if process.poll() is None:
                        try:
                            if os.name=='nt':
                                subprocess.run(['taskkill','/PID',str(process.pid),'/T','/F'],
                                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=15)
                            else:
                                process.terminate()
                            process.wait(timeout=15)
                        except (OSError,subprocess.SubprocessError):
                            process.kill()
                    raise
        require(code == 0, 'Connect failed. See quality/connect.log and connect/report.json')
        report = read_json(target/'report.json')
        require(report['status']=='PASS' and report['source']['baseCommit']==commit and
                report['source']['freeze']['unchanged'] is True, 'Connect source or status differs')
        return report['source']['sourceDigest']

    checks, digest, timing = run_native_pair(web, connect, budget, stop)
    return checks, dict(timing, connectSourceDigest=digest)


def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--mode',choices=('all','python','parity','web-sdk'),default='all');ap.add_argument('--out',required=True);ap.add_argument('--root',default=str(ROOT));ap.add_argument('--reuse-preflight',type=Path,help='Fresh native build preflight from this same exact candidate transaction')
    ap.add_argument('--connect-browser',type=Path,help='Verify Connect with this transaction’s material browser download')
    ap.add_argument('--serial',action='store_true',help='Serialize the native groups for diagnostics')
    args=ap.parse_args()
    root=Path(args.root).resolve(); out=Path(args.out).resolve()
    require(args.connect_browser is None or (args.mode=='all' and args.reuse_preflight is not None),
            'Joint verification requires a fresh native production build')
    require(args.reuse_preflight is None or args.mode=='all','Reuse is restricted to full native verification')
    require(not out.is_relative_to(root),'Evidence directory must be outside the source tree')
    out.mkdir(parents=True,exist_ok=False)
    report={'schema_version':1,'status':'IN_PROGRESS','mode':args.mode,'created_utc':datetime.now(timezone.utc).isoformat(),'base_commit':run(['git','rev-parse','HEAD'],root).stdout.strip(),'python':sys.version.split()[0],'checks':{},'registry_publication':'NOT_PERFORMED'}
    try:
        if args.mode in ('all','web-sdk'):
            require(shutil.which('node') is not None and shutil.which('npm') is not None,'Node and npm required')
            report['node']=run(['node','--version'],root).stdout.strip()
            if not (root/'apps/web/node_modules/typescript').is_dir(): run(['npm','--prefix','apps/web','ci'],root,log=out/'npm-ci.log')
            if args.connect_browser is not None:
                checks, report['nativeSchedule'] = native_web_and_connect(root,out,args,report['base_commit'])
                report['checks'].update(checks)
            else:
                report['checks']['web']=web_gate(root,out,browser=args.mode=='all',reuse_preflight=args.reuse_preflight)
                report['checks']['npm_candidate']=npm_package(root,out)
        if args.mode in ('all','parity'): report['checks']['parity']=parity(root,out)
        if args.mode in ('all','python'): report['checks']['python_candidate']=python_package(root,out)
        if args.mode=='all': json_write(out/'registry-readiness.json',registry_probe())
        report['status']='PASS'
    except BaseException as exc:
        report['status']='FAIL'; report['failure']={'type':type(exc).__name__,'message':str(exc)}; raise
    finally: json_write(out/'quality-report.json',report)
    # Distribute evidence, not raw console logs (which may include local paths).
    files=[p for p in out.rglob('*') if p.is_file() and (p.suffix in ('.whl','.tgz','.zip') or p.name.endswith('.tar.gz') or p.name in ('quality-report.json','numerical-parity.json','m1408-release-report.json','API.json','package-metadata.json','web-dependency-inventory.json','registry-readiness.json','production-preflight.json','core-test-identity.json','core-test-events.jsonl'))]
    (out/'SHA256SUMS.txt').write_text(''.join(f'{sha(p.read_bytes())}  {p.relative_to(out).as_posix()}\n' for p in sorted(files)),encoding='ascii')
    print('QUALITY GATE PASS:',args.mode,flush=True)
    print('EVIDENCE:',out,flush=True)
    return 0

if __name__=='__main__':
    configure_console()
    try: sys.exit(main())
    except (OSError,ValueError,KeyError,TypeError,subprocess.SubprocessError,zipfile.BadZipFile,tarfile.TarError,KeyboardInterrupt) as e:
        print('QUALITY GATE STOP:',e,file=sys.stderr);sys.exit(1)
