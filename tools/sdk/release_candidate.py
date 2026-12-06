"""M29 alpha candidate: copy only verified artifacts; never publish, tag, or include raw logs."""
from __future__ import annotations
import hashlib, json, re, shutil, tempfile, os, zipfile
from pathlib import Path
from quality import require, sha, BASE_TS, BASE_PY

SHA = re.compile(r'(?:[0-9a-f]{40}|[0-9a-f]{64})')
DIGEST = re.compile(r'[0-9a-f]{64}')
VERSION = re.compile(r'[0-9]+\.[0-9]+\.[0-9]+(?:[-.][A-Za-z0-9.-]+)?')


def audit_state(audit):
    values = audit.get('vulnerabilities')
    keys = ('info','low','moderate','high','critical','total')
    if audit.get('status') != 'REPORTED' or not isinstance(values,dict) or not all(type(values.get(k)) is int and values[k]>=0 for k in keys):
        return 'UNAVAILABLE', {}
    values={k:values[k] for k in keys}
    if values['total']!=sum(values[k] for k in keys[:-1]): return 'INCONSISTENT',values
    if values['high'] or values['critical']: return 'HIGH_OR_CRITICAL_FINDINGS',values
    if values['total']: return 'FINDINGS_REQUIRE_REVIEW',values
    if audit.get('exit_code')!=0: return 'UNAVAILABLE',values
    return 'NO_FINDINGS_REPORTED',values


