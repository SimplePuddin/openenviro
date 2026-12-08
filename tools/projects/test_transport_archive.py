"""Independent transport boundary, hand-count and local archive acceptance."""
import copy
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import transport_archive as transport
import operations_archive as operations
import project_archive as shared

ROOT=Path(__file__).resolve().parents[2]
MODES=('hcs','scs','transfer')
def document(analytic=False):
    return shared.read_json((ROOT/'data/transport'/('transport-analytic.json' if analytic else 'transport-teaching.json')).read_bytes())
def ready(value=None):
    replay=transport.replay_document(document() if value is None else value)
    if replay['status']!='READY':raise AssertionError(replay)
    return replay['result']
def changed_archive(change,rehash=False):
    parts=shared.decode_zip(transport.pack_project(document()));change(parts)
    if rehash:
        manifest=shared.read_json(parts['manifest.json'])
        for entry in manifest['entries']:
            entry['bytes']=len(parts[entry['name']]);entry['sha256']=hashlib.sha256(parts[entry['name']]).hexdigest()
        parts['manifest.json']=shared.json_bytes(manifest)
    return shared.encode_zip(parts)

class TransportArchiveTests(unittest.TestCase):
    def test_hand_calculated_route_counts(self):
        r=ready(document(True))
        for mode in ('hcs','transfer'):
            v=r['routes'][mode]['result']
            self.assertEqual((v['payload'],v['tripHours'],v['availableHours']),(1,1,8))
            self.assertEqual((v['requiredTrips'],v['tripsPerVehicle'],v['requiredVehicles']),(12,8,2))
        s=r['routes']['scs']['result']
        self.assertEqual((s['volumeLimit'],s['massLimit'],s['requiredBins']),(10,10,12))
        self.assertEqual((s['binsPerTrip'],s['requiredTrips'],s['requiredVehicles'],s['lastTripBins']),(8,2,2,4))
        self.assertAlmostEqual(r['operations']['flows']['landfill'],.44)
        self.assertEqual((r['designYear'],r['representedDays']),(2027,365))

    def test_all_six_bound_sources(self):
        fields=('generated','residual','compostAllocated','directLandfill','landfill','fleetTransferLoad')
        for stream,field in zip(transport.STREAMS,fields):
            d=document(True)
            for route in d['routes'].values():route['input']['dailyWaste']=0;route['load']={'kind':'stream','stream':stream,'share':.5}
            r=ready(d)
            for mode in MODES:self.assertEqual(r['routes'][mode]['effectiveInput']['dailyWaste'],r['operations']['flows'][field]*.5)

    def test_independent_routes_do_not_add_mass(self):
        d=document();base=ready(d)
        for route in d['routes'].values():route['input']['dailyWaste']=0;route['load']={'kind':'stream','stream':'municipal.generated','share':1}
        r=ready(d);self.assertEqual(r['operations'],base['operations']);self.assertEqual(r['flowCatalog'],base['flowCatalog'])
        self.assertIn('INDEPENDENT_ROUTES_NOT_ADDITIVE',r['warnings'])
        self.assertIn('SERVICE_FLOWS_OVERLAP_DESTINATIONS',r['warnings'])
        self.assertEqual(r['operations'],operations.replay_document(d['operations'])['result'])

    def test_missing_source_never_becomes_zero(self):
        for share in (0,1):
            load={'kind':'stream','stream':'municipal.generated','share':share}
            for source in (None,-1,float('nan'),float('inf'),True):
                with self.assertRaises(ValueError):transport.resolve_load(load,99,{'municipal.generated':source})
            with self.assertRaises(ValueError):transport.resolve_load(load,99,{})
            self.assertEqual(transport.resolve_load(load,99,{'municipal.generated':25}),25*share)
        self.assertEqual(transport.resolve_load({'kind':'manual'},0,{}),0)

    def test_load_union_and_share_bounds(self):
        bad=(None,[],{},'manual',{'kind':'manual','share':1},{'kind':'stream','stream':'municipal.generated'},
             {'kind':'stream','stream':'process.grossProduct','share':1})
        for value in bad:
            with self.assertRaises(ValueError):transport.parse_load(value)
        for share in (-.01,1.01,None,True,'1',float('nan'),float('inf')):
            with self.assertRaises(ValueError):transport.parse_load({'kind':'stream','stream':'fleet.transferLoad','share':share})

    def test_inactive_manual_placeholder_is_canonical(self):
        d=document();d['routes']['hcs']['load']={'kind':'stream','stream':'municipal.generated','share':1}
        with self.assertRaises(ValueError):transport.parse_document(d)
        d['routes']['hcs']['input']['dailyWaste']=-0.0
        self.assertEqual(transport.parse_document(d)['routes']['hcs']['input']['dailyWaste'],0)

    def test_every_route_coefficient_is_explicit_and_finite(self):
        for mode in MODES:
            for field in transport.INPUT_FIELDS[mode]:
                d=document();del d['routes'][mode]['input'][field]
                with self.assertRaises(ValueError):transport.parse_document(d)
                for bad in (None,True,'1',float('nan'),float('inf')):
                    d=document();d['routes'][mode]['input'][field]=bad
                    with self.assertRaises(ValueError):transport.parse_document(d)

    def test_exact_wrapper_and_model_identity(self):
        for field,value in (('schemaVersion',True),('schemaVersion',2),('kind','openenviro-operations-project'),('extra',0)):
            d=document();d[field]=value
            with self.assertRaises(ValueError):transport.parse_document(d)
        for key in ('model','routes','provenance'):
            d=document();d[key]['extra']=0
            with self.assertRaises(ValueError):transport.parse_document(d)
        d=document();d['model']['fingerprint']='sha256:bad'
        with self.assertRaises(ValueError):transport.parse_document(d)

    def test_utf16_notes_and_unverified_status(self):
        d=document()
        for value in ('x'*2001,'😀'*1001,'bad\x00','bad\ud800'):
            d['provenance']['hcs']['note']=value
            with self.assertRaises(ValueError):transport.parse_document(d)
        for value in ('İstanbul 東京 😀','😀'*1000,'line\nnext\tline'):
            d['provenance']['hcs']['note']=value;self.assertEqual(transport.parse_document(d)['provenance']['hcs']['note'],value)
        d['provenance']['hcs']['status']='VERIFIED'
        with self.assertRaises(ValueError):transport.parse_document(d)

    def test_parse_and_replay_are_fresh(self):
        d=document();before=copy.deepcopy(d);parsed=transport.parse_document(d)
        parsed['routes']['hcs']['input']['dailyWaste']=999;parsed['operations']['fleet']['zones'][0]['name']='Changed'
        r=ready(d);r['routes']['hcs']['result']['requiredVehicles']=999;r['flowCatalog'][0]['value']=999
        self.assertNotEqual(ready(d)['routes']['hcs']['result']['requiredVehicles'],999);self.assertEqual(d,before)

    def test_flow_catalog_matches_typed_source_fields(self):
        r=ready(document(True));self.assertEqual(len(r['flowCatalog']),18)
        for f,(identity,scope,role,field) in zip(r['flowCatalog'],transport.FLOW_FIELDS):
            self.assertEqual(f,{'id':identity,'scope':scope,'role':role,'unit':'t/day','value':r['operations']['flows'][field],
                'availability':'NOT_CALCULATED' if r['operations']['flows'][field] is None else 'CALCULATED','sourceField':field})
        self.assertEqual(len([f for f in r['flowCatalog'] if f['scope']=='service' and f['role']=='overlay']),3)

    def test_null_process_output_differs_from_calculated_zero(self):
        d=document();d['operations']['compost']['recipe']={'mode':'cn','targetCN':1};r=ready(d)
        for f in r['flowCatalog']:
            if f['scope']=='compostProcess':self.assertIsNone(f['value']);self.assertEqual(f['availability'],'NOT_CALCULATED')
        d=document();d['operations']['engineering']['project']['parameters']['basePopulation']['value']=0
        for f in ready(d)['flowCatalog']:
            if f['scope']=='municipal':self.assertEqual(f['value'],0);self.assertEqual(f['availability'],'CALCULATED')

    def test_missing_city_propagates_without_output(self):
        d=document();d['operations']['engineering']['project']['parameters']['basePopulation']={'value':None,'source':'missing','sourceId':None}
        self.assertEqual(transport.replay_document(d),{'status':'MISSING_INPUT','issues':[{'section':'project','code':'MISSING_INPUT'}],'result':None})

    def test_invalid_controls_identify_the_actual_stage(self):
        for mode in MODES:
            d=document();d['routes'][mode]['input']['utilization']=0
            self.assertEqual(transport.replay_document(d),{'status':'INVALID','issues':[{'section':mode,'code':'CALCULATION'}],'result':None})
        d=document();d['operations']['compost']['process']['bulkDensity']=0
        self.assertEqual(transport.replay_document(d),{'status':'INVALID','issues':[{'section':'compost','code':'CALCULATION'}],'result':None})

    def test_valid_infeasibility_preserves_ready_and_null_vehicles(self):
        for mode in MODES:
            d=document();d['routes'][mode]['input']['shiftHours']=.001;r=ready(d)
            self.assertFalse(r['routes'][mode]['result']['feasible']);self.assertIsNone(r['routes'][mode]['result']['requiredVehicles'])
            self.assertIn('INDEPENDENT_'+mode.upper()+'_INFEASIBLE',r['warnings'])

    def test_overflow_has_no_nonfinite_output(self):
        for mode in MODES:
            d=document();d['routes'][mode]['input']['dailyWaste']=sys.float_info.max
            self.assertEqual(transport.replay_document(d),{'status':'INVALID','issues':[{'section':mode,'code':'CALCULATION'}],'result':None})

    def test_both_scs_capacity_limits_are_safe(self):
        for field in ('vehicleVolume','maxPayload'):
            d=document();d['routes']['scs']['input'][field]=1e16
            self.assertEqual(transport.replay_document(d),{'status':'INVALID','issues':[{'section':'scs','code':'CALCULATION'}],'result':None})

    def test_roundtrip_keeps_reproduced_status(self):
        d=document();packed=transport.pack_project(d);checked=transport.inspect_archive(packed)
        self.assertEqual(checked['document'],d);self.assertEqual(checked['replay'],transport.replay_document(d))
        self.assertEqual((checked['integrity'],checked['resultStatus']),('CHECKED','REPRODUCED'))
        self.assertEqual(shared.read_json(shared.decode_zip(packed)['manifest.json'])['version'],4)

    def test_changed_bytes_fail_hash(self):
        def mutate(parts):
            replay=shared.read_json(parts['results.json']);replay['result']['routes']['hcs']['effectiveInput']['dailyWaste']+=1
            parts['results.json']=shared.json_bytes(replay)
        with self.assertRaisesRegex(ValueError,'SHA-256'):transport.inspect_archive(changed_archive(mutate))

    def test_rehashed_results_and_units_fail_replay(self):
        for field,value in (('value',999),('unit','kg/day'),('availability','NOT_CALCULATED')):
            def mutate(parts):
                replay=shared.read_json(parts['results.json']);replay['result']['flowCatalog'][0][field]=value;parts['results.json']=shared.json_bytes(replay)
            with self.assertRaisesRegex(ValueError,'reproduce'):transport.inspect_archive(changed_archive(mutate,True))

    def test_rehashed_unknown_model_fails(self):
        def mutate(parts):
            d=shared.read_json(parts['project.json']);d['model']['fingerprint']='sha256:bad';parts['project.json']=shared.json_bytes(d)
        with self.assertRaisesRegex(ValueError,'identity'):transport.inspect_archive(changed_archive(mutate,True))

    def test_manifest_policy_and_types_are_pinned(self):
        for field,value in (('version',True),('version',3),('scope','connected-city-operations-v1'),('extra',1),('compression','DEFLATE')):
            def mutate(parts):
                manifest=shared.read_json(parts['manifest.json']);manifest[field]=value;parts['manifest.json']=shared.json_bytes(manifest)
            with self.assertRaises(ValueError):transport.inspect_archive(changed_archive(mutate))
        def mutate(parts):
            manifest=shared.read_json(parts['manifest.json']);manifest['resultPolicy']['relativeTolerance']=1;parts['manifest.json']=shared.json_bytes(manifest)
        with self.assertRaises(ValueError):transport.inspect_archive(changed_archive(mutate))

    def test_bounded_codec_rejects_corruption_and_oversize(self):
        packed=transport.pack_project(document());bad=bytearray(packed);bad[100]^=255
        for value in (bytes(bad),packed[:-1],bytes(shared.MAX_BYTES+1)):
            with self.assertRaises(ValueError):transport.inspect_archive(value)

    def test_maximum_archive_keeps_every_row(self):
        code="import {transportVectors} from './tools/projects/transport_vectors.mjs';console.log(JSON.stringify(transportVectors().find(v=>v.id==='maximum').document));"
        process=subprocess.run(['node','--input-type=module','-e',code],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True)
        d=shared.read_json(process.stdout);packed=transport.pack_project(d);parts=shared.decode_zip(packed);r=transport.inspect_archive(packed)['replay']['result']
        self.assertLess(len(packed),shared.MAX_BYTES)
        for data in parts.values():self.assertLess(len(data),shared.MAX_PART)
        for key in ('waste','landfill','phases','stress'):self.assertEqual(len(r['operations']['engineering']['tables'][key]['rows']),200)
        self.assertEqual(len(r['operations']['engineering']['tables']['gas']['rows']),400)
        self.assertEqual(len(r['operations']['fleet']['rows']),30);self.assertEqual(len(r['operations']['compost']['feed']),12)

    def test_committed_examples_reproduce(self):
        for name in ('transport-teaching','transport-analytic'):
            checked=transport.inspect_archive((ROOT/'data/transport'/(name+'.openenviro')).read_bytes())
            self.assertEqual(checked['document'],shared.read_json((ROOT/'data/transport'/(name+'.json')).read_bytes()))

    def test_cli_is_bounded_and_never_overwrites(self):
        source=ROOT/'data/transport/transport-analytic.json'
        with tempfile.TemporaryDirectory(prefix='transport cli ') as folder:
            path=Path(folder)/'project.openenviro';command=[sys.executable,'-B',str(ROOT/'tools/projects/transport_archive.py')]
            first=subprocess.run(command+['pack',str(source),'--out',str(path)],capture_output=True)
            self.assertEqual(first.returncode,0,first.stderr);before=path.read_bytes()
            second=subprocess.run(command+['pack',str(source),'--out',str(path)],capture_output=True)
            self.assertEqual(second.returncode,2);self.assertEqual(path.read_bytes(),before)
            check=subprocess.run(command+['validate',str(path)],capture_output=True)
            self.assertEqual(check.returncode,0);self.assertEqual(json.loads(check.stdout)['calculationStatus'],'READY')
            bad=Path(folder)/'oversize.openenviro';bad.write_bytes(bytes(shared.MAX_BYTES+1))
            self.assertEqual(subprocess.run(command+['validate',str(bad)],capture_output=True).returncode,2)

if __name__=='__main__':unittest.main()
