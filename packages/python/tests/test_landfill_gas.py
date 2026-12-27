"""M14.04 numerical regressions and boundary conditions."""
import math
import unittest
from dataclasses import replace
from openenviro import *

G=LandfillGeometryInput()
A=MethaneManagementAssumptions()
E=EnergyRecoveryAssumptions()
C=ClimateAssumptions()
W=tuple(LandfillGasWasteYear(y,100) for y in range(2031,2034))
S=project_landfill_schedule(base_year=2025,base_population=1123693,annual_population_growth=.016471447950239335,start_year=2031,end_year=2060,base_waste_rate=1.1,recycling_fraction=.3,compost_fraction_of_residual=.5)
REF=tuple(LandfillGasWasteYear(r.year,r.annual_landfill) for r in S.rows)

class CapacityTests(unittest.TestCase):
    def test_volume_and_cover_basis(self):
        r=calculate_landfill_capacity(LandfillCapacityInput(800,.8,.2)); self.assertEqual((r['waste_volume'],r['cover_volume'],r['occupied_volume']),(1000,200,1200)); self.assertAlmostEqual(r['cover_fraction_of_occupied_volume'],1/6)
    def test_cover_ratio_not_fraction_of_gross(self):
        self.assertEqual(calculate_landfill_capacity(LandfillCapacityInput(1,1,2))['occupied_volume'],3)
    def test_zero_mass(self):
        r=calculate_landfill_capacity(LandfillCapacityInput(0,.8,.2)); self.assertEqual(r['occupied_volume'],0); self.assertIsNone(r['cover_fraction_of_occupied_volume'])
    def test_invalid_capacity(self):
        for inp in (LandfillCapacityInput(-1,.8,.2),LandfillCapacityInput(1,0,.2),LandfillCapacityInput(1,.8,-.2),LandfillCapacityInput(1,math.nan,.2),LandfillCapacityInput(True,.8,.2),LandfillCapacityInput(1e308,1e-308,.2),LandfillCapacityInput(1e-308,1e308,0)):
            with self.subTest(inp=inp), self.assertRaises(ValidationError): calculate_landfill_capacity(inp)
    def test_reference_schedule(self):
        r=calculate_landfill_capacity_schedule([LandfillCapacityYear(w.annual_landfill,.8,.2,w.year) for w in REF],.2,12960000)
        self.assertAlmostEqual(r['occupied_volume'],10032251.36096024,places=5); self.assertAlmostEqual(r['target_airspace'],12038701.63315229,places=5); self.assertTrue(r['target_adequate']); self.assertAlmostEqual(r['total_landfill_mass'],S.total_landfill_mass,places=6)
    def test_reserve_not_occupied(self):
        r=calculate_landfill_capacity_schedule([LandfillCapacityYear(100,1,.2,2031)],.2,130); self.assertTrue(r['capacity_adequate']); self.assertFalse(r['target_adequate']); self.assertEqual(r['occupied_volume'],120)
    def test_missing_capacity(self):
        r=calculate_landfill_capacity_schedule([LandfillCapacityYear(100,1,.2,2031)]); self.assertIsNone(r['capacity_adequate']); self.assertIsNone(r['target_airspace_margin'])
    def test_year_gaps_and_empty(self):
        for inp in ([],[LandfillCapacityYear(1,1,.2,2031),LandfillCapacityYear(1,1,.2,2033)],[LandfillCapacityYear(1,1,.2,0)]):
            with self.assertRaises(ValidationError): calculate_landfill_capacity_schedule(inp)
    def test_schedule_density_varies(self):
        r=calculate_landfill_capacity_schedule([LandfillCapacityYear(100,1,0,2031),LandfillCapacityYear(100,.5,0,2032)]); self.assertEqual(r['occupied_volume'],300)