def make_candidate(out: Path, report: dict, tooling_tests: int, *, validate_only=False):
    out=out.resolve()
    require(report.get('status')=='PASS' and report.get('mode')=='all','Full local gate has not passed')
    commit=report.get('verified_commit','')
    require(isinstance(commit,str) and SHA.fullmatch(commit),'Missing exact verified commit')
    c=report['checks']; web=c['web']; py=c['python_candidate']; npm=c['npm_candidate']; parity=c['parity']
    require(type(tooling_tests) is int and tooling_tests>=20,'Tooling test evidence below baseline')
    require(web['typescript_tests']>=BASE_TS and web['shell']['status']=='PASS' and web['browser']=='PASS' and web['browser_checks']>=10,'Incomplete web acceptance evidence')
    require(py['source_tests']>=BASE_PY and py['installed_tests']>=BASE_PY,'Incomplete Python acceptance evidence')
    require(parity['cases']>=856 and parity['scalar_fields']>=1069052 and parity['matching_rejections']>=22,'Incomplete numerical parity evidence')
    require(npm['name']=='@simplepuddin/openenviro-core' and VERSION.fullmatch(npm['version']) and VERSION.fullmatch(py['version']),'Unexpected package metadata')
    require(type(npm['entry_points']) is int and npm['entry_points']>=3,'Incomplete SDK entry points')
    artifacts=[('openenviro-web-candidate.zip',web['web_zip_sha256'])]
    tgzs=list((out/'npm').glob('*.tgz'))
    require(len(tgzs)==1,'Exactly one npm candidate required')
    require(re.fullmatch(r'simplepuddin-openenviro-core-[A-Za-z0-9.-]+\.tgz',tgzs[0].name),'Invalid npm artifact name')
    artifacts.append(('npm/'+tgzs[0].name,npm['sha256']))
    pa=py['artifacts']
    require(isinstance(pa,dict) and len(pa)==2 and sum(n.endswith('.whl') for n in pa)==1 and sum(n.endswith('.tar.gz') for n in pa)==1,'Expected verified wheel and source archive')
    for name,meta in sorted(pa.items()):
        require(re.fullmatch(r'openenviro-[A-Za-z0-9_.-]+\.(?:whl|tar\.gz)',name),'Unsafe Python artifact name')
        require(type(meta['bytes']) is int and meta['bytes']>0,'Missing verified Python artifact size')
        p=out/'python'/name
        require(p.is_file() and p.stat().st_size==meta['bytes'],'Python artifact size changed: '+name)
        artifacts.append(('python/'+name,meta['sha256']))
    ci=report.get('ci',{}); pages=report.get('pages',{})
    expected_workflows={'OpenEnviro CI/CD','OpenEnviro SDK Readiness'}
    workflows=ci.get('workflows',{})
    ci_pass=ci.get('status')=='PASS' and set(workflows)==expected_workflows and all(x.get('status')=='PASS' and x.get('conclusion')=='success' for x in workflows.values())
    pages_pass=pages.get('status')=='PASS' and pages.get('local_byte_match') is True and pages.get('version')==web['shell']['version']
    audit, findings=audit_state(web.get('dependency_audit',{}))
    # This is an alpha candidate even if every automated gate passes. Never infer registry ownership or full compliance.
    blockers=[]
    if not ci_pass: blockers.append('Exact-commit CI not verified: '+str(ci.get('status','UNKNOWN')))
    if not pages_pass: blockers.append('Exact live/local Pages byte match not verified: '+str(pages.get('status','UNKNOWN')))
    if audit!='NO_FINDINGS_REPORTED': blockers.append('Dependency audit: '+audit)
    status='VERIFIED_ALPHA_CANDIDATE' if not blockers else 'REVIEW_REQUIRED'
    dst=out/'release-candidate'
    require(not dst.exists(),'Candidate directory already exists')
    with tempfile.TemporaryDirectory(prefix='.oe-candidate-',dir=out) as tmp:
        stage=Path(tmp)/'bundle'; stage.mkdir()
        inventory=[]; names=set()
        for rel,digest in artifacts:
            p=out/rel
            require(isinstance(digest,str) and DIGEST.fullmatch(digest),'Invalid verified SHA-256: '+rel)
            require(p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(out) and p.name not in names,'Missing/unsafe candidate file: '+rel)
            require(0<p.stat().st_size<=40*1024*1024,'Candidate size limit exceeded: '+rel)
            blob=p.read_bytes(); require(sha(blob)==digest,'Verified artifact changed: '+rel)
            (stage/p.name).write_bytes(blob); names.add(p.name)
            inventory.append({'name':p.name,'bytes':len(blob),'sha256':digest})
        with zipfile.ZipFile(stage/'openenviro-web-candidate.zip') as z:
            require(z.testzip() is None,'Web ZIP integrity failure')
        data={'schema_version':1,'status':status,'verified_commit':commit,'typescript_tests':web['typescript_tests'],'python_source_tests':py['source_tests'],'python_installed_tests':py['installed_tests'],'tooling_tests':tooling_tests,'browser_checks':web['browser_checks'],'numerical_parity':{k:parity[k] for k in ('cases','scalar_fields','matching_rejections')},'npm':{'name':npm['name'],'version':npm['version'],'entry_points':npm['entry_points']},'python_version':py['version'],'ci_status':ci.get('status','UNKNOWN'),'pages_status':pages.get('status','UNKNOWN'),'dependency_audit':audit,'dependency_findings':findings,'release_blockers':blockers,'artifacts':inventory,'registry_publication':'NOT_PERFORMED','github_release':'NOT_CREATED','stable_release':'NOT_CERTIFIED','limitations':['No new independent field validation or external EPA benchmark','No full WCAG or multi-engine browser certification','No verified real Microsoft Excel recalculation in this gate','Registry ownership and publication authorization remain separate']}
        if 'verified_tree' in report:
            tree=report['verified_tree']; require(isinstance(tree,str) and SHA.fullmatch(tree),'Invalid verified Git tree')
            data['verified_tree']=tree
        (stage/'acceptance.json').write_text(json.dumps(data,indent=2,ensure_ascii=True,allow_nan=False)+'\n',encoding='utf-8')
        notes=[ '# OpenEnviro — SDK & Offline Alpha Candidate','',f'Candidate status: **{status}**',f'Source commit: `{commit}`','', '## Automated acceptance evidence','',f'- TypeScript tests: {web["typescript_tests"]} passed',f'- Python source / installed tests: {py["source_tests"]} / {py["installed_tests"]} passed (same suite, not summed)',f'- Packaging and release-tool tests: {tooling_tests} passed',f'- Production browser/offline checks: {web["browser_checks"]} passed',f'- Cross-language cases / scalar fields / matching rejections: {parity["cases"]} / {parity["scalar_fields"]} / {parity["matching_rejections"]}',f'- Exact-commit CI: {data["ci_status"]}',f'- Live Pages: {data["pages_status"]}',f'- Runtime web dependency audit: {audit}', '', '## Distribution', '', *[f'- `{x["name"]}`' for x in inventory],'- `acceptance.json` and `SHA256SUMS.txt`', '', 'The web archive must be served at `/openenviro/` over HTTPS or a local HTTP server. The npm and Python archives can be installed directly by local file path. npm is ESM-only and requires Node 24+. See the repository SDK documentation.', '', '## Publication status and limitations','', 'No GitHub Release, Git tag, npm or PyPI publication is performed by this candidate tool. This is alpha numerical verification, not stable v1.0 certification, professional engineering approval or field calibration.']
        if blockers: notes+=['','### Outstanding automated checks','', *['- '+s for s in blockers]]
        notes+=['','### Remaining validation','',*['- '+s for s in data['limitations']]]
        (stage/'RELEASE_NOTES.md').write_text('\n'.join(notes)+'\n',encoding='utf-8')
        (stage/'SHA256SUMS.txt').write_text(''.join(f'{sha(p.read_bytes())}  {p.name}\n' for p in sorted(stage.iterdir()) if p.is_file()),encoding='ascii')
        if validate_only:
            return {'status':'ARTIFACT_PREFLIGHT_PASS','artifacts':inventory}
        os.replace(stage,dst)
    print('M29 ALPHA CANDIDATE:',status,flush=True)
    print('CANDIDATE DIRECTORY:',dst,flush=True)
    return data
