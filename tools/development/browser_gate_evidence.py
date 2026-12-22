"""Verify fresh browser output independently of the Node worker aggregator."""
from __future__ import annotations
import argparse
import hashlib
import json
import math
from pathlib import Path
import re

IDENTITY = 'ab9f3881344cca718069ba6df6c85cab86485af37a6028abe4cfcada1e94dcb4'
LANES = {
    'core': (153, 'adfc15987f1dbf4879a6b4e47ce75822f1a597f12b10b1fc7a69b8bcdd03351c'),
    'models': (34, 'a2e62ab5a6b09f7f5fca34835a94b945611c10ed9bbdc5dc4457dc506d6b61de'),
    'plants': (61, 'f55317b76805e40be3148c9b18d4b4cb92d0de13717a9f526698d8ae39ab25eb'),
    'serial': (248, IDENTITY),
}


def need(ok, reason):
    if not ok:
        raise ValueError(reason)


def name_digest(names):
    return hashlib.sha256(json.dumps(sorted(names), ensure_ascii=True, separators=(',', ':')).encode('ascii')).hexdigest()


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        need(key not in result, 'Duplicate receipt property')
        result[key] = value
    return result


def verify_thermal_transport(lines):
    """Independent proof that both original downloads and both real opens ran."""
    def records(prefix, phases):
        raw = [line for line in lines if line.startswith(prefix)]
        need(len(raw) == len(phases) and all(line.startswith(prefix + ' ') for line in raw), 'Incomplete thermal transport receipt inventory')
        rows = [json.loads(line[len(prefix)+1:], object_pairs_hook=unique_object) for line in raw]
        need(all(isinstance(row, dict) for row in rows) and [row.get('phase') for row in rows] == phases, 'Thermal transport phase differs')
        return rows

    def digest(value):
        return isinstance(value, str) and re.fullmatch('[0-9a-f]{64}', value) is not None

    downloads = records('THERMAL DOWNLOAD RECEIPT:', ['thermal-online', 'thermal-offline'])
    for row in downloads:
        need(set(row) == {'phase','guid','filename','state','received','total','bytes','sha256'}, 'Malformed thermal download receipt')
        need(isinstance(row['guid'],str) and bool(row['guid']) and row['filename']=='openenviro-thermal-record.json' and row['state']=='completed', 'Thermal download not completed')
        need(type(row['bytes']) is int and row['bytes']>0 and type(row['received']) is int and row['received']==row['bytes'] and type(row['total']) is int and row['total'] in (0,row['bytes']) and digest(row['sha256']), 'Thermal download byte receipt differs')
    need(downloads[0]['guid'] != downloads[1]['guid'], 'Duplicate thermal download GUID')
    selections = records('THERMAL SELECTION RECEIPT:', ['valid', 'corrupt'])
    for row in selections:
        need(set(row)=={'phase','selection','state'} and isinstance(row['selection'],dict), 'Malformed thermal selection receipt')
        sel=row['selection'];valid=row['phase']=='valid'
        need(set(sel)=={'attempts','bytes','sha256'} and type(sel['bytes']) is int and sel['bytes']>0 and digest(sel['sha256']), 'Thermal selection byte receipt differs')
        attempts=sel['attempts']
        need(isinstance(attempts,list) and 1<=len(attempts)<=3 and all(isinstance(a,dict) for a in attempts), 'Invalid thermal selection attempts')
        for a in attempts[:-1]:
            need(a.get('ok') is False and a.get('error')=='NotReadableError', 'Only NotReadableError can be reselected')
        need(attempts[-1]=={'ok':True,'bytes':sel['bytes'],'sha256':sel['sha256']}, 'Thermal browser selection hash differs')
        need(row['state']=={'busy':'false','error':None if valid else 'Replay numerical mismatch: /mass/inputKgPerDay','value':'12.01','result':None if valid else 'READY','selected':1}, 'Actual thermal open state differs')
    need(all(selections[0]['selection'][k]==downloads[0][k] for k in ('bytes','sha256')), 'Original thermal download and selected bytes differ')
    need(selections[1]['selection']['sha256']!=downloads[0]['sha256'], 'Corrupt thermal input must be byte-distinct')


