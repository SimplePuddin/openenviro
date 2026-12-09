"""Independent Python V9 tests: exact prior models and bounded replay."""
import copy
import hashlib
import json
import unittest
from pathlib import Path
import wte_archive as wte
import project_archive as shared
from test_ad_archive import sample as ad_sample
ROOT=Path(__file__).resolve().parents[2]
def read(name):return shared.read_json((ROOT/'data'/f'{name}.json').read_bytes())
def sample(linked=False,with_ad=False):
    base=ad_sample(linked);base={'kind':'ad','document':base} if with_ad else {'kind':'mrf','document':base['mrf']}
    fuel=read('wte/carbon-synthetic')
    if linked:
        raw=read('ad/mrf-linked-synthetic');fuel.pop('feeds');fuel['auxElectricKwhPerDay']=0
        d=raw['declarations'][0];settings={'kind':'mrf-terminal','streamKey':raw['streamKey'],'declarations':[{'id':d['id'],'dry':{**d['substrate'],'Cl':0,'ash':0},'routeFraction':.5,'fossilCarbonFraction':0,'heatingValue':{'basis':'DRY_LHV','mjPerKg':15},'source':{'kind':'SYNTHETIC','citation':'Synthetic explicit LHV; not plant measurement'}}],'settings':fuel}
    else:settings={'kind':'manual','input':fuel}
    return wte.parse_document({'kind':'openenviro-wte-project','schemaVersion':1,'model':wte.MODEL,'base':base,'wte':settings,'provenance':{'wte':{'status':'SYNTHETIC','note':'Original synthetic case; no plant data.'}}})