class GeometryTests(unittest.TestCase):
    def test_reference_geometry(self):
        r=calculate_landfill_geometry(G); self.assertEqual(r['gross_volume'],12960000); self.assertEqual(r['total_site_area'],936000); self.assertEqual((r['top_length'],r['top_width']),(920,600))
    def test_vertical_box(self):
        r=calculate_landfill_geometry(LandfillGeometryInput(100,80,20,0,0)); self.assertAlmostEqual(r['gross_volume'],160000); self.assertEqual(r['slope_angle_degrees'],90)
    def test_pyramid(self):
        r=calculate_landfill_geometry(LandfillGeometryInput(100,100,25,2,0)); self.assertEqual(r['top_area'],0); self.assertAlmostEqual(r['gross_volume'],10000*25/3)
    def test_section_mid(self):
        r=landfill_section_at_height(G,10); self.assertEqual((r['length'],r['width'],r['area']),(980,660,646800))
    def test_exact_interval_partition(self):
        self.assertAlmostEqual(landfill_volume_between_heights(G,0,7)+landfill_volume_between_heights(G,7,20),12960000)
    def test_invalid_geometry(self):
        for p in (replace(G,base_width=0),replace(G,height=-1),replace(G,side_slope=-1),replace(G,height=200),replace(G,support_area_fraction=-1),LandfillGeometryInput(1e200,1e200,1,0,0)):
            with self.subTest(p=p),self.assertRaises(ValidationError): calculate_landfill_geometry(p)
    def test_elevation_limits(self):
        for low,high in ((0,21),(7,3),(-1,1)):
            with self.assertRaises(ValidationError): landfill_volume_between_heights(G,low,high)
    def test_lifts_partial(self):
        r=calculate_landfill_lifts(G,3); self.assertEqual(r['count'],7); self.assertEqual(r['rows'][-1]['thickness'],2); self.assertAlmostEqual(sum(z['volume'] for z in r['rows']),12960000)
    def test_lift_invalid_and_limit(self):
        for h in (0,-1,math.nan,1e-5):
            with self.assertRaises(ValidationError): calculate_landfill_lifts(G,h)
    def test_inverse_fill_height(self):
        self.assertAlmostEqual(landfill_fill_height(G,landfill_volume_below_height(G,7.5)),7.5); self.assertEqual(landfill_fill_height(G,0),0); self.assertEqual(landfill_fill_height(G,1e10),20)
    def test_automatic_sizing(self):
        p=LandfillSizingInput(10032251.36096024,20,3,1040/720,.2,.25,10,1e6); r=calculate_landfill_sizing(p); self.assertGreaterEqual(r['gross_volume'],r['target_airspace']); self.assertTrue(r['site_area_adequate']); self.assertEqual(r['geometry']['base_length']%10,0)
    def test_zero_sizing(self):
        r=calculate_landfill_sizing(LandfillSizingInput(0)); self.assertIsNone(r['geometry']); self.assertEqual(r['total_site_area'],0)
    def test_minimum_geometry(self):
        self.assertTrue(calculate_landfill_sizing(LandfillSizingInput(1,20,3,1))['minimum_geometry_governs'])
    def test_site_constraint(self):
        r=calculate_landfill_sizing(LandfillSizingInput(1e6,max_site_area=1)); self.assertTrue(r['target_adequate']); self.assertFalse(r['site_area_adequate'])
    def test_height_comparison(self):
        r=compare_landfill_sizing_heights(LandfillSizingInput(1e6,side_slope=0),[10,20,30]); self.assertEqual(r['smallest_site']['height'],30)
    def test_sizing_invalid(self):
        for p in (LandfillSizingInput(-1),LandfillSizingInput(1,aspect_ratio=0),LandfillSizingInput(1,dimension_increment=-1)):
            with self.assertRaises(ValidationError): calculate_landfill_sizing(p)
    def test_longitudinal_partition(self):
        self.assertAlmostEqual(landfill_longitudinal_volume(G,0,123)+landfill_longitudinal_volume(G,123,1040),12960000)
    def test_position_inverse(self):
        for f in (0,.01,.5,.98,1):
            v=12960000*f; x=landfill_position_at_volume(G,v); self.assertAlmostEqual(landfill_longitudinal_volume(G,0,x),v,places=6)

