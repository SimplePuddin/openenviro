"""M14.03 fleet and compost regression and numerical boundary tests."""
from dataclasses import replace, FrozenInstanceError
import unittest
import math
from openenviro import (
    ValidationError, HCSInput, SCSInput, TransferInput, TransferRoute,
    calculate_hcs, calculate_scs, calculate_transfer, calculate_transfer_network,
    CompostMaterial, CompostAmendment, AerobicMaterial, AerationSettings,
    calculate_compost_mix, sakarya_compost_feed, sakarya_wood_chips,
    solve_moisture_target, solve_cn_target, solve_water_target, solve_joint_targets,
    calculate_compost_aeration, sakarya_aerobic_materials,
    WindrowGeometryInput, WindrowCapacityInput, calculate_windrow_geometry,
    calculate_windrow_capacity, CompostYieldInput, CompostFacilityInput,
    calculate_compost_yield, calculate_compost_facility,
)

H = HCSInput(766.37253,4,.9,5,5,25,1,.06,.042,20,.0022,.014,8,.15)
S = SCSInput(766.37253,.8,.9,.25,20,2,10,3,3,1,15,20,.0022,.014,8,.15)
T = TransferInput(766.37253,20,.9,5,5,25,36,.0022,.014,8,.15)
FEED = sakarya_compost_feed(766.37253)
WOOD = CompostAmendment('Wood chips',.2,.495,.002)

