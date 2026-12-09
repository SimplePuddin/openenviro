"""Independent hand calculations, strict material contracts and V5 archive checks."""
import copy
import hashlib
import json
from pathlib import Path
import random
import subprocess
import sys
import tempfile
import unittest
import material_archive as material
import material_models as models
import transport_archive as transport
import project_archive as shared

ROOT=Path(__file__).resolve().parents[2]
STAGES=('physical','elemental','biodegradability')
def document(analytic=False):return shared.read_json((ROOT/'data/material'/('material-analytic.json' if analytic else 'material-teaching.json')).read_bytes())
def ready(d=None):
    r=material.replay_document(document() if d is None else d)
    if r['status']!='READY':raise AssertionError(r)
    return r['result']
def settings(d):return {key:d[key] for key in STAGES}
def changed_archive(change,rehash=False):
    parts=shared.decode_zip(material.pack_project(document()));change(parts)
    if rehash:
        m=shared.read_json(parts['manifest.json'])
        for entry in m['entries']:entry['bytes']=len(parts[entry['name']]);entry['sha256']=hashlib.sha256(parts[entry['name']]).hexdigest()
        parts['manifest.json']=shared.json_bytes(m)
    return shared.encode_zip(parts)

class MaterialArchiveTests(unittest.TestCase):
    def test_independent_hundred_tonne_benchmark(self):
        r=ready(document(True));p=r['physical'];e=r['elemental'];b=r['biodegradability']
        self.assertEqual((p['totalWaste'],p['totalWater'],p['totalDry']),(100,32,68))
        self.assertEqual([(x['wetMass'],x['waterMass'],x['dryMass']) for x in p['components']],[(60,12,48),(40,20,20)])
        for key,value in {'C':28.2,'H':4.08,'O':24.4,'N':1.08,'S':.34,'P':.34}.items():self.assertAlmostEqual(e['elementMasses'][key],value)
        self.assertAlmostEqual(e['totalElementMass'],58.44);self.assertAlmostEqual(e['uncharacterizedDryMass'],9.56)
        self.assertEqual((b['biodegradableDryMass'],b['remainingDryMass']),(39,29))
        self.assertAlmostEqual(e['carbonNitrogenRatio'],28.2/1.08)
        self.assertEqual((r['designYear'],r['representedDays']),(2027,365))

    def test_moles_and_all_six_reference_normalizations(self):
        d=document(True);mass={'C':28.2,'H':4.08,'O':24.4,'N':1.08,'S':.34,'P':.34}
        atomic={'C':12.011,'H':1.008,'O':15.999,'N':14.007,'S':32.06,'P':30.974}
        for reference in models.ELEMENTS:
            d['elemental']['reference']=reference;r=ready(d)['elemental'];self.assertAlmostEqual(r['moleRatios'][reference],1)
            for e in models.ELEMENTS:
                expected=mass[e]*1000/atomic[e];self.assertAlmostEqual(r['kmol'][e],expected)
                self.assertAlmostEqual(r['moleRatios'][e],expected/(mass[reference]*1000/atomic[reference]))

    def test_all_six_explicit_sources(self):
        expected={'municipal.generated':100,'municipal.residual':80,'municipal.compostAllocated':40,'municipal.directLandfill':40,'municipal.landfill':44,'fleet.transferLoad':75}
        for stream,mass in expected.items():
            d=document(True);d['physical']['load']={'kind':'stream','stream':stream,'share':.25};r=ready(d)
            self.assertAlmostEqual(r['source']['availableWetMass'],mass);self.assertAlmostEqual(r['physical']['totalWaste'],mass*.25)
            self.assertAlmostEqual(r['physical']['totalDry'],mass*.25*.68)
            self.assertEqual({x['source'] for x in r['streams']},{stream})

    def test_no_inferred_gas_compost_or_transport_coupling(self):
        d=document();before=ready(d)['transport']
        for r in d['physical']['components']:r['moistureFraction']=0
        for r in d['elemental']['components']:r['fractions']=dict.fromkeys(models.ELEMENTS,0)
        for r in d['biodegradability']['components']:r['biodegradableFraction']=1
        r=ready(d);self.assertEqual(r['transport'],before);self.assertEqual(r['transport'],transport.replay_document(d['transport'])['result'])
        self.assertIn('CHARACTERIZATION_NOT_APPLIED_TO_GAS_OR_COMPOST',r['warnings'])
        self.assertIn('BIODEGRADABILITY_IS_NOT_KINETICS_OR_METHANE_YIELD',r['warnings'])

    def test_unknown_mass_is_separate_from_biodegradable_allocation(self):
        d=document(True)
        for r in d['elemental']['components']:r['fractions']=dict.fromkeys(models.ELEMENTS,0)
        r=ready(d);self.assertEqual(r['elemental']['uncharacterizedDryMass'],68);self.assertEqual(r['elemental']['totalElementMass'],0)
        self.assertEqual(r['biodegradability']['biodegradableDryMass'],39);self.assertIsNone(r['elemental']['moleRatios']);self.assertIsNone(r['elemental']['carbonNitrogenRatio'])
        self.assertIn('ELEMENTAL_AND_BIODEGRADABLE_ARE_PARALLEL_DRY_MASS_VIEWS',r['warnings'])

    def test_zero_and_water_only_have_null_dry_ratios(self):
        for zero in (True,False):
            d=document()
            if zero:d['physical']['load']['share']=0
            else:
                for row in d['physical']['components']:row['moistureFraction']=1
            r=ready(d);self.assertEqual(r['physical']['totalDry'],0);self.assertIsNone(r['biodegradability']['biodegradableFraction']);self.assertIsNone(r['elemental']['moleRatios']);self.assertIsNone(r['elemental']['carbonNitrogenRatio'])

    def test_missing_source_is_not_zero_even_at_zero_share(self):
        for share in (0,1):
            d=settings(document());d['physical']['load']['share']=share
            for source in (None,-1,True,float('nan'),float('inf')):
                r=material.replay_characterization(d,{'municipal.generated':source})
                self.assertEqual(r,{'status':'INVALID','issues':[{'section':'physical','code':'CALCULATION'}],'result':None})
            self.assertEqual(material.replay_characterization(d,{})['status'],'INVALID')
            self.assertEqual(material.replay_characterization(d,{'municipal.generated':0})['status'],'READY')

    def test_strict_stream_only_load_and_shares(self):
        for value in ({'kind':'manual'},{'kind':'stream','stream':'process.grossProduct','share':1},{'kind':'stream','stream':'municipal.generated'}):
            with self.assertRaises(ValueError):material.parse_load(value)
        for share in (-.1,1.1,None,True,'1',float('nan'),float('inf')):
            with self.assertRaises(ValueError):material.parse_load({'kind':'stream','stream':'municipal.generated','share':share})

    def test_exact_ordered_names_no_implicit_chemistry(self):
        for stage in ('elemental','biodegradability'):
            for change in ('reverse','missing','rename'):
                d=document();rows=d[stage]['components']
                if change=='reverse':rows.reverse()
                elif change=='missing':rows.pop()
                else:rows[0]['name']+=' '
                with self.assertRaises(ValueError):material.parse_document(d)

    def test_arrays_are_bounded_at_thirty(self):
        for stage in STAGES:
            for count in (0,31):
                d=document();d[stage]['components']=[d[stage]['components'][0]]*count
                with self.assertRaises(ValueError):material.parse_document(d)
            d=document();d[stage]['components']=tuple(d[stage]['components'])
            with self.assertRaises(ValueError):material.parse_document(d)

    def test_coefficients_are_complete_finite_numbers(self):
        for value in (None,True,'1',float('nan'),float('inf')):
            for stage in STAGES:
                d=document();d['physical']['load']['share']=0
                if stage=='physical':d[stage]['components'][0]['fraction']=value
                elif stage=='elemental':d[stage]['components'][0]['fractions']['P']=value
                else:d[stage]['components'][0]['biodegradableFraction']=value
                with self.assertRaises(ValueError):material.parse_document(d)
        for element in models.ELEMENTS:
            d=document();del d['elemental']['components'][0]['fractions'][element]
            with self.assertRaises(ValueError):material.parse_document(d)
        d=document();d['elemental']['components'][0]['fractions']['Ca']=.1
        with self.assertRaises(ValueError):material.parse_document(d)

    def test_strict_wrapper_identity_and_declarations(self):
        for field,value in (('schemaVersion',True),('schemaVersion',2),('kind','openenviro-transport-project'),('extra',1)):
            d=document();d[field]=value
            with self.assertRaises(ValueError):material.parse_document(d)
        d=document();d['model']['fingerprint']='sha256:bad'
        with self.assertRaises(ValueError):material.parse_document(d)
        d=document();d['provenance']['physical']['status']='VERIFIED'
        with self.assertRaises(ValueError):material.parse_document(d)
        d=document();d['elemental']['reference']='Ca'
        with self.assertRaises(ValueError):material.parse_document(d)

    def test_utf16_names_notes_and_literal_prototype_names(self):
        for value in ('','\ufeff','a\u0085b','x'*161,'😀'*81,'bad\ud800'):
            d=document()
            for stage in STAGES:d[stage]['components'][0]['name']=value
            with self.assertRaises(ValueError):material.parse_document(d)
        for value in ('x'*2001,'😀'*1001,'bad\x00'):
            d=document();d['provenance']['physical']['note']=value
            with self.assertRaises(ValueError):material.parse_document(d)
        for value in ('__proto__','constructor','toString','東京 İstanbul 🌱'):
            d=document()
            for stage in STAGES:d[stage]['components'][0]['name']=value
            self.assertEqual(ready(d)['streams'][0]['name'],value)

    def test_parse_and_replay_are_fresh_copies(self):
        d=document();before=copy.deepcopy(d);p=material.parse_document(d);p['elemental']['components'][0]['fractions']['C']=999
        r=ready(d);r['streams'][0]['elementMasses']['C']=999;r['transport']['operations']['flows']['generated']=999
        self.assertNotEqual(ready(d)['streams'][0]['elementMasses']['C'],999);self.assertEqual(d,before)

    def test_missing_nested_city_propagates(self):
        d=document();d['transport']['operations']['engineering']['project']['parameters']['basePopulation']={'value':None,'source':'missing','sourceId':None}
        self.assertEqual(material.replay_document(d),{'status':'MISSING_INPUT','issues':[{'section':'project','code':'MISSING_INPUT'}],'result':None})

    def test_invalid_stages_clear_result_even_at_zero_load(self):
        for stage in STAGES:
            for zero in (False,True):
                d=document()
                if zero:d['physical']['load']['share']=0
                if stage=='physical':d[stage]['components'][0]['moistureFraction']=1.1
                elif stage=='elemental':d[stage]['components'][0]['fractions']['C']=1.1
                else:d[stage]['components'][0]['biodegradableFraction']=1.1
                self.assertEqual(material.replay_document(d),{'status':'INVALID','issues':[{'section':stage,'code':'CALCULATION'}],'result':None})

    def test_unsafe_ratios_fail_without_nonfinite_output(self):
        for element in ('N','P'):
            d=document()
            for row in d['elemental']['components']:row['fractions'][element]=5e-324
            self.assertEqual(material.replay_document(d),{'status':'INVALID','issues':[{'section':'elemental','code':'CALCULATION'}],'result':None})

    def test_selected_stream_rows_have_three_parallel_conservation_views(self):
        r=ready(document(True));self.assertEqual(len(r['streams']),2)
        for row in r['streams']:
            self.assertEqual((row['source'],row['scope'],row['unit']),('municipal.generated','selected-material','t/day'))
            self.assertAlmostEqual(row['wetMass'],row['waterMass']+row['dryMass'])
            self.assertAlmostEqual(row['dryMass'],sum(row['elementMasses'].values())+row['uncharacterizedDryMass'])
            self.assertAlmostEqual(row['dryMass'],row['biodegradableDryMass']+row['remainingDryMass'])

    def test_private_models_conserve_independent_deterministic_samples(self):
        rng=random.Random(202610)
        for _ in range(30):
            weights=[rng.random()+.1 for _ in range(4)];total=sum(weights);components=[{'name':'row'+str(i),'fraction':w/total,'moistureFraction':rng.random()} for i,w in enumerate(weights)]
            p=models.characterize_waste(rng.random()*1000,components)
            chemistry=[{'name':r['name'],'dryMass':r['dryMass'],'fractions':{'C':.4,'H':.06,'O':.3,'N':.02,'S':.01,'P':.01}} for r in p['components']]
            e=models.analyze_elemental(chemistry,'C');b=models.analyze_biodegradability([{'name':r['name'],'dryMass':r['dryMass'],'biodegradableFraction':rng.random()} for r in p['components']])
            self.assertAlmostEqual(p['totalWaste'],p['totalWater']+p['totalDry']);self.assertAlmostEqual(e['totalDryMass'],e['totalElementMass']+e['uncharacterizedDryMass']);self.assertAlmostEqual(b['totalDryMass'],b['biodegradableDryMass']+b['remainingDryMass'])

    def test_contract_atomic_masses_and_elements_match_private_counterpart(self):
        self.assertEqual(material.CONTRACT['elements'],list(models.ELEMENTS));self.assertEqual(material.CONTRACT['atomicMasses'],models.ATOMIC_MASSES)

    def test_roundtrip_reproduces_every_result(self):
        d=document();data=material.pack_project(d);checked=material.inspect_archive(data)
        self.assertEqual(checked['document'],d);self.assertEqual(checked['replay'],material.replay_document(d));self.assertEqual((checked['integrity'],checked['resultStatus']),('CHECKED','REPRODUCED'))
        self.assertEqual(shared.read_json(shared.decode_zip(data)['manifest.json'])['version'],5)

    def test_changed_bytes_fail_hash(self):
        def change(parts):
            r=shared.read_json(parts['results.json']);r['result']['streams'][0]['dryMass']+=1;parts['results.json']=shared.json_bytes(r)
        with self.assertRaisesRegex(ValueError,'SHA-256'):material.inspect_archive(changed_archive(change))

    def test_rehashed_false_masses_source_units_and_nulls_fail(self):
        for field,value in (('uncharacterizedDryMass',999),('biodegradableDryMass',999),('unit','kg/day'),('source','municipal.landfill')):
            def change(parts):
                r=shared.read_json(parts['results.json']);r['result']['streams'][0][field]=value;parts['results.json']=shared.json_bytes(r)
            with self.assertRaisesRegex(ValueError,'reproduce'):material.inspect_archive(changed_archive(change,True))
        def change(parts):
            r=shared.read_json(parts['results.json']);r['result']['elemental']['moleRatios']=None;parts['results.json']=shared.json_bytes(r)
        with self.assertRaisesRegex(ValueError,'reproduce'):material.inspect_archive(changed_archive(change,True))

    def test_rehashed_unknown_model_fails(self):
        def change(parts):
            d=shared.read_json(parts['project.json']);d['model']['fingerprint']='sha256:bad';parts['project.json']=shared.json_bytes(d)
        with self.assertRaisesRegex(ValueError,'identity'):material.inspect_archive(changed_archive(change,True))

    def test_manifest_policy_types_and_codec_bounds_stay_pinned(self):
        for key,value in (('version',True),('version',4),('scope','connected-city-transport-v1'),('compression','DEFLATE'),('extra',0)):
            def change(parts):
                m=shared.read_json(parts['manifest.json']);m[key]=value;parts['manifest.json']=shared.json_bytes(m)
            with self.assertRaises(ValueError):material.inspect_archive(changed_archive(change))
        data=material.pack_project(document());bad=bytearray(data);bad[100]^=255
        for data in (bytes(bad),data[:-1],bytes(shared.MAX_BYTES+1)):
            with self.assertRaises(ValueError):material.inspect_archive(data)

    def test_maximum_archive_retains_all_nested_and_material_rows(self):
        code="import {materialVectors} from './tools/projects/material_vectors.mjs';console.log(JSON.stringify(materialVectors().find(v=>v.id==='maximum').document));"
        p=subprocess.run(['node','--input-type=module','-e',code],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True)
        d=shared.read_json(p.stdout);data=material.pack_project(d);parts=shared.decode_zip(data);r=material.inspect_archive(data)['replay']['result'];self.assertLess(len(data),shared.MAX_BYTES)
        for part in parts.values():self.assertLess(len(part),shared.MAX_PART)
        for key in ('waste','landfill','phases','stress'):self.assertEqual(len(r['transport']['operations']['engineering']['tables'][key]['rows']),200)
        self.assertEqual(len(r['transport']['operations']['engineering']['tables']['gas']['rows']),400);self.assertEqual(len(r['transport']['operations']['fleet']['rows']),30);self.assertEqual(len(r['transport']['operations']['compost']['feed']),12)
        for stage in STAGES:self.assertEqual(len(r[stage]['components']),30)
        self.assertEqual(len(r['streams']),30)

    def test_committed_examples_reproduce(self):
        for name in ('material-teaching','material-analytic'):
            checked=material.inspect_archive((ROOT/'data/material'/(name+'.openenviro')).read_bytes());self.assertEqual(checked['document'],shared.read_json((ROOT/'data/material'/(name+'.json')).read_bytes()))

    def test_cli_never_overwrites_and_reads_bounded_inputs(self):
        command=[sys.executable,'-B',str(ROOT/'tools/projects/material_archive.py')]
        with tempfile.TemporaryDirectory(prefix='material cli ') as folder:
            path=Path(folder)/'project.openenviro';args=command+['pack',str(ROOT/'data/material/material-analytic.json'),'--out',str(path)]
            first=subprocess.run(args,capture_output=True);self.assertEqual(first.returncode,0,first.stderr);before=path.read_bytes();self.assertEqual(subprocess.run(args,capture_output=True).returncode,2);self.assertEqual(path.read_bytes(),before)
            check=subprocess.run(command+['validate',str(path)],capture_output=True);self.assertEqual(check.returncode,0);self.assertEqual(json.loads(check.stdout)['calculationStatus'],'READY')
            path=Path(folder)/'large.openenviro';path.write_bytes(bytes(shared.MAX_BYTES+1));self.assertEqual(subprocess.run(command+['validate',str(path)],capture_output=True).returncode,2)

if __name__=='__main__':unittest.main()