def verify_project_transport(lines):
    """Match downloads and selections in order, including the original after offline reload."""
    transfers = []
    for line in lines:
        for kind in ('DOWNLOAD', 'SELECTION'):
            prefix = 'PROJECT '+kind+' RECEIPT:'
            if line.startswith(prefix):
                need(line.startswith(prefix+' '), 'Malformed project receipt')
                row = json.loads(line[len(prefix)+1:], object_pairs_hook=unique_object)
                need(isinstance(row, dict), 'Project receipt is not an object')
                transfers.append((kind, row))
    positions = iter(transfers)
    guids, originals = set(), {}
    archive = 'openenviro-project.openenviro'

    def take(kind, phase):
        actual, item = next(positions, (None, None))
        need(actual == kind and item.get('phase') == phase, 'Missing or reordered project transfer '+phase)
        need(type(item.get('bytes')) is int and item['bytes'] > 0 and isinstance(item.get('sha256'), str)
             and re.fullmatch('[0-9a-f]{64}', item['sha256']), 'Invalid project byte record')
        return item

    def download(phase):
        item = take('DOWNLOAD', phase)
        need(set(item) == {'phase','guid','filename','state','received','total','bytes','sha256'}
             and item['filename'] == archive and item['state'] == 'completed' and item['bytes'] > 22
             and type(item['received']) is int and item['received'] == item['bytes']
             and type(item['total']) is int and item['total'] in (0, item['bytes']), 'Incomplete project download')
        guid = item['guid']
        need(isinstance(guid, str) and guid and guid not in guids, 'Missing or repeated project GUID')
        guids.add(guid)
        originals[phase] = (item['bytes'], item['sha256'])

    def select(name, source=None):
        item = take('SELECTION', name)
        need(set(item) == {'phase','attempts','bytes','sha256'}, 'Malformed project selection')
        attempts = item['attempts']
        need(isinstance(attempts, list) and 1 <= len(attempts) <= 3, 'Missing or excessive project probes')
        for probe in attempts[:-1]:
            need(isinstance(probe, dict) and probe.get('ok') is False and probe == {'ok':False,'error':'NotReadableError'},
                 'Only an unreadable project probe may be repeated')
        last = attempts[-1]
        need(isinstance(last, dict) and last.get('ok') is True and type(last.get('bytes')) is int
             and last == {'ok':True,'bytes':item['bytes'],'sha256':item['sha256']}, 'Project probe byte mismatch')
        signature = (item['bytes'], item['sha256'])
        if source:
            need(signature == originals[source], 'Wrong original project selected')
        return signature

    download('oe-pr37e-base')
    proposal = select('change.oeproposal')
    need(select('change.oeproposal') == proposal, 'Proposal changed before approval')
    download('oe-pr37e-applied')
    need(select('change.oeproposal') == proposal, 'Proposal changed before stale check')
    download('oe-pr36b-precision')
    select('legacy-lost.openenviro')
    download('oe-pr06-missing')
    select(archive, 'oe-pr06-missing')
    download('oe-pr06-completed')
    select(archive, 'oe-pr36b-precision')
    download('oe-pr06-online')
    select(archive, 'oe-pr06-online')
    false = select('false-results.openenviro')
    future = select('future.openenviro')
    need(len({false, future, originals['oe-pr06-online']}) == 3, 'Indistinct archive rejection fixtures')
    select(archive, 'oe-pr06-online')
    download('oe-pr06-imported')
    select(archive, 'oe-pr06-online')
    download('oe-pr06-offline-resume')
    select(archive, 'oe-pr06-online')
    download('oe-pr06-offline-applied')
    need(next(positions, None) is None, 'Extra project transfer')