class FleetTests(unittest.TestCase):
    def test_hcs_reference(self):
        r=calculate_hcs(H)
        self.assertAlmostEqual(r.payload,3.6)
        self.assertAlmostEqual(r.trip_hours,1.2475333333333334)
        self.assertEqual((r.required_trips,r.trips_per_vehicle,r.required_vehicles),(213,5,43))
        self.assertEqual(r.required_route_km_per_day,8733)
    def test_hcs_zero(self):
        r=calculate_hcs(replace(H,daily_waste=0,off_route_fraction=1))
        self.assertTrue(r.feasible); self.assertEqual(r.required_vehicles,0)
    def test_hcs_infeasible(self):
        r=calculate_hcs(replace(H,depot_minutes=600))
        self.assertFalse(r.feasible); self.assertIsNone(r.required_vehicles)
    def test_hcs_rounding(self):
        for mass,expected in ((3.6,1),(3.600000000000001,1),(3.600001,2),(1e-100,1)):
            with self.subTest(mass=mass): self.assertEqual(calculate_hcs(replace(H,daily_waste=mass)).required_trips,expected)
    def test_hcs_invalid(self):
        for patch in (dict(utilization=0),dict(utilization=1.1),dict(nominal_payload=0),dict(shift_hours=0),dict(off_route_fraction=1.1),dict(daily_waste=-1),dict(haul_a=math.inf),dict(daily_waste=True),dict(haul_one_way_km=1e308),dict(nominal_payload=1e-300,daily_waste=1e308)):
            with self.subTest(patch=patch),self.assertRaises(ValidationError): calculate_hcs(replace(H,**patch))
    def test_hcs_distance_increases_trip_time(self):
        self.assertGreater(calculate_hcs(replace(H,haul_one_way_km=50)).trip_hours,calculate_hcs(H).trip_hours)
    def test_hcs_no_trip_time_rejected(self):
        p=replace(H,pickup_minutes=0,unloading_minutes=0,site_minutes=0,local_a=0,local_b=0,haul_a=0,haul_b=0)
        with self.assertRaises(ValidationError): calculate_hcs(p)
    def test_scs_reference(self):
        r=calculate_scs(S)
        self.assertAlmostEqual(r.bin_mass,.18)
        self.assertEqual(r.max_bins,55)
        self.assertEqual(r.required_bins,4258)
        self.assertTrue(r.feasible)
    def test_scs_maximizes_served_bins(self):
        r=calculate_scs(S)
        def capacity(b):
            t=b*.05+(b-1)*.05+.25+r.haul_hours
            return b*math.floor(r.available_hours/t+1e-12)
        self.assertEqual(r.bins_per_vehicle,max(capacity(b) for b in range(1,r.max_bins+1)))
    def test_scs_final_partial_load(self):
        r=calculate_scs(S)
        self.assertEqual((r.required_trips-1)*r.bins_per_trip+r.last_trip_bins,r.required_bins)
        self.assertLessEqual(r.last_trip_bins,r.bins_per_trip)
    def test_scs_route_distance(self):
        r=calculate_scs(S)
        self.assertAlmostEqual(r.daily_route_km,r.required_trips*r.round_trip_km+(r.required_bins-r.required_trips)*S.between_distance_km)
    def test_scs_zero_demand_infeasible_shift(self):
        r=calculate_scs(replace(S,daily_waste=0,off_route_fraction=1))
        self.assertTrue(r.feasible); self.assertEqual(r.daily_route_km,0); self.assertEqual(r.required_vehicles,0)
    def test_scs_small_vehicle(self):
        r=calculate_scs(replace(S,vehicle_volume=.01))
        self.assertFalse(r.feasible); self.assertIsNone(r.required_trips); self.assertIsNone(r.daily_route_km)
    def test_scs_mass_constraint(self):
        r=calculate_scs(replace(S,max_payload=1))
        self.assertEqual(r.max_bins,5); self.assertLessEqual(r.full_load_mass,1)
    def test_scs_volume_constraint(self):
        r=calculate_scs(replace(S,vehicle_volume=1,compaction_factor=1))
        self.assertEqual(r.max_bins,1)
    def test_scs_tie_favors_larger_load(self):
        r=calculate_scs(replace(S,service_minutes=0,between_minutes=0))
        self.assertEqual(r.bins_per_trip,r.max_bins)
    def test_scs_invalid(self):
        for patch in (dict(container_volume=0),dict(loose_density=0),dict(compaction_factor=.9),dict(max_payload=0),dict(vehicle_volume=0),dict(daily_waste=-1),dict(shift_hours=0),dict(service_minutes=math.nan),dict(container_volume=1e-8,max_payload=1e5)):
            with self.subTest(patch=patch),self.assertRaises(ValidationError): calculate_scs(replace(S,**patch))
    def test_transfer_zero_local_distance(self):
        r=calculate_transfer(T); self.assertEqual(r.local_hours,0); self.assertEqual(r.round_trip_km,72)
    def test_transfer_network(self):
        a=calculate_transfer(T); r=calculate_transfer_network([TransferRoute(' Geyve ',T),TransferRoute('Karasu',T)])
        self.assertEqual(r.routes[0].name,'Geyve'); self.assertEqual(r.total_required_vehicles,2*a.required_vehicles); self.assertAlmostEqual(r.total_daily_waste,2*T.daily_waste)
    def test_transfer_infeasible_network(self):
        r=calculate_transfer_network([TransferRoute('No shift',replace(T,off_route_fraction=1))]); self.assertFalse(r.feasible); self.assertIsNone(r.total_required_vehicles)
    def test_transfer_duplicate_names(self):
        with self.assertRaises(ValidationError): calculate_transfer_network([TransferRoute('A',T),TransferRoute(' a ',T)])
    def test_transfer_empty(self):
        r=calculate_transfer_network([]); self.assertTrue(r.feasible); self.assertEqual(r.total_required_vehicles,0)
    def test_immutable_result(self):
        with self.assertRaises(FrozenInstanceError): calculate_hcs(H).payload=3

