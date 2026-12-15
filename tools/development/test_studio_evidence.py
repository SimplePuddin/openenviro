import hashlib
import tempfile
import unittest
from pathlib import Path
from tools.development.studio_evidence import CHECKS, STUDY_CHECKS, IMAGES, verify

class StudioEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup);self.folder=Path(self.temp.name)
        data=b'\x89PNG\r\n\x1a\n'+b'x'*1100
        for name in IMAGES:(self.folder/name).write_bytes(data)
        self.report={'schemaVersion':1,'scope':'LIVE_CITY_STUDIO_SCRIPTED_TASKS','status':'PASS','sourceTree':'a'*64,'shell':'b'*32,'checks':CHECKS[:],'layouts':[{'language':l,'width':w,'left':12,'right':w-12,'scrollWidth':w-50,'clientWidth':w-50,'minHeight':44,'controls':28,'outside':0} for l in ('en','tr','de') for w in (320,768,1280)],'screenshots':[{'name':n,'sha256':hashlib.sha256(data).hexdigest()} for n in IMAGES],'initialRevision':0,'finalRevision':3,'generated':1200,'beforeLandfill':462,'proposalLandfill':396,'expectedLandfill':396,'afterLandfill':396,'targetPercent':40,'compostPercent':50,'rejectPercent':10}
        self.report['studyChecks']=STUDY_CHECKS[:]
        self.report['studyLayouts']=[dict(r) for r in self.report['layouts']]
        self.report['study']={'linked':{'days':300,'initialPercent':30,'before':{'fleet':4,'compost':1.4,'landfill':462},'after':{'fleet':4,'compost':1.2,'landfill':396}},'name':'Incomplete study A','baseRevision':0,'reopenRevision':0,'offlineRevision':0,'missing':'','baseUnchanged':True,'offlineUnchanged':True,'storageSha256':'c'*64,'offlineStorageSha256':'c'*64,'screening':{'percent':50,'usedDraft':50,'liveRevision':0,'ceiling':333.3,'annualLandfill':330,'priorLandfill':336.6}}
    def check(self,r):return verify(r,self.folder,'a'*64,'b'*32)
    def test_valid_fixture(self):self.assertTrue(self.check(self.report))
    def test_incomplete_tasks(self):
        self.report['checks'].pop()
        with self.assertRaises(ValueError):self.check(self.report)
    def test_wrong_tree(self):
        self.report['sourceTree']='c'*64
        with self.assertRaises(ValueError):self.check(self.report)
    def test_layout_overflow(self):
        self.report['layouts'][0]['scrollWidth']=320
        with self.assertRaises(ValueError):self.check(self.report)
    def test_wrong_revision(self):
        self.report['finalRevision']=2
        with self.assertRaises(ValueError):self.check(self.report)
    def test_wrong_mass(self):
        self.report['proposalLandfill']=397
        with self.assertRaises(ValueError):self.check(self.report)
    def test_wrong_screenshot(self):
        (self.folder/IMAGES[0]).write_bytes(b'corrupt')
        with self.assertRaises(ValueError):self.check(self.report)
    def test_missing_study_task(self):
        self.report['studyChecks'].pop()
        with self.assertRaises(ValueError):self.check(self.report)
    def test_saved_storage_identity_mismatch(self):
        self.report['study']['offlineStorageSha256']='d'*64
        with self.assertRaises(ValueError):self.check(self.report)
    def test_saved_revision_mismatch(self):
        self.report['study']['offlineRevision']=1
        with self.assertRaises(ValueError):self.check(self.report)
    def test_false_screening_result(self):
        self.report['study']['screening']['priorLandfill']=332
        with self.assertRaises(ValueError):self.check(self.report)
    def test_unexpanded_or_cramped_study_layout(self):
        self.report['studyLayouts'][2]['right']=750
        with self.assertRaises(ValueError):self.check(self.report)
        self.report['studyLayouts'][2]=dict(self.report['layouts'][2],controls=20)
        with self.assertRaises(ValueError):self.check(self.report)
    def test_forged_linked_flow(self):
        self.report['study']['linked']['after']['compost']=9
        with self.assertRaises(ValueError):self.check(self.report)
