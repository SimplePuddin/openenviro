"""M14.05 city API and web JSON interoperability regression tests."""
from dataclasses import replace, FrozenInstanceError
import json
import math
from pathlib import Path
import tempfile
import unittest
from openenviro import (CityScenario, CityProjection, CityEngineeringSettings, simulate_city,
    ValidationError, calculate_hcs, calculate_scs, calculate_transfer, LandfillGeometryInput,
    EnergyRecoveryAssumptions, GasScenarioInput, MethaneManagementAssumptions)

S=CityScenario.sakarya_reference()
A=CityEngineeringSettings()
R=S.simulate()


def changed(**kwargs):
    return replace(S,projection=replace(S.projection,**kwargs),origin='user-defined')


def library():
    return dict(schemaVersion=1,records=[dict(id='saved-1',label='Reference',createdAt='2026-12-05T00:00:00.000Z',updatedAt='2026-12-05T01:00:00.000Z',scenario=S.to_dict()),dict(id='saved-2',label='Circular',createdAt='2026-12-05T00:00:00.000Z',updatedAt='2026-12-05T00:00:00.000Z',scenario=changed(recycling_fraction=.6).to_dict())])


class ScenarioTests(unittest.TestCase):
    def test_reference_web_fields(self):
        d=S.to_dict(); self.assertEqual(d['schemaVersion'],1); self.assertEqual(d['city'],{'name':'Sakarya','country':'T\u00fcrkiye'}); self.assertEqual(d['projection']['annualPopulationGrowth'],.016471447950239335)
    def test_json_round_trip(self): self.assertEqual(CityScenario.from_json(S.to_json()),S)
    def test_bom_json(self): self.assertEqual(CityScenario.from_json('\ufeff'+S.to_json()),S)
    def test_frozen_inputs(self):
        with self.assertRaises(FrozenInstanceError): S.design_year=2031
        with self.assertRaises(FrozenInstanceError): S.projection.base_population=1
    def test_independent_dict(self):
        x=S.to_dict(); x['projection']['basePopulation']=2; self.assertEqual(S.projection.base_population,1123693)
    def test_trim_and_unicode(self):
        x=replace(S,city_name='  \u0130stanbul  ',name='  \u015eehir  '); self.assertEqual(x.city_name,'\u0130stanbul'); self.assertEqual(CityScenario.from_json(x.to_json()),x)
    def test_invalid_id(self):
        for v in ('', 'a/b', '-a', '\u0130', 'a'*81):
            with self.subTest(v=v),self.assertRaises(ValidationError): replace(S,id=v)
    def test_bad_names(self):
        for v in ('','  ',None,'x'*121,'\ud800'):
            with self.subTest(v=v),self.assertRaises(ValidationError): replace(S,name=v)
    def test_bad_origin(self):
        with self.assertRaises(ValidationError): replace(S,origin='other')
    def test_bad_version(self):
        for v in (True,2,'1',None):
            with self.subTest(v=v),self.assertRaises(ValidationError): CityScenario.from_dict({**S.to_dict(),'schemaVersion':v})
    def test_unknown_and_missing_keys(self):
        for d in ({**S.to_dict(),'results':{}},{k:v for k,v in S.to_dict().items() if k!='city'}):
            with self.assertRaises(ValidationError): CityScenario.from_dict(d)
    def test_unknown_projection_key(self):
        d=S.to_dict(); d['projection']['density']=.8
        with self.assertRaises(ValidationError): CityScenario.from_dict(d)
    def test_missing_projection_key(self):
        d=S.to_dict(); del d['projection']['daysInYear']
        with self.assertRaises(ValidationError): CityScenario.from_dict(d)
    def test_invalid_numeric_inputs(self):
        for p in ({'base_population':True},{'base_waste_rate':-1},{'base_population':math.inf},{'recycling_fraction':30},{'compost_reject_fraction':-.01},{'days_in_year':0},{'days_in_year':365.5},{'annual_population_growth':-1.001},{'annual_waste_rate_growth':math.nan}):
            with self.subTest(p=p),self.assertRaises(ValidationError): replace(S.projection,**p)
    def test_bad_year_order(self):
        for p in ({'base_year':2032},{'end_year':2030},{'start_year':0},{'end_year':10000}):
            with self.subTest(p=p),self.assertRaises(ValidationError): replace(S.projection,**p)
    def test_year_cap(self):
        self.assertEqual(replace(S.projection,end_year=2230).end_year,2230)
        with self.assertRaises(ValidationError): replace(S.projection,end_year=2231)
    def test_design_year_bounds(self):
        for v in (2030,2061,2060.5,True):
            with self.subTest(v=v),self.assertRaises(ValidationError): replace(S,design_year=v)
    def test_overflow_at_input_boundary(self):
        with self.assertRaises(ValidationError): changed(base_population=1e308,annual_population_growth=1e100)
    def test_malformed_json(self):
        for v in ('{','null','[]','NaN','{"a":1,"a":2}', ' '*2000001):
            with self.subTest(sample=v[:12]),self.assertRaises(ValidationError): CityScenario.from_json(v)
    def test_utf8_file(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td)/'scenario.json'; p.write_bytes(b'\xef\xbb\xbf'+S.to_json().encode('utf-8')); self.assertEqual(CityScenario.from_file(p),S)
    def test_file_read_error(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td)/'absent.json'
            with self.assertRaises(ValidationError): CityScenario.from_file(p)
            p.write_bytes(b'\xff')
            with self.assertRaises(ValidationError): CityScenario.from_file(p)
    def test_library_selection(self):
        d=json.dumps(library()); self.assertEqual(CityScenario.from_library_json(d,'saved-1'),S); self.assertEqual(CityScenario.from_library_json(d,'saved-2').projection.recycling_fraction,.6)
    def test_library_id_not_scenario_id(self):
        with self.assertRaises(ValidationError): CityScenario.from_library_json(json.dumps(library()),S.id)
    def test_library_duplicate_id(self):
        l=library(); l['records'][1]['id']='saved-1'
        with self.assertRaises(ValidationError): CityScenario.from_library_json(json.dumps(l),'saved-1')
    def test_library_invalid_other_record(self):
        l=library(); l['records'][1]['scenario']['schemaVersion']=2
        with self.assertRaises(ValidationError): CityScenario.from_library_json(json.dumps(l),'saved-1')
    def test_library_invalid_timestamp(self):
        for t in ('2026-13-05T00:00:00.000Z','2026-12-04T00:00:00.000Z','2026-12-05'):
            l=library(); l['records'][0]['updatedAt']=t
            with self.subTest(t=t),self.assertRaises(ValidationError): CityScenario.from_library_json(json.dumps(l),'saved-1')
    def test_library_file(self):
        with tempfile.TemporaryDirectory() as td:
            p=Path(td)/'backup.json'; p.write_text(json.dumps(library()),encoding='utf-8'); self.assertEqual(CityScenario.from_library_file(p,'saved-1'),S)


