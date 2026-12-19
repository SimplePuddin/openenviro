"""Regression cases for the read-only generation trace and snapshot replay."""
import copy
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

path=Path(__file__).resolve().parents[1]/'science'/'methane_trace_audit.py'
spec=importlib.util.spec_from_file_location('methane_trace_audit',path)
audit=importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class MethaneTrace(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        data=audit.cases()['pulses']
        t=json.loads(subprocess.check_output(['node','--input-type=module','-e',audit.NODE],
                                              cwd=audit.ROOT,input=json.dumps([data]).encode(),timeout=30))[0]
        cls.record=dict(t,fraction=.45,source='manual',assumptions='EDITED_ASSUMPTIONS',
                        potential='manual',capacity=None,project=None)

    def test_direct_nodes_match_both_engines(self):
        report=audit.audit(audit.cases())
        self.assertEqual(report['cases'],12)
        cases={r['case']:r for r in report['results']}
        self.assertEqual(cases['full']['cohorts'],200)
        self.assertEqual(cases['intake']['cohorts'],0)
        self.assertEqual(cases['no-decay']['leftGridRelativeGap'],None)
        self.assertAlmostEqual(cases['first']['typescript'],1654057.5226392762,delta=1e-8)
        self.assertAlmostEqual(cases['first']['leftGridRelativeGap'],.005012520859401,places=14)
        self.assertEqual(cases['future']['typescript'],cases['second']['typescript'])

    def test_zero_row_and_annual_vs_cumulative(self):
        r=self.record
        self.assertEqual([c['year'] for c in r['cohorts']],[2020,2021,2022])
        self.assertEqual(r['cohorts'][1]['methane'],0)
        self.assertAlmostEqual(r['annual'],2323681.8993875165,delta=1e-8)
        self.assertAlmostEqual(r['cumulative'],5551127.607378028,delta=1e-8)
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'case.json'
            path.write_text(json.dumps(r),encoding='utf-8')
            self.assertEqual(audit.replay(path)['status'],'PASS')
            path.write_text('{"k":0,'+json.dumps(r)[1:],encoding='utf-8')
            with self.assertRaisesRegex(ValueError,'duplicate'):
                audit.replay(path)

    def test_invalid_data_is_not_zero(self):
        for key,bad in [('k',None),('year',2024.5),('fraction',False),('l0',-1),
                        ('intake',[[2020,0],[2022,0]]),('intake',[[2020,None]]),('intake',[])]:
            with self.subTest(key=key),self.assertRaises(ValueError):
                audit.inputs({**self.record,key:bad})

    def test_reject_stale_outputs_or_wrong_basis(self):
        for field,value in [('k',.06),('reference','VERIFIED'),('annual',0),('sum',0),
                            ('method','FOD-L10/1'),('cohorts',[]),('units',{}),('project',{})]:
            with self.subTest(field=field),self.assertRaises(ValueError):
                audit.audit({'bad':{**self.record,field:value}},True)
        changed=copy.deepcopy(self.record)
        changed['intake'][0][1]=200001
        with self.assertRaises(ValueError):
            audit.audit({'bad':changed},True)

    def test_underflow_does_not_create_nan(self):
        r=audit.audit({'limit':{**audit.cases()['first'],'k':1e308}})['results'][0]
        self.assertEqual(r['typescript'],0)
        self.assertIsNone(r['leftGridRelativeGap'])


if __name__=='__main__':
    unittest.main()