class PhaseTests(unittest.TestCase):
    def test_phase_years(self): self.assertEqual(landfill_phase_end_years(2031,2060,7),[2037,2044,2051,2058,2060])
    def test_demand_phase_allocation(self):
        rows=[LandfillPhaseYear(2031,1e6),LandfillPhaseYear(2032,3e6)]; r=calculate_landfill_phases(G,rows,[2031,2032],.2); self.assertEqual(r['allocation_basis'],'demand'); self.assertAlmostEqual(r['rows'][0]['design_volume'],12960000/4); self.assertAlmostEqual(r['rows'][1]['end_x'],1040)
    def test_zero_demand_by_duration(self):
        r=calculate_landfill_phases(G,[LandfillPhaseYear(2031+i,0) for i in range(3)],[2031,2033]); self.assertEqual(r['allocation_basis'],'duration'); self.assertAlmostEqual(r['rows'][0]['design_volume'],4320000)
    def test_zero_last_phase_no_footprint(self):
        r=calculate_landfill_phases(G,[LandfillPhaseYear(2031,100),LandfillPhaseYear(2032,0)],[2031,2032]); self.assertEqual(r['rows'][1]['design_volume'],0); self.assertEqual(r['rows'][0]['end_x'],1040)
    def test_fixed_plan_local_shortfall(self):
        rows=[LandfillPhaseYear(2031,5e6),LandfillPhaseYear(2032,5e6)]; p=calculate_landfill_phases(G,rows,[2031,2032]); s=evaluate_landfill_phase_scenario(p,[LandfillPhaseYear(2031,7e6),LandfillPhaseYear(2032,1e6)]); self.assertTrue(s['aggregate_capacity_adequate']); self.assertFalse(s['capacity_adequate']); self.assertEqual(s['first_shortfall_year'],2031)
    def test_phase_invalid(self):
        rows=[LandfillPhaseYear(2031,1),LandfillPhaseYear(2032,1)]
        for ends in ([],[2031],[2032,2032],[2030,2032]):
            with self.assertRaises(ValidationError): calculate_landfill_phases(G,rows,ends)

class GasTests(unittest.TestCase):
    def test_buswell_reference(self):
        r=calculate_buswell(sakarya_landfill_materials(1)); self.assertAlmostEqual(r['methane_potential'],126.56018814512198); self.assertAlmostEqual(r['reaction_mass_balance_error'],0)
    def test_buswell_scaling(self):
        a=calculate_buswell(sakarya_landfill_materials(1)); b=calculate_buswell(sakarya_landfill_materials(100)); self.assertAlmostEqual(b['methane_volume'],100*a['methane_volume']); self.assertAlmostEqual(a['methane_potential'],b['methane_potential'])
    def test_buswell_zero_mass(self):
        r=calculate_buswell(sakarya_landfill_materials(0)); self.assertIsNone(r['methane_potential']); self.assertIsNone(r['methane_fraction'])
    def test_buswell_nonbiodegradable(self):
        materials=[replace(m,biodegradation_fraction=0) for m in sakarya_landfill_materials(1)]; r=calculate_buswell(materials); self.assertEqual(r['methane_potential'],0); self.assertIsNone(r['methane_fraction'])
    def test_buswell_invalid_elements(self):
        m=sakarya_landfill_materials(1)[0]
        for bad in (replace(m,hydrogen_fraction=-1),replace(m,oxygen_fraction=.9),replace(m,biodegradation_fraction=1.1),BuswellMaterial('oxygen',1,0,0,0,0,1,1)):
            with self.assertRaises(ValidationError): calculate_buswell([bad])
    def test_buswell_ash_uncertainty(self):
        self.assertGreater(calculate_buswell(sakarya_landfill_materials(1,.5))['methane_potential'],calculate_buswell(sakarya_landfill_materials(1,0))['methane_potential'])
    def test_first_year_factor(self): self.assertAlmostEqual(landgem_first_year_factor(.05, legacy_R10=True),.05*sum(math.exp(-.05*j/10) for j in range(1,11))/10)
    def test_acceptance_next_year(self):
        r=project_landfill_gas([LandfillGasWasteYear(2031,100)],.05,100,end_year=2033); self.assertEqual(r['rows'][0]['methane_volume'],0); self.assertAlmostEqual(r['rows'][1]['methane_volume'],10000*landgem_first_year_factor(.05)); self.assertAlmostEqual(r['rows'][2]['methane_volume'],r['rows'][1]['methane_volume']*math.exp(-.05))
    def test_reference_peak(self):
        r=project_landfill_gas(REF,.05,100,end_year=2110, legacy_R10=True); self.assertEqual(r['peak']['year'],2061); self.assertAlmostEqual(r['peak']['total_gas_volume'],36607857.7044618,places=5); self.assertAlmostEqual(r['total_accepted_mass'],S.total_landfill_mass,places=6)
    def test_fod_zero_decay_and_potential(self):
        for k,l0 in ((0,100),(.05,0)):
            r=project_landfill_gas(W,k,l0); self.assertIsNone(r['peak']); self.assertEqual(r['cumulative_methane_volume'],0)
    def test_fod_fraction_effect(self):
        r=project_landfill_gas(W,.05,100,1); self.assertEqual(r['peak']['carbon_dioxide_volume'],0); self.assertEqual(r['peak']['total_gas_volume'],r['peak']['methane_volume'])
    def test_fod_invalid(self):
        for w,k,l0,f,end in (([],.05,100,.5,None),(W,-1,100,.5,None),(W,.05,-1,.5,None),(W,.05,100,0,None),(W,.05,100,1.1,None),(W,.05,100,.5,2032),([W[0],W[2]],.05,100,.5,None)):
            with self.assertRaises(ValidationError): project_landfill_gas(w,k,l0,f,end)