class IntegrationTests(unittest.TestCase):
    def test_reference_population_and_waste(self):
        self.assertAlmostEqual(R.population,1990577.6263626758); self.assertAlmostEqual(R.daily_waste,2189.6353889989437)
    def test_reference_fleet(self):
        self.assertEqual((R.fleet.hcs.required_vehicles,R.fleet.scs.required_vehicles,R.fleet.transfer.required_vehicles),(122,222,11))
        self.assertEqual(R.fleet.collection_load,R.daily_waste); self.assertEqual(R.fleet.transfer_load,R.waste.daily_landfill)
    def test_reference_compost(self):
        self.assertTrue(R.compost.conditioning.feasible); self.assertAlmostEqual(R.compost.conditioning.amendment_mass,106.78517414329802); self.assertAlmostEqual(R.compost.facility.total_area_ha,15.41475); self.assertAlmostEqual(R.compost.aeration.oxygen_demand,392.1615389615289)
    def test_reference_landfill(self):
        self.assertAlmostEqual(R.landfill.total_mass,6688167.573973496); self.assertAlmostEqual(R.landfill.capacity['occupied_volume'],10032251.360960241); self.assertTrue(R.landfill.capacity['target_adequate']); self.assertEqual(len(R.landfill.phases['rows']),3)
    def test_reference_gas(self):
        self.assertIsNone(R.gas_error); self.assertEqual(R.gas['peak']['year'],2061); self.assertAlmostEqual(R.metrics['peakGas'],36607857.7044618); self.assertAlmostEqual(R.metrics['netElectricity'],931241.9938976207); self.assertAlmostEqual(R.metrics['climateBenefit'],6658873.553281838)
    def test_reference_mass_balance(self):
        for row in R.schedule.rows:
            self.assertAlmostEqual(row.annual_generated,row.annual_recycled+row.annual_compost_retained+row.annual_landfill,places=7)
    def test_circular_economy(self):
        r=changed(recycling_fraction=.6,compost_fraction_of_residual=.7).simulate(); self.assertAlmostEqual(r.landfill.total_mass/R.landfill.total_mass,.12/.35); self.assertLess(r.metrics['peakGas'],R.metrics['peakGas']); self.assertLess(r.compost.incoming_feed,R.compost.incoming_feed)
    def test_compost_rejects(self):
        r=changed(compost_reject_fraction=.1).simulate(); self.assertAlmostEqual(r.waste.daily_landfill,R.waste.daily_landfill+R.waste.daily_compost_feed*.1); self.assertEqual(r.compost.incoming_feed,R.compost.incoming_feed); self.assertTrue(any('rejects' in w for w in r.warnings))
    def test_zero_population(self):
        r=changed(base_population=0).simulate(); self.assertEqual(r.fleet.hcs.required_vehicles,0); self.assertEqual(r.compost.facility.total_area_ha,0); self.assertIsNone(r.compost.raw_mix.moisture_fraction); self.assertEqual(r.metrics['peakGas'],0); self.assertIsNone(r.metrics['landfillShare'])
    def test_full_recycling(self):
        r=changed(recycling_fraction=1).simulate(); self.assertEqual(r.landfill.total_mass,0); self.assertEqual(r.metrics['netElectricity'],0); self.assertEqual(r.fleet.hcs.required_vehicles,R.fleet.hcs.required_vehicles); self.assertEqual(r.fleet.transfer.required_vehicles,0)
    def test_zero_waste_rate(self): self.assertEqual(changed(base_waste_rate=0).simulate().daily_waste,0)
    def test_capacity_shortfall_keeps_planned_gas(self):
        r=changed(recycling_fraction=0,compost_fraction_of_residual=0).simulate(); self.assertFalse(r.landfill.capacity['capacity_adequate']); self.assertGreater(r.metrics['peakGas'],R.metrics['peakGas']); self.assertTrue(any('planned waste' in w for w in r.warnings))
    def test_cover_does_not_change_gas(self):
        r=S.simulate(replace(A,cover_fraction=.4)); self.assertGreater(r.metrics['occupiedAirspace'],R.metrics['occupiedAirspace']); self.assertEqual(r.metrics['peakGas'],R.metrics['peakGas'])
    def test_density_does_not_change_gas(self):
        r=S.simulate(replace(A,compacted_density=1)); self.assertLess(r.metrics['occupiedAirspace'],R.metrics['occupiedAirspace']); self.assertEqual(r.metrics['peakGas'],R.metrics['peakGas'])
    def test_flare_only(self):
        a=replace(A,gas_template=replace(A.gas_template,energy=replace(A.gas_template.energy,installed_capacity_kw=0))); r=S.simulate(a); self.assertEqual(r.metrics['netElectricity'],0); self.assertGreater(r.metrics['climateBenefit'],0)
    def test_no_collection(self):
        a=replace(A,gas_template=replace(A.gas_template,management=replace(A.gas_template.management,collection_fraction=0))); r=S.simulate(a); self.assertEqual(r.metrics['netElectricity'],0); self.assertAlmostEqual(r.metrics['climateBenefit'],0)
    def test_custom_fleet_settings(self):
        a=replace(A,hcs=replace(A.hcs,nominal_payload=8,daily_waste=999)); r=S.simulate(a); self.assertEqual(r.fleet.hcs,calculate_hcs(replace(a.hcs,daily_waste=R.daily_waste)))
    def test_infeasible_fleet(self):
        r=S.simulate(replace(A,hcs=replace(A.hcs,off_route_fraction=1))); self.assertIsNone(r.fleet.hcs.required_vehicles); self.assertTrue(any('HCS' in w for w in r.warnings))
    def test_unreachable_compost_target(self):
        r=S.simulate(replace(A,compost_target_moisture=.7)); self.assertFalse(r.compost.conditioning.feasible); self.assertIsNone(r.compost.facility); self.assertTrue(any('conditioning unavailable' in w for w in r.warnings))
    def test_custom_design_year(self):
        r=replace(S,design_year=2031).simulate(); self.assertEqual(r.population,R.schedule.rows[0].population); self.assertEqual(r.landfill.total_mass,R.landfill.total_mass)
    def test_dates_shift_with_operating_period(self):
        s=replace(S,design_year=2050,projection=replace(S.projection,start_year=2040,end_year=2050)); r=s.simulate(); self.assertEqual((r.collection_start_year,r.collection_end_year,r.gas_end_year),(2044,2070,2100)); self.assertEqual(r.gas['start_year'],2040)
    def test_nonstandard_days(self):
        r=changed(days_in_year=300).simulate(); self.assertAlmostEqual(r.landfill.total_mass/R.landfill.total_mass,300/365); self.assertEqual(r.daily_waste,R.daily_waste); self.assertTrue(any('8760' in w for w in r.warnings))
    def test_gas_horizon_unavailable(self):
        s=replace(S,design_year=9998,projection=replace(S.projection,base_year=9990,start_year=9995,end_year=9998)); r=s.simulate(); self.assertIsNone(r.gas); self.assertIsNone(r.metrics['peakGas']); self.assertGreater(r.landfill.total_mass,0); self.assertIsNotNone(r.gas_error)
    def test_invalid_settings(self):
        with self.assertRaises(ValidationError): S.simulate(replace(A,compacted_density=0))
        with self.assertRaises(ValidationError): S.simulate(replace(A,collection_delay_years=-1))
    def test_result_snapshot_json(self):
        d=R.to_dict(); self.assertEqual(json.loads(json.dumps(d,allow_nan=False))['metrics'],R.metrics); d['landfill']['capacity']['occupied_volume']=0; self.assertGreater(R.landfill.capacity['occupied_volume'],0)
    def test_repeat_is_independent(self):
        a=S.simulate(); a.gas['peak']['year']=2099; self.assertEqual(S.simulate().gas['peak']['year'],2061)
    def test_serialize_inputs_not_outputs(self):
        with self.assertRaises(ValidationError): CityScenario.from_dict(R.to_dict())
    def test_roundtrip_results(self): self.assertEqual(CityScenario.from_json(S.to_json()).simulate().metrics,R.metrics)

if __name__=='__main__': unittest.main()