class WteArchiveTests(unittest.TestCase):
    def test_manual(self):
        for with_ad in (False,True):
            r=wte.replay_document(sample(with_ad=with_ad));self.assertEqual(r['status'],'READY');self.assertIsNone(r['result']['wte']['link']);self.assertAlmostEqual(r['result']['wte']['result']['combustion']['fossilCo2KgPerDay'],44.01);self.assertEqual(r['result']['ad'] is not None,with_ad)
    def test_capacity_oracle(self):
        p=sample(True,True);p['wte']['settings']['capacityKgPerHour']=100;r=wte.replay_document(p)['result'];a=r['wte']['link']['allocations'][0]
        for k,v in {'availableWetKgPerDay':7500,'adReservedWetKgPerDay':3000,'wteReservedWetKgPerDay':3750,'wteProcessedWetKgPerDay':1000,'wteUnprocessedWetKgPerDay':2750,'unassignedWetKgPerDay':750,'balanceErrorKgPerDay':0}.items():self.assertAlmostEqual(a[k],v)
        self.assertAlmostEqual(r['ad']['result']['gas']['methaneNm3PerDay'],100.863);self.assertAlmostEqual(r['wte']['result']['energy']['wasteLhvMjPerKgAsReceived'],15*.180156-2.442*.819844)
    def test_exact_split(self):
        p=sample(True,True);p['wte']['declarations'][0]['routeFraction']=.6;p['wte']['settings']['capacityKgPerHour']=100;a=wte.replay_document(p)['result']['wte']['link']['allocations'][0];self.assertAlmostEqual(a['unassignedWetKgPerDay'],0);self.assertAlmostEqual(a['wteUnprocessedWetKgPerDay'],3500)
    def test_double_allocation(self):
        p=sample(True,True);p['wte']['declarations'][0]['routeFraction']=.61;self.assertEqual(wte.replay_document(p)['issues'][-1]['code'],'ROUTING_CONFLICT')
    def test_period_and_zero(self):
        p=sample(True);p['base']['document']['mrf']['periodDays']=20;a=wte.replay_document(p)['result']['wte']['link']['allocations'][0];self.assertAlmostEqual(a['wteReservedWetKgPerDay'],1875);p['wte']['settings']['capacityKgPerHour']=0;a=wte.replay_document(p)['result']['wte']['link']['allocations'][0];self.assertAlmostEqual(a['wteUnprocessedWetKgPerDay'],1875);self.assertAlmostEqual(a['wteProcessedWetKgPerDay'],0)
    def test_roundtrip(self):
        for linked in (False,True):
            for with_ad in (False,True):
                p=sample(linked,with_ad);before=copy.deepcopy(p);b=wte.pack_project(p);r=wte.inspect_archive(b);self.assertEqual(r['resultStatus'],'REPRODUCED');self.assertEqual(p,before);self.assertEqual(wte.pack_project(r['document']),b)
    def test_missing_draft(self):
        p=sample();p['wte']=None;r=wte.inspect_archive(wte.pack_project(p))['replay'];self.assertEqual(r['status'],'MISSING_INPUT');self.assertIsNone(r['result'])
    def test_blocked_base(self):
        p=sample(True,True);p['base']['document']['ad']=None;r=wte.replay_document(p);self.assertEqual(r['scopes']['wte'],'BLOCKED');self.assertIsNone(r['result'])
    def test_unknown_stream(self):
        p=sample(True);p['wte']['streamKey']='bad';self.assertEqual(wte.replay_document(p)['issues'][-1]['code'],'SOURCE_UNAVAILABLE')
    def test_bad_route(self):
        for value in (True,-1,.0+1.01,'0.5'):
            p=sample(True);p['wte']['declarations'][0]['routeFraction']=value;self.assertEqual(wte.replay_document(p)['status'],'INVALID')
    def test_bad_component_order(self):
        p=sample(True);p['wte']['declarations'][0]['id']='wrong';self.assertEqual(wte.replay_document(p)['status'],'INVALID')
    def test_composition_conflict(self):
        p=sample(True);p['wte']['declarations'][0]['dry']['C']+=.01;p['wte']['declarations'][0]['dry']['O']-=.01;self.assertEqual(wte.replay_document(p)['issues'][-1]['code'],'COMPOSITION_CONFLICT')
    def test_chlorine_and_phosphorus(self):
        p=sample(True);c=p['base']['document']['mrf']['source']['components'][0];c['elementMasses']['C']-=1;c['elementMasses']['P']=.5;c['uncharacterizedDryMass']=.5;d=p['wte']['declarations'][0]['dry'];d.update(C=c['elementMasses']['C']/c['dryMass'],Cl=.25/c['dryMass'],ash=.75/c['dryMass']);r=wte.replay_document(p);self.assertEqual(r['status'],'READY');d['Cl']+=d['ash'];d['ash']=0;self.assertEqual(wte.replay_document(p)['issues'][-1]['code'],'COMPOSITION_CONFLICT')
    def test_sale_conflict(self):
        p=sample(True);p['wte']['streamKey']='["product","screen","recovery"]';p['base']['document']['mrf']['pricing']={'currency':'TRY','priceDate':'2026-12-09','source':{'kind':'SYNTHETIC','citation':'Synthetic price'},'products':[{'productId':'recovery','marketedFraction':.5,'pricePerTonne':1}]};self.assertEqual(wte.replay_document(p)['issues'][-1]['code'],'ROUTING_CONFLICT');p['wte']['declarations'][0]['routeFraction']=0;self.assertEqual(wte.replay_document(p)['status'],'READY')
    def test_explicit_manual_not_linked(self):
        p=sample(True,True);p['wte']={'kind':'manual','input':read('wte/carbon-synthetic')};r=wte.replay_document(p)['result'];self.assertIsNone(r['wte']['link']);self.assertIn('WTE_MANUAL_FEED_NOT_CONNECTED_TO_CITY_MASS',r['warnings'])
    def test_missing_chemistry_and_forged_feeds(self):
        p=sample(True);del p['wte']['declarations'][0]['heatingValue'];self.assertEqual(wte.replay_document(p)['status'],'INVALID');p=sample(True);p['wte']['settings']['feeds']=[];self.assertEqual(wte.replay_document(p)['status'],'INVALID')
    def test_identity_and_shape(self):
        for k,v in [('kind','wrong'),('schemaVersion',True),('model',{}),('base',{'kind':'project','document':{}}),('extra',1)]:
            p=sample();p[k]=v
            with self.assertRaises(ValueError):wte.parse_document(p)
    def test_invalid_provenance(self):
        p=sample();p['provenance']['wte']['note']='x'*2001
        with self.assertRaises(ValueError):wte.parse_document(p)
    def test_crc_tamper(self):
        b=bytearray(wte.pack_project(sample()));b[100]^=1
        with self.assertRaises(ValueError):wte.inspect_archive(bytes(b))
    def test_rehashed_false_result(self):
        z=shared.decode_zip(wte.pack_project(sample()));r=shared.read_json(z['results.json']);r['result']['wte']['result']['energy']['grossElectricKwhPerDay']+=1;z['results.json']=shared.json_bytes(r);m=shared.read_json(z['manifest.json']);m['entries'][1].update(bytes=len(z['results.json']),sha256=hashlib.sha256(z['results.json']).hexdigest());z['manifest.json']=shared.json_bytes(m)
        with self.assertRaisesRegex(ValueError,'do not reproduce'):wte.inspect_archive(shared.encode_zip(z))
    def test_scope_and_bounds(self):
        b=wte.pack_project(sample());z=shared.decode_zip(b);m=shared.read_json(z['manifest.json']);m['scope']='bad';z['manifest.json']=shared.json_bytes(m)
        for data in (shared.encode_zip(z),b[:-1],bytes(1024*1024+1)):
            with self.assertRaises(ValueError):wte.inspect_archive(data)
    def test_older_versions(self):
        for file,kind in [('projects/synthetic-medium','project'),('engineering/connected-teaching','engineering'),('operations/operations-teaching','operations'),('transport/transport-teaching','transport'),('material/material-teaching','material'),('water/water-teaching','water'),('mrf/mrf-teaching','mrf'),('ad/v8-manual','ad')]:
            with self.subTest(kind=kind):self.assertEqual(wte.inspect_connected_archive((ROOT/'data'/f'{file}.openenviro').read_bytes())['kind'],kind)
if __name__=='__main__':unittest.main()
