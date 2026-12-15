"""Read-only exact evidence inspector. No rerun, no inferred browser pass."""
import json
from pathlib import Path
import sys
from hashlib import sha256
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
sys.path[:0]=[str(ROOT/'tools/unified'),str(HERE.parent/'profile'),str(HERE.parent/'study')]
from gate import optimizer_identities
from profile_evidence import verify_bundle

TESTS=['test_workspace.StudioTests.'+n for n in ['test_alternative_cost_uses_existing_engine','test_corrupt_duplicate_or_traversal_zip_is_rejected','test_http_host_origin_token_and_static_allowlist','test_infeasible_volume_has_no_plan_and_explains_bound','test_open_is_read_only_and_requires_acknowledgement','test_real_profile_open_has_blank_required_review','test_reference_npc_and_annual_mass','test_reopen_preserves_exact_inputs_and_requires_fresh_run','test_transport_limits_and_duplicate_keys','test_wrong_review_and_session_refused_without_changes']]
CHECKS=['Blank local workspace; no implicit example or result','Explicit review consent required','Blank numeric refused; decimal comma restores real 25-year reference NPC','Actual browser study ZIP download','Edited scenario marks previous output historical; independent discounted-cost delta','Infeasible volume displays necessary bound, certificates and no feasible report','Downloaded ZIP reopens exact inputs, clears old runs and recalculates','Actual profile and matching archive import requires missing reviewed cost fields','Three locales and nine responsive layouts; blank input survives locale changes','No external requests or runtime exceptions']
ASSETS=['workspace.py','index.html','studio.css','studio.js']
SHOTS=['empty-desktop.png','assumptions-desktop.png','results-desktop.png','blocked-desktop.png','assumptions-mobile-tr.png']

def need(ok,label):
    if not ok:raise ValueError(label)
def sha(raw):return sha256(raw).hexdigest()
def read(p,limit=8*1024*1024):
    need(p.is_file() and not p.is_symlink() and 0<p.stat().st_size<=limit,'Missing or oversized Studio evidence '+p.name);return p.read_bytes()
def verify(out):
    out=Path(out);tests=read(out/'tests.json');n=optimizer_identities(tests,TESTS);b=out/'browser';rr=read(b/'report.json');r=json.loads(rr)
    need(r['schemaVersion']==1 and r['status']=='PASS' and r['scope']=='SCIENTIFIC_STUDIO_LOCAL_REAL_BROWSER' and r['checks']==CHECKS and r['externalRequests']==r['uncaughtExceptions']==0 and bool(r['browser']),'Studio real-browser acceptance')
    need(r['assetHashes']=={k:sha(read(HERE/k)) for k in ASSETS},'Studio source hashes')
    need(r['screenshots']=={k:sha(read(b/k)) for k in SHOTS},'Studio screenshot hashes')
    for k in SHOTS:need(read(b/k)[:8]==b'\x89PNG\r\n\x1a\n','PNG screenshot')
    need(len(r['layout'])==9,'Studio responsive inventory')
    for item,(language,width) in zip(r['layout'],[(l,w) for l in ('en','tr','de') for w in (320,768,1280)],strict=True):
        need(item['language']==language and item['width']==width and 0<item['scrollWidth']<=item['clientWidth']<=width and item['controls']>=12 and item['minHeight']>=44,'Studio responsive dimensions')
    raw=read(b/'downloads/OpenEnviro_Study.zip');need(r['bundleSha256']==sha(raw),'Actual downloaded bytes differ')
    # PR42B's independent numerical and source/manifest verifier replays the public fixture.
    result=verify_bundle(raw);need(result['status']=='PASS' and result['profileSha256']==sha(read(out/'fixtures/profile.oeprofile.json')) and result['archiveSha256']==sha(read(out/'fixtures/baseline.openenviro')),'Actual browser ZIP fixture identity')
    return dict(status='PASS',scope='READ_ONLY_SCIENTIFIC_STUDIO',pythonTests=n,browserTasks=len(CHECKS),layouts=len(r['layout']),screenshots=len(SHOTS),assetHashes=r['assetHashes'],bundleSha256=r['bundleSha256'],testSha256=sha(tests),browserSha256=sha(rr),scientificAcceptance='NOT_ASSERTED',projectWritten=False)
