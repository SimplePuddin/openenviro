import copy
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import operations_archive as o
import engineering_archive as e
import project_archive as s

ROOT=Path(__file__).resolve().parents[2]
EXAMPLE=ROOT/'data/operations/operations-analytic.json'
def example():return s.read_json(EXAMPLE.read_bytes())
def changed(part,change):
    parts=s.decode_zip(o.pack_project(example()));value=s.read_json(parts[part]);change(value);parts[part]=s.json_bytes(value)
    manifest=s.read_json(parts['manifest.json']);entry=next(v for v in manifest['entries'] if v['name']==part);entry.update(bytes=len(parts[part]),sha256=hashlib.sha256(parts[part]).hexdigest());parts['manifest.json']=s.json_bytes(manifest)
    return s.encode_zip(parts)

class OperationsArchiveTests(unittest.TestCase):
    def test_independent_one_tonne_municipal_and_service_mass(self):
        r=o.replay_document(example());self.assertEqual(r['status'],'READY');f=r['result']['flows']
        for key,value in {'generated':1,'recycled':.2,'compostAllocated':.4,'compostReject':.04,'compostRetained':.36,'landfill':.44,'fleetServiceLoad':1,'fleetDirectDelivery':.25,'fleetTransferLoad':.75,'municipalMassBalanceError':0,'fleetMassBalanceError':0}.items():self.assertAlmostEqual(f[key],value)
        self.assertEqual(set(f),set(o.CONTRACT['flowUnits']));self.assertEqual(r['result']['engineering'],e.replay_document(example()['engineering'])['result'])
    def test_independent_fuel_cost_and_direct_co2_arithmetic(self):
        d=example();r=o.replay_document(d)['result'];days=d['economics']['operatingDays']
        for side in ('hcs','scs'):
            fuel=0;cost=0
            for name in ('collection','transfer'):
                leg=r['fleet'][side][name];v=d['economics'][side if name=='collection' else 'transfer']
                daily=leg['routeKm']*v['fuelLitresPer100Km']/100+leg['trips']*v['extraFuelLitresPerTrip'];fuel+=daily
                cost+=daily*d['economics']['fuelPricePerLitre']*days+leg['vehicles']*v['crewCostPerVehicleDay']*days+leg['routeKm']*v['maintenanceCostPerKm']*days+leg['vehicles']*v['purchaseCostPerVehicle']/v['usefulLifeYears']
            self.assertAlmostEqual(r['economics'][side]['dailyFuel'],fuel);self.assertAlmostEqual(r['economics'][side]['annualCost'],cost);self.assertAlmostEqual(r['economics'][side]['annualCO2Kg'],fuel*days*d['economics']['co2KgPerLitre'])
    def test_deterministic_roundtrip_and_no_mutation(self):
        d=example();before=copy.deepcopy(d);a=o.pack_project(d);self.assertEqual(a,o.pack_project(d));self.assertEqual(d,before);self.assertEqual(o.inspect_archive(a)['document'],d)
    def test_shipped_typescript_archive_bytes_reproduce(self):
        for name in ('operations-teaching','operations-analytic'):
            with self.subTest(name=name):self.assertEqual(o.inspect_archive((ROOT/f'data/operations/{name}.openenviro').read_bytes())['replay']['status'],'READY')
    def test_three_versions_remain_explicit_and_separate(self):
        d=example();legacy=s.pack_project(d['engineering']['project']);engineering=e.pack_project(d['engineering']);operations=o.pack_project(d)
        for data in (legacy,engineering):
            with self.assertRaises(s.ArchiveError):o.inspect_archive(data)
        for reader in (s.inspect_archive,e.inspect_archive):
            with self.assertRaises(s.ArchiveError):reader(operations)
    def test_unsupported_scope_version_and_manifest_fields(self):
        for change in (lambda m:m.update(version=4),lambda m:m.update(scope=e.SCOPE),lambda m:m.update(extra=True),lambda m:m.update(resultPolicy={'absoluteTolerance':1,'relativeTolerance':1})):
            parts=s.decode_zip(o.pack_project(example()));m=s.read_json(parts['manifest.json']);change(m);parts['manifest.json']=s.json_bytes(m)
            with self.assertRaises(s.ArchiveError):o.inspect_archive(s.encode_zip(parts))
    def test_missing_city_has_no_fallback(self):
        d=example();d['engineering']['project']['parameters']['basePopulation']={'value':None,'source':'missing','sourceId':None};self.assertEqual(o.inspect_archive(o.pack_project(d))['replay'],{'status':'MISSING_INPUT','issues':[{'section':'project','code':'MISSING_INPUT'}],'result':None})
    def test_base_failure_precedes_operational_outputs(self):
        d=example();d['engineering']['landfill']['compactedDensity']=0;d['economics']['operatingDays']=0;r=o.replay_document(d);self.assertEqual(r,{'status':'INVALID','issues':[{'section':'landfill','code':'CALCULATION'}],'result':None})
    def test_invalid_actual_settings_identify_their_section(self):
        cases=(('fleet',lambda d:d['fleet']['zones'][0].update(share=.99)),('economics',lambda d:d['economics'].update(operatingDays=1.5)),('compost',lambda d:d['compost']['process'].update(bulkDensity=0)))
        for section,change in cases:
            d=example();change(d)
            with self.subTest(section=section):self.assertEqual(o.replay_document(d),{'status':'INVALID','issues':[{'section':section,'code':'CALCULATION'}],'result':None})
    def test_valid_but_infeasible_branches_have_explicit_nulls(self):
        d=example()
        for a in d['fleet']['assumptions'].values():a['shiftHours']=.01
        d['compost']['recipe']={'mode':'cn','targetCN':1};r=o.replay_document(d);self.assertEqual(r['status'],'READY');self.assertIsNone(r['result']['economics']['hcs']);self.assertIsNone(r['result']['compost']['facility']);self.assertIn('COMPOST_RECIPE_INFEASIBLE',r['result']['warnings'])
    def test_zero_incoming_feed_does_not_invent_auto_additions_or_unit_costs(self):
        d=example();d['engineering']['project']['parameters']['basePopulation']['value']=0;r=o.replay_document(d)['result'];self.assertEqual(r['flows']['generated'],0);self.assertEqual(r['compost']['recipe']['amendmentMass'],0);self.assertEqual(r['fleet']['hcs']['total']['vehicles'],0);self.assertIsNone(r['economics']['hcs']['costPerTonne']);self.assertEqual(r['compost']['aeration']['oxygenDemand'],0)
    def test_external_additions_conserve_process_mass_and_leave_city_landfill_unchanged(self):
        d=example();base=o.replay_document(d)['result']['engineering'];d['compost']['recipe']={'mode':'manual','amendmentMass':.1,'waterMass':.2};d['compost']['process']['productMoistureFraction']=.9;r=o.replay_document(d)['result'];f=r['flows'];self.assertAlmostEqual(f['conditionedFeed'],.7);self.assertAlmostEqual(f['conditionedFeed']+f['processWaterAddition'],f['grossCompostProduct']+f['apparentDrySolidsLoss']+f['apparentWaterRemoval']);self.assertGreater(f['processWaterAddition'],0);self.assertEqual(r['engineering'],base)
    def test_design_year_and_operating_day_bases_remain_distinct(self):
        d=example();d['engineering']['project']['parameters']['annualPopulationGrowth']['value']=.1;d['economics']['operatingDays']=300;r=o.replay_document(d)['result'];self.assertAlmostEqual(r['flows']['generated'],1.21);self.assertAlmostEqual(r['economics']['annualWaste'],363);self.assertIn('FLEET_OPERATING_DAYS_DIFFER',r['warnings']);self.assertEqual(r['flows']['representedDays'],365)
    def test_unicode_raw_names_trimmed_solver_names_and_duplicate_rejection(self):
        d=example();raw='\ufeffİstanbul 🌱\ufeff';d['fleet']['zones'][0]['name']=raw;d['compost']['feed'][0]['material']['name']=raw;r=o.replay_document(d)['result'];self.assertEqual(r['fleet']['rows'][0]['name'],raw);self.assertEqual(r['compost']['feed'][0]['name'],raw);self.assertEqual(r['compost']['initial']['components'][0]['name'],'İstanbul 🌱')
        d['compost']['amendment']['name']='İstanbul 🌱';self.assertEqual(o.replay_document(d)['status'],'INVALID')
        for value in ('\x85','A\x85B','\ufeff','a'*161,'\ud800'):
            d=example();d['fleet']['zones'][0]['name']=value
            with self.subTest(value=repr(value)),self.assertRaises(s.ArchiveError):o.parse_document(d)
    def test_exact_shapes_booleans_bounds_and_both_model_identities(self):
        for change in (lambda d:d.update(extra=1),lambda d:d.update(schemaVersion=True),lambda d:d['economics'].update(operatingDays=True),lambda d:d['model'].update(fingerprint='sha256:'+'0'*64),lambda d:d['engineering']['model'].update(fingerprint='sha256:'+'0'*64),lambda d:d['fleet'].update(zones=[]),lambda d:d['compost'].update(feed=[])):
            d=example();change(d)
            with self.assertRaises(s.ArchiveError):o.parse_document(d)
    def test_unrepresentable_coefficients_and_split_shared_controls_are_rejected(self):
        for change in (lambda d:d['fleet']['assumptions']['hcs'].update(utilization=.123),lambda d:d['fleet']['assumptions']['scs'].update(shiftHours=4),lambda d:d['fleet']['assumptions']['transfer'].update(offRouteFraction=.123)):
            d=example();change(d)
            with self.assertRaises(s.ArchiveError):o.parse_document(d)
    def test_crc_appended_bytes_and_archive_limit(self):
        raw=bytearray(o.pack_project(example()));raw[70]^=1
        for data in (bytes(raw),o.pack_project(example())+b'0',b'0'*(s.MAX_BYTES+1)):
            with self.subTest(size=len(data)),self.assertRaises(s.ArchiveError):o.inspect_archive(data)
    def test_sha_is_checked_even_with_valid_zip_crc(self):
        parts=s.decode_zip(o.pack_project(example()));m=s.read_json(parts['manifest.json']);m['entries'][0]['sha256']='0'*64;parts['manifest.json']=s.json_bytes(m)
        with self.assertRaises(s.ArchiveError):o.inspect_archive(s.encode_zip(parts))
    def test_rehashed_false_operational_and_nested_engineering_results(self):
        for change in (lambda v:v['result']['fleet']['rows'][0].update(dailyWaste=999),lambda v:v['result']['economics']['hcs'].update(annualCost=999),lambda v:v['result']['compost']['facility']['product'].update(grossWetProduct=999),lambda v:v['result']['engineering']['summary']['gas'].update(totalAcceptedMass=999)):
            with self.assertRaises(s.ArchiveError):o.inspect_archive(changed('results.json',change))
    def test_rehashed_new_inputs_cannot_keep_old_results(self):
        for change in (lambda d:d['fleet']['zones'][0].update(collectionKm=999),lambda d:d['economics'].update(fuelPricePerLitre=999),lambda d:d['compost']['process'].update(activeDays=999)):
            with self.assertRaises(s.ArchiveError):o.inspect_archive(changed('project.json',change))
    def test_metadata_claims_and_provenance_are_not_numerical_tolerances(self):
        for change in (lambda v:v.update(status='CERTIFIED'),lambda v:v['result']['flowBasis'].update(fleet='landfill'),lambda v:v['result'].update(warnings=[])):
            with self.assertRaises(s.ArchiveError):o.inspect_archive(changed('results.json',change))
        d=example();d['provenance']['compost']={'status':'HISTORICAL_REFERENCE','note':'Unverified declaration'};r=o.inspect_archive(o.pack_project(d));self.assertEqual(r['document']['provenance'],d['provenance']);self.assertEqual(set(r),{'document','replay','integrity','resultStatus'})
    def test_infeasible_recipe_still_validates_all_material_fractions(self):
        d=example();d['compost']['recipe']={'mode':'cn','targetCN':1};d['compost']['feed'][0]['material']['hydrogenFraction']=2;self.assertEqual(o.replay_document(d),{'status':'INVALID','issues':[{'section':'compost','code':'CALCULATION'}],'result':None})
    def test_cli_pack_inspect_validate_replay_and_no_overwrite(self):
        script=ROOT/'tools/projects/operations_archive.py'
        with tempfile.TemporaryDirectory(prefix='operations CLI ') as folder:
            dest=Path(folder)/'new project.openenviro';run=lambda *args:subprocess.run([sys.executable,'-B',str(script),*map(str,args)],capture_output=True)
            self.assertEqual(run('pack',EXAMPLE,'--out',dest).returncode,0);original=dest.read_bytes()
            for command in ('inspect','validate'):
                r=run(command,dest);self.assertEqual(r.returncode,0);self.assertEqual(json.loads(r.stdout)['calculationStatus'],'READY')
            r=run('replay',dest);self.assertEqual(r.returncode,0);self.assertEqual(json.loads(r.stdout)['status'],'READY');self.assertEqual(run('pack',EXAMPLE,'--out',dest).returncode,2);self.assertEqual(dest.read_bytes(),original)
    def test_cli_corruption_creates_no_output(self):
        with tempfile.TemporaryDirectory() as folder:
            source=Path(folder)/'bad.openenviro';dest=Path(folder)/'out.json';source.write_bytes(b'bad')
            r=subprocess.run([sys.executable,'-B',str(ROOT/'tools/projects/operations_archive.py'),'replay',str(source),'--out',str(dest)],capture_output=True);self.assertEqual(r.returncode,2);self.assertFalse(dest.exists());self.assertEqual(json.loads(r.stderr)['status'],'ERROR')

if __name__=='__main__':unittest.main()