class ManagementTests(unittest.TestCase):
    def test_terminal_balance(self):
        v=calculate_methane_management(100,A)['volumes']; self.assertAlmostEqual(v['generated_methane'],v['oxidized_methane']+v['destroyed_methane']+v['emitted_methane'])
    def test_no_collection(self):
        v=calculate_methane_management(100,replace(A,collection_fraction=0))['volumes']; self.assertEqual(v['emitted_methane'],90); self.assertEqual(v['avoided_methane'],0)
    def test_negative_avoided(self):
        v=calculate_methane_management(100,replace(A,collection_fraction=1,flare_destruction_fraction=0,energy_destruction_fraction=0))['volumes']; self.assertEqual(v['avoided_methane'],-10)
    def test_density_conversion(self):
        r=calculate_methane_management(1000,A,.716); self.assertAlmostEqual(r['mass_tonnes']['generated_methane'],.716); self.assertIsNone(calculate_methane_management(1000,A)['mass_tonnes'])
    def test_management_zero(self): self.assertIsNone(calculate_methane_management(0,A)['emitted_fraction'])
    def test_collection_years_and_changes(self):
        gas=project_landfill_gas(W,.05,100,end_year=2035)['rows']; r=project_methane_management(gas,A,2032,2034,[MethaneManagementChange(2030,{'collection_fraction':.4}),MethaneManagementChange(2033,{'collection_fraction':.8})]); self.assertEqual([x['effective_assumptions']['collection_fraction'] for x in r['rows']],[0,.4,.8,.8,0])
    def test_management_invalid(self):
        for a in (replace(A,collection_fraction=-.1),replace(A,energy_fraction_of_collected=1.1),replace(A,cover_oxidation_fraction=math.nan)):
            with self.assertRaises(ValidationError): calculate_methane_management(100,a)
    def test_invalid_changes(self):
        g=project_landfill_gas(W,.05,100,end_year=2035)['rows']
        for c in ([MethaneManagementChange(2032,{'x':1})],[MethaneManagementChange(2036,{'collection_fraction':.5})],[MethaneManagementChange(2033,{}),MethaneManagementChange(2032,{})]):
            with self.assertRaises(ValidationError): project_methane_management(g,A,changes=c)

