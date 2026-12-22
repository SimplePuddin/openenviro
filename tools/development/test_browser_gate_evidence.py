import copy
import json
from pathlib import Path
import unittest
from browser_gate_evidence import verify_browser_gate_log, LANES, IDENTITY

INV=json.loads((Path(__file__).parent/'browser-inventory.json').read_text(encoding='utf-8'))['lanes']
NAMES=[name for names in INV.values() for name in names]
SHELL='a'*32


def receipt(budget=3):
    order=['serial'] if budget==1 else ['core','models','plants']
    return {'status':'PASS','shell':SHELL,'budget':budget,'checks':248,'identitySha256':IDENTITY,'elapsedSeconds':123.456,'lanes':[{'lane':n,'checks':LANES[n][0],'identitySha256':LANES[n][1],'responsiveWarnings':0,'runtimeExceptions':0} for n in order]}


def thermal_receipts():
    a={'phase':'thermal-online','guid':'online','filename':'openenviro-thermal-record.json','state':'completed','received':100,'total':100,'bytes':100,'sha256':'a'*64}
    b={**a,'phase':'thermal-offline','guid':'offline','bytes':101,'received':101,'total':101,'sha256':'b'*64}
    def sel(phase,size,digest,error,result):
        return {'phase':phase,'selection':{'attempts':[{'ok':True,'bytes':size,'sha256':digest}],'bytes':size,'sha256':digest},'state':{'busy':'false','error':error,'value':'12.01','result':result,'selected':1}}
    return [('THERMAL DOWNLOAD RECEIPT: ',a),('THERMAL SELECTION RECEIPT: ',sel('valid',100,'a'*64,None,None)),('THERMAL SELECTION RECEIPT: ',sel('corrupt',100,'c'*64,'Replay numerical mismatch: /mass/inputKgPerDay','READY')),('THERMAL DOWNLOAD RECEIPT: ',b)]


def project_receipts():
    result = []
    def download(phase, index):
        result.append(('PROJECT DOWNLOAD RECEIPT: ',
                       dict(phase='oe-'+phase, guid='g'+str(index), filename='openenviro-project.openenviro',
                            state='completed', received=100, total=100, bytes=100, sha256=f'{index:064x}')))
    def select(index, name='openenviro-project.openenviro'):
        stamp = f'{index:064x}'
        result.append(('PROJECT SELECTION RECEIPT: ',
                       dict(phase=name, bytes=100, sha256=stamp, attempts=[dict(ok=True, bytes=100, sha256=stamp)])))
    download('pr37e-base', 1)
    select(10, 'change.oeproposal')
    select(10, 'change.oeproposal')
    download('pr37e-applied', 2)
    select(10, 'change.oeproposal')
    download('pr36b-precision', 3)
    select(11, 'legacy-lost.openenviro')
    download('pr06-missing', 4)
    select(4)
    download('pr06-completed', 5)
    select(3)
    download('pr06-online', 6)
    select(6)
    select(12, 'false-results.openenviro')
    select(13, 'future.openenviro')
    select(6)
    download('pr06-imported', 7)
    select(6)
    download('pr06-offline-resume', 8)
    select(6)
    download('pr06-offline-applied', 9)
    return result


def library_receipts():
    name='openenviro-scenario-library.json'
    data=dict(bytes=2345,sha256='9'*64)
    download=dict(guid='backup',state='completed',filename=name,total=2345,received=2345,**data)
    probe=dict(attempts=[dict(ok=True,**data)],**data)
    state=dict(events=1,file=dict(filename=name,**data),busy=False,selected=0,stale=False,alert=None,imported=True)
    return [('LIBRARY DOWNLOAD RECEIPT: ',download),('LIBRARY IMPORT RECEIPT: ',dict(probe=probe,state=state,before=3,after=6))]


def academy_receipts():
    name='openenviro-academy-progress.json'
    data=dict(bytes=1122,sha256='8'*64)
    download=dict(guid='attempts',state='completed',filename=name,total=1122,received=1122,**data)
    probe=dict(attempts=[dict(ok=True,**data)],**data)
    event=dict(events=1,file=dict(filename=name,**data))
    restore=dict(probe=probe,event=event,attempts=[2,0,0,2],confirmation='enabled',restored=True,cityUnchanged=True)
    return [('ACADEMY DOWNLOAD RECEIPT: ',download),('ACADEMY RESTORE RECEIPT: ',restore)]


