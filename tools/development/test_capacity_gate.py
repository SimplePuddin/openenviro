import copy
import unittest
from pathlib import Path
from unittest.mock import patch

from capacity_gate import BASE_METRICS, BASE_DIST, BASE_SHELL, BUDGETS, capacity, verify_report, verify_compiler_report

IDENTITY = {'commit':'c'*64,'tree':'d'*64}


def sample():
    return {'metrics':{**BASE_METRICS,'offlineBytes': BASE_METRICS['offlineBytes']-20000,
                       'initialRaw': 580000, 'initialGzip':250000, 'largestJS':200000},
            'budgets':dict(BUDGETS), 'shell':{'status':'PASS','files':100,'bytes':1150000,
                       'version':'a'*32,'index_assets':28}, 'distSha256':'b'*64,
            'deploymentDecoder':{'status':'PASS','files':102,'liveAcceptance':'NOT_ASSERTED'},
            'warningKeys':['initialGzip','offlineBytes']}


class CapacityGateTests(unittest.TestCase):
    def test_valid_capacity(self):
        r=capacity(sample());self.assertEqual(r['savedBytes']['offlineBytes'],20000)
        self.assertEqual(r['offlineHeadroomBytes'],20593)

    def test_inadequate_saving_and_startup_regressions(self):
        for key,value in [('offlineBytes',BASE_METRICS['offlineBytes']-9999),
                          ('initialRaw',BASE_METRICS['initialRaw']+1),
                          ('initialGzip',BASE_METRICS['initialGzip']+1),
                          ('largestJS',BASE_METRICS['largestJS']+1)]:
            with self.subTest(key=key):
                r=sample();r['metrics'][key]=value
                with self.assertRaises(ValueError):capacity(r)

    def test_cannot_hide_data_or_raise_budget(self):
        for key,value in [('initialPresentationFiles',2),('initialPresentationBytes',1),('offlineBytes',False)]:
            with self.subTest(key=key):
                r=sample();r['metrics'][key]=value
                with self.assertRaises(ValueError):capacity(r)
        r=sample();r['budgets']['offlineBytes']+=1
        with self.assertRaises(ValueError):capacity(r)

    def test_incomplete_or_old_shell(self):
        for field,value in [('version',BASE_SHELL),('files',0),('bytes',0)]:
            with self.subTest(field=field):
                r=sample();r['shell'][field]=value
                with self.assertRaises(ValueError):capacity(r)
        r=sample();r['distSha256']=BASE_DIST
        with self.assertRaises(ValueError):capacity(r)
        r=sample();r['deploymentDecoder']['files']-=1
        with self.assertRaises(ValueError):capacity(r)

    def test_report_must_match_fresh_bytes_and_source(self):
        raw=sample();report={'schemaVersion':1,'scope':'STATIC_PRODUCTION_ASSETS_ONLY','status':'PASS',
                             'browserAcceptance':'NOT_ASSERTED',**IDENTITY,**raw}
        with patch('capacity_gate.git_identity',return_value=IDENTITY),patch('capacity_gate.measure',return_value=raw):
            self.assertEqual(verify_report(Path('.'),Path('.'),report)['status'],'PASS')
            for changed in ({**report,'commit':'e'*64},{**report,'distSha256':'e'*64},
                            {**report,'browserAcceptance':'PASS'},{**report,'metrics':{**raw['metrics'],'offlineBytes':1}}):
                with self.assertRaises(ValueError):verify_report(Path('.'),Path('.'),changed)

    def test_compiler_replay_must_be_exact(self):
        raw=sample();r={'status':'PASS','scope':'HOSTED_LINUX_LOCKED_NPM_REPLAY','byteMatch':True,
                        **IDENTITY,'online':raw,'offline':copy.deepcopy(raw)}
        with patch('capacity_gate.git_identity',return_value=IDENTITY):
            self.assertEqual(verify_compiler_report(Path('.'),r)['status'],'PASS')
            for changed in ({**r,'byteMatch':False},{**r,'tree':'e'*64},
                            {**r,'offline':{**raw,'distSha256':'e'*64}}):
                with self.assertRaises(ValueError):verify_compiler_report(Path('.'),changed)


if __name__=='__main__':unittest.main()
