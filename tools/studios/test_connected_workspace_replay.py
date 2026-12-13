"""Regression checks for the browser evidence contract, using explicit fixtures.

These unit fixtures are not real browser acceptance. The real replay command
requires browser downloads and a matching report on a clean candidate tree.
"""
import copy
import json
import re
import unittest
from pathlib import Path
from verify_connected_workspace import (
    NAMES, ORACLE, ROOT, STUDY_ORACLE, identity, verify_browser_contract,
    verify_study,
)


class BrowserContractTest(unittest.TestCase):
    def setUp(self):
        self.html = b'unit fixture only'
        self.report = {
            'status': 'PASS', 'scope': 'CONNECTED_MATERIAL_WORKSPACE_FILE_OFFLINE',
            'checkNames': list(NAMES), 'checks': len(NAMES), 'browser': 'unit-fixture',
            'transport': 'websocket', 'externalRequests': 0, 'uncaughtExceptions': 0,
            'labSha256': identity(self.html)['sha256'], 'oracle': copy.deepcopy(ORACLE),
            'layout': [dict(language=l,width=w,innerWidth=w,clientWidth=w,scrollWidth=w,
                            visibleControls=25,minTouchHeight=44)
                       for l in ('en','de','tr') for w in (320,768,1280)],
        }

    def test_browser_inventory_matches_actual_script(self):
        source = (Path(__file__).parent/'verify_connected_browser.mjs').read_text(encoding='utf-8')
        self.assertEqual(re.findall(r"\bpass\('([^']+)'\)", source), NAMES)
        self.assertEqual(len(set(NAMES)), 16)

    def test_exact_inventory_accepted(self):
        verify_browser_contract(self.html, self.report)

    def test_old_inventory_rejected(self):
        self.report['checkNames'] = NAMES[:11] + NAMES[-1:]
        self.report['checks'] = 12
        with self.assertRaisesRegex(ValueError, 'Incomplete or mismatched'):
            verify_browser_contract(self.html, self.report)

    def test_missing_duplicate_reordered_or_unknown_check_rejected(self):
        for names in (NAMES[:-1], NAMES[:-1]+[NAMES[0]], list(reversed(NAMES)), NAMES[:-1]+['unknown']):
            with self.subTest(names=names):
                self.report['checkNames'] = names
                self.report['checks'] = len(names)
                with self.assertRaises(ValueError):
                    verify_browser_contract(self.html, self.report)

    def test_html_network_exception_and_layout_mismatch_rejected(self):
        for field, value in [('labSha256','0'*64),('externalRequests',1),('uncaughtExceptions',1),('layout',[])]:
            with self.subTest(field=field):
                report = {**self.report,field:value}
                with self.assertRaises(ValueError):
                    verify_browser_contract(self.html,report)
        self.report['layout'][0]['scrollWidth'] += 1
        with self.assertRaisesRegex(ValueError, 'Layout'):
            verify_browser_contract(self.html,self.report)


class StudyDownloadsTest(unittest.TestCase):
    def setUp(self):
        data = ROOT/'data/material'
        self.archive = (data/'material-analytic.openenviro').read_bytes()
        self.routing = (data/'routing-analytic.plan.json').read_bytes()
        self.initial = (data/'connected-mrf-analytic.plan.json').read_bytes()
        self.plan = json.loads(self.initial)
        self.plan['facilities'][1]['stages'][0]['capacityTonnesPerHour'] = 2.9
        self.raw = self.encode(self.plan)
        basis = json.loads(self.routing)['basis']
        self.record = {
            'schema':'openenviro-connected-study-v1', 'scope':'SELECTED_DESIGN_DAY_OPTION',
            'projectId':basis['projectId'], 'archiveProjectRevision':basis['projectRevision'],
            'studyId':'study-'+identity(self.initial)['sha256'][:32], 'studySequence':3,
            'inputs':{'archiveSha256':identity(self.archive)['sha256'],
                      'routingPlanSha256':identity(self.routing)['sha256'],
                      'connectedPlanSha256':identity(self.raw)['sha256']},
            'models':{'material':basis['materialModelFingerprint'],
                      'mrf':self.plan['basis']['mrfProjectFingerprint'],
                      'adapter':'connected-material-preview-v1.1'},
            'decision':'SELECTED', 'application':'NOT_APPLIED', 'authenticity':'NOT_ESTABLISHED',
        }

    @staticmethod
    def encode(value):
        return (json.dumps(value,sort_keys=True,separators=(',',':'))+'\n').encode()

    def test_selected_capacity_replayed(self):
        result=verify_study(self.archive,self.routing,self.raw,self.encode(self.record))
        self.assertEqual(result['oracle'],STUDY_ORACLE)
        self.assertEqual(result['studySequence'],3)
        self.assertEqual(len(result['downloads']),4)

    def test_source_byte_changes_rejected(self):
        for archive,routing in [(self.archive+b' ',self.routing),(self.archive,self.routing+b' ')]:
            with self.assertRaisesRegex(ValueError,'bytes differ'):
                verify_study(archive,routing,self.raw,self.encode(self.record))

    def test_sidecar_claims_and_identity_rejected(self):
        for field,value in [('application','APPLIED'),('decision','PREVIEW_ONLY'),('studySequence',2),
                            ('studyId','study-wrong'),('authenticity','VERIFIED'),('inputs',{}),('models',{})]:
            with self.subTest(field=field):
                with self.assertRaisesRegex(ValueError,'sidecar differs'):
                    verify_study(self.archive,self.routing,self.raw,self.encode({**self.record,field:value}))

    def test_only_the_intended_capacity_change_allowed_even_with_updated_hash(self):
        self.plan['facilities'][0]['provenance']['citation'] += ' tampered'
        raw = self.encode(self.plan)
        self.record['inputs']['connectedPlanSha256'] = identity(raw)['sha256']
        with self.assertRaisesRegex(ValueError,'more than the specified capacity'):
            verify_study(self.archive,self.routing,raw,self.encode(self.record))

    def test_wrong_capacity_rejected(self):
        self.plan['facilities'][1]['stages'][0]['capacityTonnesPerHour'] = 1.45
        raw = self.encode(self.plan)
        self.record['inputs']['connectedPlanSha256'] = identity(raw)['sha256']
        with self.assertRaisesRegex(ValueError,'more than the specified capacity'):
            verify_study(self.archive,self.routing,raw,self.encode(self.record))


if __name__ == '__main__':
    unittest.main(verbosity=2)
