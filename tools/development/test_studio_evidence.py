import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from tools.development.studio_evidence import CHECKS, STUDY_CHECKS, FACILITY_CHECKS, IMAGES, CITY_FIELDS, FACILITY_FIELDS, verify

class StudioEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup);self.folder=Path(self.temp.name)
        data=b'\x89PNG\r\n\x1a\n'+b'x'*1100
        for name in IMAGES:(self.folder/name).write_bytes(data)
        self.report={'schemaVersion':1,'scope':'LIVE_CITY_STUDIO_SCRIPTED_TASKS','status':'PASS','sourceTree':'a'*64,'shell':'b'*32,'checks':CHECKS[:],'layouts':[{'language':l,'width':w,'left':12,'right':w-12,'scrollWidth':w-50,'clientWidth':w-50,'minHeight':44,'controls':28,'outside':0} for l in ('en','tr','de') for w in (320,768,1280)],'screenshots':[{'name':n,'sha256':hashlib.sha256(data).hexdigest()} for n in IMAGES],'initialRevision':0,'finalRevision':3,'generated':1200,'beforeLandfill':462,'proposalLandfill':396,'expectedLandfill':396,'afterLandfill':396,'targetPercent':40,'compostPercent':50,'rejectPercent':10}
        self.report['studyChecks']=STUDY_CHECKS[:]
        self.report['studyLayouts']=[dict(r) for r in self.report['layouts']]
        self.report['study']={'linked':{'days':300,'initialPercent':30,'before':{'fleet':4,'compost':1.4,'landfill':462},'after':{'fleet':4,'compost':1.2,'landfill':396}},'name':'Incomplete study A','baseRevision':0,'reopenRevision':0,'offlineRevision':0,'missing':'','baseUnchanged':True,'offlineUnchanged':True,'storageSha256':'c'*64,'offlineStorageSha256':'c'*64,'screening':{'percent':50,'usedDraft':50,'liveRevision':0,'ceiling':333.3,'annualLandfill':330,'priorLandfill':336.6}}
        self.report['fieldSets']=[{'language':l,'city':CITY_FIELDS[:],'facility':FACILITY_FIELDS[:]} for l in ('en','tr','de')]
        self.report['facilityChecks']=FACILITY_CHECKS[:]
        self.report['facilityLayouts']=[dict(r,controls=40) for r in self.report['layouts']]
        # A fully specified synthetic 4 t/day fixture. Independently calculate feasible plans.
        raw={'directCapacity':'5','sortCapacity':'5','directCapital':'10000','sortCapital':'300000','directFixed':'10000','sortFixed':'40000','directVariable':'60','sortVariable':'40','directKm':'20','sortKm':'10','freight':'0.12','yield':'60','price':'25','budget':'1000000','landfill':'3','years':'10','discount':'4'}
        plans=[]
        for j in range(21):
            sorting=j/5;direct=4-sorting;product=.6*sorting;landfill=4-product
            if landfill>3:continue
            capital=(10000 if direct else 0)+(300000 if sorting else 0)
            opex=(10000 if direct else 0)+(40000 if sorting else 0)+300*(62.4*direct+41.2*sorting)
            sales=300*25*product
            cost=capital+(opex-sales)*sum(1/1.04**i for i in range(1,11))
            plans.append((cost,{'direct':direct,'sorting':sorting,'product':product,'landfill':landfill,'capital':capital,'opex':opex,'sales':sales}))
        cost,metrics=min(plans,key=lambda x:x[0]);result={'status':'FEASIBLE','enumerated':21,'feasible':len(plans),'sha':'e'*64,'cost':cost,'metrics':metrics}
        import copy
        self.report['facility']={'assumptions':{'kind':'synthetic','source':'OpenEnviro screening example (not measured)','raw':raw},'result':result,'offlineResult':copy.deepcopy(result),'revision':0,'offlineRevision':0,'storageSha256':'f'*64,'offlineStorageSha256':'f'*64,'ownerUnchanged':True}
        profile=json.dumps({'schemaVersion':1,'base':{'id':'fixture','revision':0},'draft':self.report['facility']['assumptions']}).encode()
        for name,key in [('facility-transfer.json','transferSha256'),('facility-transfer-offline.json','offlineTransferSha256')]:
            (self.folder/name).write_bytes(profile);self.report['facility'][key]=hashlib.sha256(profile).hexdigest()
    def test_portable_profile_missing_or_modified(self):
        path=self.folder/'facility-transfer-offline.json';path.write_bytes(b'{}')
        with self.assertRaises(ValueError):self.check(self.report)
    def test_portable_profile_wrong_revision_even_with_matching_hash(self):
        path=self.folder/'facility-transfer.json';profile=json.loads(path.read_bytes());profile['base']['revision']=1;raw=json.dumps(profile).encode();path.write_bytes(raw);self.report['facility']['transferSha256']=hashlib.sha256(raw).hexdigest()
        with self.assertRaises(ValueError):self.check(self.report)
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

    def test_facility_missing_task(self):
        self.report['facilityChecks'].pop()
        with self.assertRaises(ValueError):self.check(self.report)
    def test_facility_false_optimum(self):
        for k in ('result','offlineResult'):self.report['facility'][k]['cost']+=10
        with self.assertRaises(ValueError):self.check(self.report)
    def test_facility_missing_allocations(self):
        for k in ('result','offlineResult'):self.report['facility'][k]['enumerated']=20
        with self.assertRaises(ValueError):self.check(self.report)
    def test_facility_incomplete_profile_replay(self):
        self.report['facility']['offlineStorageSha256']='d'*64
        with self.assertRaises(ValueError):self.check(self.report)
    def test_facility_wrong_provenance(self):
        self.report['facility']['assumptions']['kind']='declared'
        with self.assertRaises(ValueError):self.check(self.report)
    def test_facility_owner_change(self):
        self.report['facility']['offlineRevision']=1
        with self.assertRaises(ValueError):self.check(self.report)
    def test_missing_scoped_field_inventory(self):
        del self.report['fieldSets']
        with self.assertRaises(ValueError):self.check(self.report)
    def test_same_count_wrong_city_identity(self):
        self.report['fieldSets'][0]['city'][0]=FACILITY_FIELDS[0]
        with self.assertRaises(ValueError):self.check(self.report)
    def test_facility_fields_and_locale_must_match(self):
        self.report['fieldSets'][2]['facility'].pop()
        with self.assertRaises(ValueError):self.check(self.report)
        self.report['fieldSets'][2]['facility']=FACILITY_FIELDS[:]
        self.report['fieldSets'][2]['language']='tr'
        with self.assertRaises(ValueError):self.check(self.report)
