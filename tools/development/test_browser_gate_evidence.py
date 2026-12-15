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


def log(r=None,names=None,thermal=None):
    thermal=thermal_receipts() if thermal is None else thermal
    return '\n'.join([prefix+json.dumps(row) for prefix,row in thermal]+['PASS: '+name for name in (NAMES if names is None else names)]+['BROWSER LANE RECEIPT: '+json.dumps(receipt() if r is None else r),'OPENENVIRO BROWSER GATE PASS: 248 checks; 0 responsive audit warning(s).',''])


class TestBrowserEvidence(unittest.TestCase):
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

if __name__=='__main__':unittest.main()