def log(r=None,names=None,thermal=None,project=None,library=None,academy=None):
    academy=academy_receipts() if academy is None else academy
    library=library_receipts() if library is None else library
    project=project_receipts() if project is None else project
    thermal=thermal_receipts() if thermal is None else thermal
    return '\n'.join([prefix+json.dumps(row) for prefix,row in thermal+project+library+academy]+['PASS: '+name for name in (NAMES if names is None else names)]+['BROWSER LANE RECEIPT: '+json.dumps(receipt() if r is None else r),'OPENENVIRO BROWSER GATE PASS: 248 checks; 0 responsive audit warning(s).',''])


class TestBrowserEvidence(unittest.TestCase):
    def test_academy_backup_sequence_and_bytes(self):
        pair=academy_receipts()
        for bad in ([],pair[:1],pair[1:],pair[::-1],pair+pair):
            with self.assertRaises(ValueError):verify_browser_gate_log(log(academy=bad))
        for k,v in [('state','canceled'),('guid','backup'),('total',1133),('sha256','9'*64),('received',0),('filename','old.json')]:
            x=copy.deepcopy(pair)
            x[0][1][k]=v
            with self.assertRaises(ValueError):verify_browser_gate_log(log(academy=x))
        raw=log()
        selected=next(x for x in raw.splitlines() if x.startswith('ACADEMY RESTORE'))
        late=raw.replace(selected+'\n','').replace('BROWSER LANE RECEIPT:',selected+'\nBROWSER LANE RECEIPT:')
        with self.assertRaises(ValueError):verify_browser_gate_log(late)
        with self.assertRaises(ValueError):verify_browser_gate_log(raw.replace('"restored": true','"restored": false, "restored": true'))

    def test_academy_confirmed_restore_does_not_accept_mutated_records_or_repeat(self):
        for k,v in [('attempts',[2,0,2,2]),('attempts',[2,False,0,2]),('attempts',[2,0,0,1]),('cityUnchanged',1),
                    ('restored',False),('confirmation','disabled'),('extra',True)]:
            pair=academy_receipts()
            pair[1][1][k]=v
            with self.assertRaises(ValueError):verify_browser_gate_log(log(academy=pair))
        for v in [0,2,True]:
            pair=academy_receipts()
            pair[1][1]['event']['events']=v
            with self.assertRaises(ValueError):verify_browser_gate_log(log(academy=pair))

    def test_academy_only_the_detached_read_can_retry(self):
        pair=academy_receipts()
        report=pair[1][1]
        attempts=report['probe']['attempts']
        attempts.insert(0,dict(ok=False,error='NotReadableError'))
        self.assertEqual(verify_browser_gate_log(log(academy=pair)),receipt())
        for item in (report['probe'],attempts[-1],report['event']['file']):
            original=item['sha256']
            item['sha256']='a'*64
            with self.assertRaises(ValueError):verify_browser_gate_log(log(academy=pair))
            item['sha256']=original
        attempts[0]['error']='SecurityError'
        with self.assertRaises(ValueError):verify_browser_gate_log(log(academy=pair))
        attempts[0]['error']='NotReadableError'
        attempts[:0]=[attempts[0]]*2
        with self.assertRaises(ValueError):verify_browser_gate_log(log(academy=pair))

    def test_library_receipts_reject_partial_or_ambiguous_evidence(self):
        pair=library_receipts()
        for bad in ([],pair[:1],pair[1:],pair[::-1],pair+pair):
            with self.assertRaises(ValueError):verify_browser_gate_log(log(library=bad))
        for field,value in [('state','canceled'),('received',0),('total',2346),('guid',''),('sha256','0'*64)]:
            x=copy.deepcopy(pair)
            x[0][1][field]=value
            with self.assertRaises(ValueError):verify_browser_gate_log(log(library=x))
        for field,value in [('events',2),('events',True),('busy',True),('selected',1),('stale',True),
                            ('alert','read failed'),('imported',False),('file',{})]:
            x=copy.deepcopy(pair)
            x[1][1]['state'][field]=value
            with self.assertRaises(ValueError):verify_browser_gate_log(log(library=x))
        for n in (3,5,7,9):
            x=copy.deepcopy(pair)
            x[1][1]['after']=n
            with self.assertRaises(ValueError):verify_browser_gate_log(log(library=x))

    def test_library_probe_is_bounded_and_identical_to_change_event(self):
        pair=library_receipts()
        probe=pair[1][1]['probe']
        attempt=probe['attempts']
        attempt.insert(0,dict(ok=False,error='NotReadableError'))
        self.assertEqual(verify_browser_gate_log(log(library=pair)),receipt())
        attempt[0]['error']='SecurityError'
        with self.assertRaises(ValueError):verify_browser_gate_log(log(library=pair))
        attempt[0]['error']='NotReadableError'
        attempt[:0]=[attempt[0]]*2
        with self.assertRaises(ValueError):verify_browser_gate_log(log(library=pair))
        del attempt[:3]
        for item in (probe,attempt[-1],pair[1][1]['state']['file']):
            digest=item['sha256']
            item['sha256']='c'*64
            with self.assertRaises(ValueError):verify_browser_gate_log(log(library=pair))
            item['sha256']=digest

    def test_all_modes_and_line_endings(self):
        for budget in (1,2,3):
            for end in ('\n','\r\n'):
                r=receipt(budget)
                self.assertEqual(verify_browser_gate_log(log(r).replace('\n',end),expected_shell=SHELL,max_lanes=budget,max_seconds=360),r)
    def test_names_missing_replaced_duplicate(self):
        for names in (NAMES[:-1],NAMES[:-1]+['replacement'],NAMES[:-1]+[NAMES[0]]):
            with self.assertRaises(ValueError):verify_browser_gate_log(log(names=names))
    def test_wrong_shell_or_budget_or_timing(self):
        for kwargs in ({'expected_shell':'b'*32},{'max_lanes':2},{'max_seconds':100}):
            with self.assertRaises(ValueError):verify_browser_gate_log(log(),**kwargs)
    def test_worker_failures(self):
        for key,value in (('responsiveWarnings',1),('runtimeExceptions',1),('checks',33),('identitySha256','0'*64),('lane','core')):
            r=receipt();r['lanes'][1][key]=value
            with self.assertRaises(ValueError):verify_browser_gate_log(log(r))
    def test_missing_duplicate_and_wrong_order_receipt(self):
        s=log();line=[x for x in s.splitlines() if x.startswith('BROWSER LANE RECEIPT:')][0]
        for bad in (s.replace(line+'\n',''),line+'\n'+s,s+'ACCESSIBILITY AUDIT WARNING: worker warning\n',s+'OPENENVIRO BROWSER GATE FAILED: worker error\n',s.replace('"status": "PASS"','"status": "PASS", "status": "PASS"')):
            with self.assertRaises(ValueError):verify_browser_gate_log(bad)

    def test_thermal_receipts_required_and_exact(self):
        t=thermal_receipts()
        for invalid in (t[:-1], t+[t[0]], []):
            with self.assertRaises(ValueError):verify_browser_gate_log(log(thermal=invalid))
        for index,key,val in ((0,'received',99),(0,'state','inProgress'),(3,'guid','online')):
            changed=copy.deepcopy(t);changed[index][1][key]=val
            with self.assertRaises(ValueError):verify_browser_gate_log(log(thermal=changed))
        changed=copy.deepcopy(t);changed[1][1]['selection']['sha256']='d'*64;changed[1][1]['selection']['attempts'][0]['sha256']='d'*64
        with self.assertRaises(ValueError):verify_browser_gate_log(log(thermal=changed))
        changed=copy.deepcopy(t);changed[2][1]['state']['error']='NotReadableError'
        with self.assertRaises(ValueError):verify_browser_gate_log(log(thermal=changed))
        changed=copy.deepcopy(t);changed[1][1]['selection']['attempts'].insert(0,{'ok':False,'error':'SecurityError'})
        with self.assertRaises(ValueError):verify_browser_gate_log(log(thermal=changed))
        changed[1][1]['selection']['attempts'][0]['error']='NotReadableError'
        self.assertEqual(verify_browser_gate_log(log(thermal=changed)),receipt())

    def test_project_transport_requires_every_transfer_in_order(self):
        p=project_receipts()
        for invalid in (p[:-1], p+[p[0]], [], p[:7]+p[8:9]+p[7:8]+p[9:]):
            with self.assertRaises(ValueError):verify_browser_gate_log(log(project=invalid))
        for i,key,value in [(7,'received',101),(7,'state','inProgress'),(7,'guid','g1'),(8,'sha256','0'*64)]:
            q=copy.deepcopy(p)
            q[i][1][key]=value
            with self.assertRaises(ValueError):verify_browser_gate_log(log(project=q))

    def test_project_browser_probes_are_bounded_and_source_specific(self):
        rows=project_receipts()
        attempts=rows[8][1]['attempts']
        attempts.insert(0,dict(ok=False,error='NotReadableError'))
        self.assertEqual(verify_browser_gate_log(log(project=rows)),receipt())
        attempts[0]['error']='SecurityError'
        with self.assertRaises(ValueError):verify_browser_gate_log(log(project=rows))
        attempts[0]['error']='NotReadableError'
        attempts[:0]=[attempts[0]]*2
        with self.assertRaises(ValueError):verify_browser_gate_log(log(project=rows))
        for i in (8,19):
            rows=project_receipts()
            rows[i]=rows[10]
            with self.assertRaises(ValueError):verify_browser_gate_log(log(project=rows))

if __name__=='__main__':unittest.main()