def backup_receipts(lines,sequence,done,name):
    rows=[(i,line) for i,line in enumerate(lines) if line.startswith(tuple(sequence))]
    need(len(rows)==2 and all(row.startswith(prefix+' ') for (_,row),prefix in zip(rows,sequence)),
         'Missing, duplicated or unordered backup receipts')
    need(done in lines and rows[1][0]<lines.index(done), 'Backup receipts must precede acceptance')
    a,b=[json.loads(row[len(prefix)+1:],object_pairs_hook=unique_object) for (_,row),prefix in zip(rows,sequence)]
    need(isinstance(a,dict) and set(a)=={'guid','filename','state','received','total','bytes','sha256'} and
         isinstance(a['guid'],str) and a['guid'] and a['filename']==name and a['state']=='completed' and
         all(type(a[k]) is int for k in ('received','total','bytes')) and 0<a['bytes']==a['received'] and
         a['total'] in (0,a['bytes']) and isinstance(a['sha256'],str) and re.fullmatch('[0-9a-f]{64}',a['sha256']),
         'Invalid completed backup download')
    need(isinstance(b,dict) and 'probe' in b, 'Missing backup probe')
    identity={'bytes':a['bytes'],'sha256':a['sha256']}
    probe=b['probe']
    need(isinstance(probe,dict) and set(probe)=={'attempts','bytes','sha256'} and
         type(probe['bytes']) is int and probe['bytes']==a['bytes'] and probe['sha256']==a['sha256'],
         'Backup probe differs from original download')
    attempts=probe['attempts']
    need(isinstance(attempts,list) and 1<=len(attempts)<=3 and
         all(isinstance(v,dict) and v.get('ok') is False and v==dict(ok=False,error='NotReadableError') for v in attempts[:-1])
         and isinstance(attempts[-1],dict) and attempts[-1].get('ok') is True and type(attempts[-1].get('bytes')) is int
         and attempts[-1]==dict(ok=True,**identity),'Invalid backup selection attempts')
    return a,b,identity


def verify_library_transport(lines):
    """A detached read cannot replace the application's single import."""
    sequence=['LIBRARY DOWNLOAD RECEIPT:', 'LIBRARY IMPORT RECEIPT:']
    done='PASS: Load, duplicate, actual backup download and file import preserve original records'
    name='openenviro-scenario-library.json'
    a,b,identity=backup_receipts(lines,sequence,done,name)
    need(isinstance(b,dict) and set(b)=={'probe','state','before','after'} and
         type(b['before']) is int and type(b['after']) is int and (b['before'],b['after'])==(3,6),
         'Scenario library must change from three records to six')
    expected=dict(events=1,file=dict(filename=name,**identity),busy=False,selected=0,stale=False,alert=None,imported=True)
    need(json.dumps(b['state'],sort_keys=True)==json.dumps(expected,sort_keys=True),
         'Real library import did not consume the original file exactly once')
    return a['guid']


def verify_academy_transport(lines):
    """Both original attempts must survive an explicit, single replacement."""
    sequence=['ACADEMY DOWNLOAD RECEIPT:', 'ACADEMY RESTORE RECEIPT:']
    done='PASS: Actual Academy backup download, confirmed reset and restore; city library unchanged'
    name='openenviro-academy-progress.json'
    a,b,identity=backup_receipts(lines,sequence,done,name)
    need(a['bytes']<=2_000_000 and set(b)=={'probe','event','attempts','confirmation','restored','cityUnchanged'},
         'Invalid Academy restore receipt')
    need(b['attempts']==[2,0,0,2] and all(type(x) is int for x in b['attempts']) and
         b['confirmation']=='enabled' and b['restored'] is True and b['cityUnchanged'] is True,
         'Missing reset, explicit confirmation, unchanged city or exact Academy restoration')
    expected=dict(events=1,file=dict(filename=name,**identity))
    need(json.dumps(b['event'],sort_keys=True)==json.dumps(expected,sort_keys=True),
         'Academy did not receive the original backup exactly once')
    return a['guid']