class CompostTests(unittest.TestCase):
    def test_reference_mixture(self):
        r=calculate_compost_mix(FEED); self.assertAlmostEqual(r.total_wet_mass,766.37253); self.assertAlmostEqual(r.moisture_fraction,.5987684729064039)
    def test_mixture_mass_balance(self):
        r=calculate_compost_mix((*FEED,sakarya_wood_chips(110))); self.assertAlmostEqual(r.total_water_mass+r.total_dry_mass,r.total_wet_mass); self.assertAlmostEqual(r.mass_balance_error,0)
    def test_mixture_zero(self):
        r=calculate_compost_mix(sakarya_compost_feed(0)); self.assertIsNone(r.moisture_fraction); self.assertIsNone(r.carbon_nitrogen_ratio)
    def test_no_nitrogen(self):
        self.assertIsNone(calculate_compost_mix([CompostMaterial('Carbon',1,0,.5,0)]).carbon_nitrogen_ratio)
    def test_empty_or_duplicate_materials(self):
        for materials in ([],[FEED[0],replace(FEED[0],name=' food ')],[replace(FEED[0],name=' ') ]):
            with self.subTest(materials=materials),self.assertRaises(ValidationError): calculate_compost_mix(materials)
    def test_invalid_composition(self):
        for patch in (dict(wet_mass=-1),dict(wet_mass=math.inf),dict(moisture_fraction=1.1),dict(carbon_fraction=.95,nitrogen_fraction=.1),dict(nitrogen_fraction=-.1)):
            with self.subTest(patch=patch),self.assertRaises(ValidationError): calculate_compost_mix([replace(FEED[0],**patch)])
    def test_moisture_target(self):
        r=solve_moisture_target(FEED,WOOD,.55); self.assertTrue(r.feasible); self.assertAlmostEqual(r.amendment_mass,106.78519418719182); self.assertAlmostEqual(r.mix.moisture_fraction,.55)
    def test_moisture_infeasible(self):
        self.assertFalse(solve_moisture_target(FEED,WOOD,.7).feasible)
    def test_cn_target(self):
        r=solve_cn_target(FEED,WOOD,30); self.assertTrue(r.feasible); self.assertAlmostEqual(r.mix.carbon_nitrogen_ratio,30)
    def test_water_target_preserves_cn(self):
        r=solve_water_target(FEED,.7); self.assertTrue(r.feasible); self.assertGreater(r.water_mass,0); self.assertEqual(r.amendment_mass,0); self.assertAlmostEqual(r.mix.carbon_nitrogen_ratio,calculate_compost_mix(FEED).carbon_nitrogen_ratio)
    def test_water_cannot_dry(self):
        self.assertFalse(solve_water_target(FEED,.4).feasible)
    def test_joint_target(self):
        r=solve_joint_targets(FEED,WOOD,.55,30); self.assertTrue(r.feasible); self.assertAlmostEqual(r.mix.moisture_fraction,.55); self.assertAlmostEqual(r.mix.carbon_nitrogen_ratio,30)
    def test_no_incoming_feed(self):
        self.assertFalse(solve_cn_target(sakarya_compost_feed(0),WOOD,30).feasible)
    def test_invalid_target_and_amendment(self):
        for a,t in ((WOOD,1.1),(WOOD,-1),(replace(WOOD,nitrogen_fraction=-.1),.55)):
            with self.subTest(a=a,t=t),self.assertRaises(ValidationError): solve_moisture_target(FEED,a,t)
    def test_zero_amendment_when_already_at_target(self):
        target=calculate_compost_mix(FEED).moisture_fraction; self.assertEqual(solve_moisture_target(FEED,WOOD,target).amendment_mass,0)
    def test_aeration_reference_balance(self):
        r=calculate_compost_aeration(sakarya_aerobic_materials(766.37253,106.78519418719182)); self.assertGreater(r.oxygen_demand,0); self.assertAlmostEqual(r.reaction_mass_balance_error,0,places=8); self.assertAlmostEqual(r.design_air_volume,2*r.stoichiometric_air_volume)
    def test_aeration_carbon_only(self):
        r=calculate_compost_aeration([AerobicMaterial('Carbon',12.01,0,1,0,0,0,1)]); self.assertAlmostEqual(r.oxygen_demand,32); self.assertAlmostEqual(r.carbon_dioxide,44.01)
    def test_aeration_zero_oxidation(self):
        r=calculate_compost_aeration([AerobicMaterial('Carbon',12.01,0,1,0,0,0,0)]); self.assertEqual(r.design_air_volume,0)
    def test_aeration_delivery_hours(self):
        m=sakarya_aerobic_materials(100,10); a=calculate_compost_aeration(m); b=calculate_compost_aeration(m,AerationSettings(delivery_hours=12)); self.assertAlmostEqual(b.equivalent_hourly_air_volume,2*a.equivalent_hourly_air_volume)
    def test_aeration_invalid_settings(self):
        for p in (dict(oxygen_mass_fraction=0),dict(air_density=0),dict(air_factor=.9),dict(delivery_hours=25),dict(delivery_hours=0)):
            with self.subTest(p=p),self.assertRaises(ValidationError): calculate_compost_aeration(sakarya_aerobic_materials(100,0),AerationSettings(**p))
    def test_aeration_negative_oxygen(self):
        with self.assertRaises(ValidationError): calculate_compost_aeration([AerobicMaterial('Oxygen',1,0,0,0,0,1,1)])
    def test_aeration_invalid_chon(self):
        with self.assertRaises(ValidationError): calculate_compost_aeration([AerobicMaterial('Invalid',1,0,.6,.2,.2,.2,1)])

