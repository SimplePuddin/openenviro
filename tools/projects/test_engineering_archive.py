import copy
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import engineering_archive as e
import project_archive as s

ROOT=Path(__file__).resolve().parents[2]
EXAMPLE=ROOT/'data/engineering/connected-analytic.json'
def example():return s.read_json(EXAMPLE.read_bytes())
def changed(part,change):
    parts=s.decode_zip(e.pack_project(example()));value=s.read_json(parts[part]);change(value);parts[part]=s.json_bytes(value)
    manifest=s.read_json(parts['manifest.json']);entry=next(v for v in manifest['entries'] if v['name']==part);entry.update(bytes=len(parts[part]),sha256=hashlib.sha256(parts[part]).hexdigest());parts['manifest.json']=s.json_bytes(manifest)
    return s.encode_zip(parts)

class EngineeringArchiveTests(unittest.TestCase):
    def test_independent_two_year_mass_and_rectangular_volume(self):
        r=e.replay_document(example());self.assertEqual(r['status'],'READY');x=r['result']['summary'];self.assertAlmostEqual(x['landfill']['totalLandfillMass'],321.2);self.assertAlmostEqual(x['landfill']['occupiedVolume'],481.8);self.assertAlmostEqual(x['landfill']['targetAirspace'],578.16);self.assertAlmostEqual(r['result']['geometry']['grossVolume'],80000);self.assertAlmostEqual(x['gas']['totalAcceptedMass'],321.2)
    def test_deterministic_roundtrip_and_no_mutation(self):
        d=example();before=copy.deepcopy(d);a=e.pack_project(d);self.assertEqual(a,e.pack_project(d));self.assertEqual(d,before);self.assertEqual(e.inspect_archive(a)['document'],d)
    def test_shipped_typescript_archives_reproduce(self):
        for name in ('connected-teaching','connected-analytic'):
            with self.subTest(name=name):self.assertEqual(e.inspect_archive((ROOT/f'data/engineering/{name}.openenviro').read_bytes())['replay']['status'],'READY')
    def test_shared_v1_and_engineering_v2_remain_distinct(self):
        with self.assertRaises(s.ArchiveError):e.inspect_archive(s.pack_project(example()['project']))
        with self.assertRaises(s.ArchiveError):s.inspect_archive(e.pack_project(example()))
    def test_missing_value_has_no_fallback(self):
        d=example();d['project']['parameters']['basePopulation']={'value':None,'source':'missing','sourceId':None}
        self.assertEqual(e.inspect_archive(e.pack_project(d))['replay'],{'status':'MISSING_INPUT','issues':[{'section':'project','code':'MISSING_INPUT'}],'result':None})
    def test_invalid_geometry_blocks_all_downstream_outputs(self):
        d=example();d['landfill']['geometry']['baseWidth']=0
        self.assertEqual(e.replay_document(d),{'status':'INVALID','issues':[{'section':'landfill','code':'CALCULATION'}],'result':None})
    def test_engineering_physics_invalid_keeps_null(self):
        d=example();d['gas']['energy']['electricalEfficiency']=0
        self.assertEqual(e.replay_document(d),{'status':'INVALID','issues':[{'section':'gas','code':'CALCULATION'}],'result':None})
    def test_flare_only_conservation_uses_both_destruction_devices(self):
        d=example();d['gas']['energy']['installedCapacityKW']=0;t=e.replay_document(d)['result']['tables']['gas']
        for values in t['rows']:
            row=dict(zip(t['columns'],values));self.assertAlmostEqual(row['methaneVolume'],row['destroyedMethane']+row['oxidizedMethane']+row['emittedMethane']);self.assertEqual(row['netElectricityMWh'],0)
    def test_crc_and_oversize_rejected(self):
        raw=bytearray(e.pack_project(example()));raw[70]^=1
        for data in (bytes(raw),b'0'*(s.MAX_BYTES+1)):
            with self.subTest(size=len(data)),self.assertRaises(s.ArchiveError):e.inspect_archive(data)
    def test_rehashed_false_gas_values_rejected(self):
        def mutate(v):v['result']['tables']['gas']['rows'][1][2]+=10
        with self.assertRaises(s.ArchiveError):e.inspect_archive(changed('results.json',mutate))
    def test_rehashed_input_change_rejected(self):
        with self.assertRaises(s.ArchiveError):e.inspect_archive(changed('project.json',lambda v:v['landfill'].update(compactedDensity=1.6)))
    def test_exact_fields_booleans_and_unknown_identity_rejected(self):
        for mutate in (lambda d:d.update(extra=1),lambda d:d.update(schemaVersion=True),lambda d:d['landfill'].update(compactedDensity=True),lambda d:d['model'].update(fingerprint='sha256:'+'0'*64)):
            d=example();mutate(d)
            with self.assertRaises(s.ArchiveError):e.parse_document(d)
    def test_actual_ui_representability_constraints(self):
        for mutate in (lambda d:d['landfill'].update(sizingMode='automatic'),lambda d:d['gas'].update(potentialMode='buswell'),lambda d:d['gas']['management'].update(energyDestructionFraction=.01)):
            d=example();mutate(d)
            with self.assertRaises(s.ArchiveError):e.parse_document(d)
    def test_material_name_unicode_and_ecmascript_trim(self):
        d=example();d['gas']['materials'][0]['name']='\ufeffİstanbul 🌱\ufeff';self.assertEqual(e.replay_document(d)['status'],'READY')
        d['gas']['materials'][1]['name']='İstanbul 🌱';self.assertEqual(e.replay_document(d)['status'],'INVALID')
        for name in ('\x85','A\x85B','\ufeff','a'*161,'\ud800'):
            d=example();d['gas']['materials'][0]['name']=name
            with self.subTest(name=repr(name)),self.assertRaises(s.ArchiveError):e.parse_document(d)
    def test_declared_source_is_retained_without_certification(self):
        d=example();d['provenance']['gas']={'status':'HISTORICAL_REFERENCE','note':'Unverified user declaration'};r=e.inspect_archive(e.pack_project(d));self.assertEqual(r['document']['provenance'],d['provenance']);self.assertEqual(set(r),{'document','replay','integrity','resultStatus'})
    def test_cli_pack_inspect_replay_and_no_overwrite(self):
        script=ROOT/'tools/projects/engineering_archive.py'
        with tempfile.TemporaryDirectory(prefix='engineering CLI ') as folder:
            dest=Path(folder)/'new project.openenviro'
            run=lambda *args:subprocess.run([sys.executable,'-B',str(script),*map(str,args)],capture_output=True)
            self.assertEqual(run('pack',EXAMPLE,'--out',dest).returncode,0);original=dest.read_bytes()
            r=run('inspect',dest);self.assertEqual(r.returncode,0);self.assertEqual(json.loads(r.stdout)['calculationStatus'],'READY')
            r=run('replay',dest);self.assertEqual(r.returncode,0);self.assertEqual(json.loads(r.stdout)['status'],'READY')
            self.assertEqual(run('pack',EXAMPLE,'--out',dest).returncode,2);self.assertEqual(dest.read_bytes(),original)
    def test_cli_corruption_creates_no_output(self):
        with tempfile.TemporaryDirectory() as folder:
            source=Path(folder)/'bad.openenviro';dest=Path(folder)/'out.json';source.write_bytes(b'bad')
            r=subprocess.run([sys.executable,'-B',str(ROOT/'tools/projects/engineering_archive.py'),'replay',str(source),'--out',str(dest)],capture_output=True)
            self.assertEqual(r.returncode,2);self.assertFalse(dest.exists());self.assertEqual(json.loads(r.stderr)['status'],'ERROR')

if __name__=='__main__':unittest.main()
