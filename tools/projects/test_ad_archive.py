"""V8 independent Python tests, actual accepted solver and archive implementations."""
import copy
import hashlib
import json
import unittest
from pathlib import Path
import ad_archive as ad
import project_archive as shared

ROOT=Path(__file__).resolve().parents[2]
def read(name):return shared.read_json((ROOT/'data'/f'{name}.json').read_bytes())
def sample(linked=False):
    base=read('mrf/mrf-teaching')
    if linked:
        link=read('ad/mrf-linked-synthetic');process=link.pop('process');base['mrf'].update(periodDays=process['periodDays'],source={'kind':'manual','components':process['components']},stages=process['stages']);settings={'kind':'mrf-terminal',**link}
        for p in base['mrf']['metadata'].values():p['periodOfRecord']='Ten explicitly represented synthetic days'
    else:settings={'kind':'manual','input':read('ad/glucose-synthetic')}
    return ad.parse_document({'kind':'openenviro-ad-project','schemaVersion':1,'model':ad.MODEL,'mrf':base,'ad':settings,'provenance':{'ad':{'status':'SYNTHETIC','note':'Original synthetic screening case; not plant data.'}}})

class AdArchiveTests(unittest.TestCase):
    def test_manual(self):
        r=ad.replay_document(sample());self.assertEqual(r['status'],'READY');self.assertAlmostEqual(r['result']['ad']['result']['gas']['methaneNm3PerDay'],336.21);self.assertIsNone(r['result']['ad']['link'])
    def test_linked_oracle(self):
        r=ad.replay_document(sample(True));self.assertEqual(r['status'],'READY');x=r['result']['ad'];a=x['link']['allocations'][0];self.assertAlmostEqual(a['availableWetKgPerDay'],7500);self.assertAlmostEqual(a['routedWetKgPerDay'],3000);self.assertAlmostEqual(a['remainingWetKgPerDay'],4500);self.assertAlmostEqual(x['result']['gas']['methaneNm3PerDay'],100.863);self.assertAlmostEqual(x['result']['balances']['massErrorKgPerDay'],0);self.assertAlmostEqual(x['result']['balances']['methaneErrorNm3PerDay'],0)
    def test_fresh_period(self):
        p=sample(True);p['mrf']['mrf']['periodDays']=20;r=ad.replay_document(p)['result']['ad'];self.assertAlmostEqual(r['link']['allocations'][0]['routedWetKgPerDay'],1500);self.assertAlmostEqual(r['result']['gas']['methaneNm3PerDay'],50.4315)
    def test_roundtrip(self):
        for linked in (False,True):
            p=sample(linked);before=copy.deepcopy(p);b=ad.pack_project(p);r=ad.inspect_archive(b);self.assertEqual(r['resultStatus'],'REPRODUCED');self.assertEqual(p,before);self.assertEqual(ad.pack_project(r['document']),b)
    def test_missing_input(self):
        p=sample();p['ad']=None;r=ad.replay_document(p);self.assertEqual(r['status'],'MISSING_INPUT');self.assertIsNone(r['result'])
    def test_blocked_upstream(self):
        p=sample(True);p['mrf']['mrf']['periodDays']=None;r=ad.replay_document(p);self.assertEqual(r['scopes']['ad'],'BLOCKED');self.assertIsNone(r['result'])
    def test_unknown_stream(self):
        p=sample(True);p['ad']['streamKey']='unknown';self.assertEqual(ad.replay_document(p)['issues'][-1]['code'],'SOURCE_UNAVAILABLE')
    def test_zero_route(self):
        p=sample(True);p['ad']['declarations'][0]['routeFraction']=0;r=ad.replay_document(p);self.assertEqual(r['status'],'READY');self.assertEqual(r['result']['ad']['result']['gas']['methaneNm3PerDay'],0)
    def test_sale_conflict(self):
        p=sample(True);p['ad']['streamKey']='["product","screen","recovery"]';p['mrf']['mrf']['pricing']={'currency':'TRY','priceDate':'2026-12-09','source':{'kind':'SYNTHETIC','citation':'Original synthetic value'},'products':[{'productId':'recovery','marketedFraction':0.5,'pricePerTonne':1}]};self.assertEqual(ad.replay_document(p)['issues'][-1]['code'],'ROUTING_CONFLICT');p['mrf']['mrf']['pricing']['products'][0]['marketedFraction']=0;self.assertEqual(ad.replay_document(p)['status'],'READY')
    def test_bad_declarations(self):
        for key,value in [('routeFraction',1.01),('id','other'),('conversionFraction',False),('substrate',{})]:
            p=sample(True);p['ad']['declarations'][0][key]=value;self.assertEqual(ad.replay_document(p)['issues'][-1]['code'],'CALCULATION')
    def test_missing_fields(self):
        p=sample();del p['ad']['input']['addedWaterKgPerDay'];self.assertEqual(ad.replay_document(p)['status'],'INVALID')
    def test_reject_identity(self):
        p=sample();p['model']['fingerprint']='wrong';self.assertRaises(ValueError,ad.parse_document,p)
    def test_extra_snapshot(self):
        p=sample(True);p['ad']['process']={};self.assertRaises(ValueError,ad.parse_document,p)
    def test_blank_stream(self):
        p=sample(True);p['ad']['streamKey']=' ';self.assertRaises(ValueError,ad.parse_document,p)
    def test_unsafe_json(self):
        for b in (b'{"ad":1,"ad":2}',b'{"__proto__":1}',b'{"x":NaN}',b'\xff'):
            with self.subTest(b=b):self.assertRaises(ValueError,shared.read_json,b)
    def test_corrupt_zip(self):
        b=bytearray(ad.pack_project(sample()));b[100]^=1;self.assertRaises(ValueError,ad.inspect_archive,bytes(b));self.assertRaises(ValueError,ad.inspect_archive,bytes(b[:-1]))
    def test_rehashed_forgery(self):
        parts=shared.decode_zip(ad.pack_project(sample()));r=shared.read_json(parts['results.json']);r['result']['ad']['result']['gas']['methaneNm3PerDay']+=1;parts['results.json']=shared.json_bytes(r);m=shared.read_json(parts['manifest.json']);m['entries'][1].update(bytes=len(parts['results.json']),sha256=hashlib.sha256(parts['results.json']).hexdigest());parts['manifest.json']=shared.json_bytes(m);self.assertRaisesRegex(ValueError,'do not reproduce',ad.inspect_archive,shared.encode_zip(parts))
    def test_old_versions(self):
        cases=[('projects/synthetic-medium','project'),('engineering/connected-teaching','engineering'),('operations/operations-teaching','operations'),('transport/transport-teaching','transport'),('material/material-teaching','material'),('water/water-teaching','water'),('mrf/mrf-teaching','mrf')]
        for name,kind in cases:
            with self.subTest(kind=kind):r=ad.inspect_connected_archive((ROOT/'data'/f'{name}.openenviro').read_bytes());self.assertEqual(r['kind'],kind);self.assertEqual(r['resultStatus'],'REPRODUCED')
    def test_old_archives_not_attachable_as_v7(self):
        self.assertRaises(ValueError,ad.mrf.inspect_archive,(ROOT/'data/projects/synthetic-medium.openenviro').read_bytes())
    def test_size_limit(self):self.assertRaises(ValueError,ad.inspect_archive,b'x'*(shared.MAX_BYTES+1))

if __name__=='__main__':unittest.main()
