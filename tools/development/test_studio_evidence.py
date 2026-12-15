import hashlib
import tempfile
import unittest
from pathlib import Path
from tools.development.studio_evidence import CHECKS, IMAGES, verify

class StudioEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup);self.folder=Path(self.temp.name)
        data=b'\x89PNG\r\n\x1a\n'+b'x'*1100
        for name in IMAGES:(self.folder/name).write_bytes(data)
        self.report={'schemaVersion':1,'scope':'LIVE_CITY_STUDIO_SCRIPTED_TASKS','status':'PASS','sourceTree':'a'*64,'shell':'b'*32,'checks':CHECKS[:],'layouts':[{'language':l,'width':w,'left':12,'right':w-12,'scrollWidth':w-50,'clientWidth':w-50,'minHeight':44,'controls':20,'outside':0} for l in ('en','tr','de') for w in (320,768,1280)],'screenshots':[{'name':n,'sha256':hashlib.sha256(data).hexdigest()} for n in IMAGES],'initialRevision':0,'finalRevision':3,'generated':1200,'beforeLandfill':462,'proposalLandfill':396,'expectedLandfill':396,'afterLandfill':396,'targetPercent':40,'compostPercent':50,'rejectPercent':10}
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
