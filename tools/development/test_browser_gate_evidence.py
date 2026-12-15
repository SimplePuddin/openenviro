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


def log(r=None,names=None):
    return '\n'.join(['PASS: '+name for name in (NAMES if names is None else names)]+['BROWSER LANE RECEIPT: '+json.dumps(receipt() if r is None else r),'OPENENVIRO BROWSER GATE PASS: 248 checks; 0 responsive audit warning(s).',''])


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

if __name__=='__main__':unittest.main()