class EnergyClimateTests(unittest.TestCase):
    def test_capacity_limit(self):
        e=calculate_energy_recovery(18e6,E); self.assertAlmostEqual(e['gross_electricity_mwh'],31536); self.assertAlmostEqual(e['net_electricity_mwh'],29959.2); self.assertGreater(e['capacity_limited_methane'],0)
    def test_unlimited_energy(self):
        e=calculate_energy_recovery(100,replace(E,installed_capacity_kw=None)); self.assertAlmostEqual(e['processed_methane'],90); self.assertIsNone(e['capacity_factor'])
    def test_flare_only_reroutes(self):
        r=calculate_integrated_energy_recovery(100,A,replace(E,installed_capacity_kw=0)); self.assertEqual(r['energy']['net_electricity_mwh'],0); self.assertEqual(r['methane_rerouted_to_flare'],60); self.assertEqual(r['adjusted_management']['volumes']['flare_feed_methane'],75)
    def test_offline_reroutes(self):
        r=calculate_integrated_energy_recovery(100,A,replace(E,availability_fraction=0)); self.assertEqual(r['energy']['processed_methane'],0); self.assertIsNone(r['energy']['gross_online_power_kw']); self.assertEqual(r['methane_rerouted_to_flare'],60)
    def test_energy_balance(self):
        e=calculate_energy_recovery(1e6,E); self.assertAlmostEqual(e['fuel_energy_mwh'],e['gross_electricity_mwh']+e['recovered_heat_mwh']+e['unconverted_fuel_energy_mwh']); self.assertAlmostEqual(e['gross_electricity_mwh'],e['net_electricity_mwh']+e['parasitic_electricity_mwh'])
    def test_invalid_energy(self):
        for a in (replace(E,electrical_efficiency=0),replace(E,electrical_efficiency=.9),replace(E,installed_capacity_kw=-1),replace(E,methane_lhv_mj_per_m3=0),replace(E,fixed_annual_cost=-1)):
            with self.assertRaises(ValidationError): calculate_energy_recovery(100,a)
    def test_energy_credit_separate(self):
        f=ClimateFlows(1000,100,900,10,20); a=calculate_climate_impact(f,C); b=calculate_climate_impact(f,replace(C,electricity_displacement_tco2e_per_mwh=0)); self.assertEqual(a['project_emissions_tco2e'],b['project_emissions_tco2e']); self.assertAlmostEqual(a['net_climate_benefit_tco2e']-b['net_climate_benefit_tco2e'],4)
    def test_climate_negative_benefit(self): self.assertLess(calculate_climate_impact(ClimateFlows(100,100,90,0,0),C)['net_climate_benefit_tco2e'],0)
    def test_climate_additional_emissions(self):
        f=ClimateFlows(0,0,0,0,0,10,5); r=calculate_climate_impact(f,C); self.assertEqual(r['net_climate_benefit_tco2e'],-5); self.assertIsNone(r['methane_reduction_fraction'])
    def test_climate_invalid(self):
        for f,a in ((ClimateFlows(100,101,90,0,0),C),(ClimateFlows(100,90,101,0,0),C),(ClimateFlows(0,0,0,-1,0),C),(ClimateFlows(0,0,0,0,0),replace(C,methane_gwp=0))):
            with self.assertRaises(ValidationError): calculate_climate_impact(f,a)
    def test_reference_integrated(self):
        r=calculate_gas_scenario(GasScenarioInput(REF)); self.assertEqual(r['gas']['peak']['year'],2061); self.assertAlmostEqual(r['energy']['totals']['net_electricity_mwh'],931241.9938976207,places=5); self.assertAlmostEqual(r['climate']['totals']['net_climate_benefit_tco2e'],6658873.553281838,places=5)
    def test_reference_annual_climate(self):
        r=calculate_gas_scenario(GasScenarioInput(REF)); p=next(x for x in r['rows'] if x['year']==2061); self.assertAlmostEqual(p['energy']['net_electricity_mwh'],29959.2); self.assertAlmostEqual(p['climate']['emitted_methane_tonnes'],3111.7483854936713); self.assertAlmostEqual(p['climate']['net_climate_benefit_tco2e'],231671.25518216315,places=4)
    def test_integrated_zero_collection(self):
        r=calculate_gas_scenario(GasScenarioInput(REF,management=replace(A,collection_fraction=0))); self.assertEqual(r['energy']['totals']['net_electricity_mwh'],0); self.assertAlmostEqual(r['climate']['totals']['net_climate_benefit_tco2e'],0)
    def test_integrated_buswell(self):
        r=calculate_gas_scenario(GasScenarioInput(W,potential_mode='buswell')); self.assertAlmostEqual(r['gas']['methane_potential'],r['potential']['methane_potential']); self.assertEqual(r['gas']['methane_fraction'],r['potential']['methane_fraction'])
    def test_integrated_zero_waste(self):
        r=calculate_gas_scenario(GasScenarioInput((LandfillGasWasteYear(2031,0),))); self.assertIsNone(r['gas']['peak']); self.assertEqual(r['energy']['totals']['net_electricity_mwh'],0); self.assertEqual(r['climate']['totals']['net_climate_benefit_tco2e'],0)
    def test_gas_scenario_warnings(self):
        r=calculate_gas_scenario(GasScenarioInput(W,methane_potential=200,post_closure_years=0,collection_start_year=2040)); self.assertEqual(len(r['warnings']),3)
    def test_sensitivity_gwp(self):
        r=calculate_gas_scenario(GasScenarioInput(REF)); s=r['sensitivities']; self.assertEqual(len(s),4); self.assertEqual(s[0]['totals'],s[1]['totals']); self.assertGreater(s[2]['totals']['net_climate_benefit_tco2e'],s[0]['totals']['net_climate_benefit_tco2e'])
    def test_invalid_integrated_input(self):
        for p in (GasScenarioInput(W,potential_mode='other'),GasScenarioInput(W,post_closure_years=201),GasScenarioInput(W,materials=sakarya_landfill_materials(0)),GasScenarioInput(W,additional_project_tco2e_per_year=-1)):
            with self.assertRaises(ValidationError): calculate_gas_scenario(p)

if __name__=='__main__': unittest.main()