def verify_browser_gate_log(log, *, expected_shell=None, max_lanes=3, max_seconds=None):
    from evidence import browser_count
    need(type(max_lanes) is int and 1 <= max_lanes <= 3, 'Invalid browser lane limit')
    need(browser_count(log) == 248, 'Old browser summary differs')
    lines = log.replace('\r\n', '\n').split('\n')
    need(not any('ACCESSIBILITY AUDIT WARNING:' in line for line in lines), 'Browser warning outside summary')
    verify_thermal_transport(lines)
    verify_project_transport(lines)
    need(verify_library_transport(lines)!=verify_academy_transport(lines), 'Reused scenario or Academy download GUID')
    records = [line[6:] for line in lines if line.startswith('PASS: ')]
    need(len(records) == len(set(records)) == 248 and name_digest(records) == IDENTITY, 'Browser identity inventory differs')
    prefix = 'BROWSER LANE RECEIPT: '
    indexes = [i for i, line in enumerate(lines) if line.startswith('BROWSER LANE RECEIPT:')]
    need(len(indexes) == 1, 'Missing or duplicate lane receipt')
    pos = indexes[0]
    need(lines[pos].startswith(prefix), 'Malformed lane receipt')
    need(all(i < pos for i, line in enumerate(lines) if line.startswith('PASS: ')), 'Browser records after receipt')
    need(pos+1 < len(lines) and lines[pos+1] == 'OPENENVIRO BROWSER GATE PASS: 248 checks; 0 responsive audit warning(s).', 'Lane receipt must precede final summary')
    r = json.loads(lines[pos][len(prefix):], object_pairs_hook=unique_object)
    need(isinstance(r,dict) and set(r)=={'status','shell','budget','checks','identitySha256','elapsedSeconds','lanes'}, 'Unexpected lane receipt fields')
    need(r['status']=='PASS' and type(r['checks']) is int and r['checks']==248 and r['identitySha256']==IDENTITY,'Incorrect browser identity receipt')
    need(isinstance(r['shell'],str) and re.fullmatch('[0-9a-f]{32}',r['shell']) and (expected_shell is None or r['shell']==expected_shell), 'Browser shell differs')
    budget = r['budget']
    need(type(budget) is int and 1<=budget<=max_lanes, 'Browser lane resource limit exceeded')
    elapsed = r['elapsedSeconds']
    need(type(elapsed) in (int,float) and math.isfinite(elapsed) and elapsed>0 and (max_seconds is None or elapsed<max_seconds), 'Invalid browser duration')
    order = ['serial'] if budget==1 else ['core','models','plants']
    need(isinstance(r['lanes'],list) and len(r['lanes'])==len(order), 'Incomplete lane results')
    for row, name in zip(r['lanes'],order):
        count,digest=LANES[name]
        need(isinstance(row,dict) and set(row)=={'lane','checks','identitySha256','responsiveWarnings','runtimeExceptions'}, 'Malformed lane result')
        need(row['lane']==name and type(row['checks']) is int and row['checks']==count and row['identitySha256']==digest,'Wrong lane identity: '+name)
        need(type(row['responsiveWarnings']) is int and row['responsiveWarnings']==0 and type(row['runtimeExceptions']) is int and row['runtimeExceptions']==0,'Lane warning or exception: '+name)
    return r


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('log',type=Path)
    p.add_argument('--shell-file',type=Path,required=True)
    p.add_argument('--max-seconds',type=float)
    p.add_argument('--max-lanes',type=int,default=3)
    a=p.parse_args()
    need(a.log.is_file() and not a.log.is_symlink() and a.log.stat().st_size<=32*1024*1024,'Missing or oversized browser log')
    print(json.dumps(verify_browser_gate_log(a.log.read_text(encoding='utf-8'),expected_shell=json.loads(a.shell_file.read_text(encoding='utf-8'))['version'],max_lanes=a.max_lanes,max_seconds=a.max_seconds),sort_keys=True))

if __name__=='__main__':
    main()