class FacilityTests(unittest.TestCase):
    def test_reference_geometry(self):
        r=calculate_windrow_geometry(); self.assertEqual(r.volume,300); self.assertEqual(r.module_area,465); self.assertAlmostEqual(r.side_angle_degrees,53.13010235415598)
    def test_shapes(self):
        self.assertEqual(calculate_windrow_geometry(WindrowGeometryInput(top_width=0)).shape,'triangular'); self.assertEqual(calculate_windrow_geometry(WindrowGeometryInput(top_width=4.5)).shape,'rectangular')
    def test_clearances(self):
        r=calculate_windrow_geometry(WindrowGeometryInput(aisle_width=0,end_clearance=0)); self.assertEqual(r.volume,300); self.assertEqual(r.module_area,225)
    def test_capacity_rounding(self):
        for v,n in ((0,0),(.01,1),(300,1),(300+1e-13,1),(300+1e-12,2),(300.001,2),(600,2)):
            with self.subTest(v=v): self.assertEqual(calculate_windrow_capacity(WindrowCapacityInput(WindrowGeometryInput(),.55,v)).count,n)
    def test_zero_capacity_utilization(self):
        r=calculate_windrow_capacity(WindrowCapacityInput(WindrowGeometryInput(),.55,0)); self.assertIsNone(r.utilization); self.assertEqual(r.pad_area,0)
    def test_density_only_changes_mass(self):
        a=calculate_windrow_capacity(WindrowCapacityInput(WindrowGeometryInput(),.5,1000)); b=calculate_windrow_capacity(WindrowCapacityInput(WindrowGeometryInput(),1,1000)); self.assertEqual(a.count,b.count); self.assertEqual(a.pad_area,b.pad_area); self.assertEqual(b.provided_mass,2*a.provided_mass)
    def test_invalid_geometry(self):
        for p in (dict(top_width=5),dict(height=0),dict(length=0),dict(aisle_width=-1),dict(base_width=math.inf)):
            with self.subTest(p=p),self.assertRaises(ValidationError): calculate_windrow_geometry(WindrowGeometryInput(**p))
    def test_invalid_capacity(self):
        for d,v in ((0,1),(.55,-1),(.55,1e308)):
            with self.subTest(d=d,v=v),self.assertRaises(ValidationError): calculate_windrow_capacity(WindrowCapacityInput(WindrowGeometryInput(),d,v))
    def test_yield_balance(self):
        r=calculate_compost_yield(CompostYieldInput(100)); self.assertAlmostEqual(r.gross_wet_product,45); self.assertAlmostEqual(r.total_input,r.total_output)
    def test_yield_water_addition(self):
        r=calculate_compost_yield(CompostYieldInput(100,.1,0,.6)); self.assertGreater(r.net_water_addition,0); self.assertAlmostEqual(r.mass_balance_error,0)
    def test_yield_undefined_zero(self):
        r=calculate_compost_yield(CompostYieldInput(0)); self.assertIsNone(r.gross_product_yield); self.assertIsNone(r.achieved_product_moisture)
    def test_yield_rejects_saturated_product(self):
        with self.assertRaises(ValidationError): calculate_compost_yield(CompostYieldInput(100,product_moisture_fraction=1))
    def test_facility_reference(self):
        r=calculate_compost_facility(CompostFacilityInput(873.1577241871918)); self.assertEqual((r.active.count,r.curing.count,r.total_windrows),(159,96,255)); self.assertAlmostEqual(r.total_area_ha,15.41475)
    def test_facility_zero_feed(self):
        r=calculate_compost_facility(CompostFacilityInput(0)); self.assertEqual(r.total_area,0); self.assertEqual(r.total_windrows,0)
    def test_facility_zero_curing(self):
        r=calculate_compost_facility(CompostFacilityInput(100,curing_days=0)); self.assertEqual(r.curing.count,0)
    def test_facility_separate_curing_geometry(self):
        a=calculate_compost_facility(CompostFacilityInput(100)); b=calculate_compost_facility(CompostFacilityInput(100,curing_geometry=WindrowGeometryInput(length=100))); self.assertEqual(a.active,b.active); self.assertNotEqual(a.curing,b.curing)
    def test_facility_invalid(self):
        for p in (dict(bulk_density=0),dict(active_days=0),dict(curing_days=-1),dict(volume_reduction_fraction=2),dict(support_area_fraction=-1)):
            with self.subTest(p=p),self.assertRaises(ValidationError): calculate_compost_facility(CompostFacilityInput(100,**p))

if __name__=='__main__': unittest.main()
